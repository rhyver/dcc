import { Database } from 'bun:sqlite'
import { open, rm } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { layers, namedFlavor } from '@protomaps/basemaps'
import { PMTiles, type RangeResponse, type Source } from 'pmtiles'

/**
 * Landuse is most of a dense theatre's archive, and the map style draws only some of its kinds.
 * Dropping the rest (farmland, residential areas and so on) does not change the rendered map.
 */
const LANDUSE_LAYER = 'landuse'

class FileSource implements Source {
  constructor(
    private readonly path: string,
    private readonly handle: Awaited<ReturnType<typeof open>>
  ) {}

  getKey() {
    return this.path
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const buffer = new Uint8Array(length)
    const { bytesRead } = await this.handle.read(buffer, 0, length, offset)
    return { data: buffer.buffer.slice(0, bytesRead) }
  }
}

function collectStrings(value: unknown, found: Set<string>) {
  if (typeof value === 'string') found.add(value)
  else if (Array.isArray(value)) for (const entry of value) collectStrings(entry, found)
}

/** Every string in the landuse filters. Operators and property names in it match no kind. */
export function drawnLanduseKinds() {
  const kinds = new Set<string>()
  for (const layer of layers('source', namedFlavor('dark'), { lang: 'en' })) {
    if (!('source-layer' in layer) || layer['source-layer'] !== LANDUSE_LAYER) continue
    if (!layer.filter) throw new Error(`${layer.id} draws every landuse kind`)
    collectStrings(layer.filter, kinds)
  }
  return kinds
}

type Field = { tag: number; start: number; bodyStart: number; end: number }

function readVarint(bytes: Uint8Array, position: number): [value: number, next: number] {
  let value = 0
  let scale = 1
  for (;;) {
    const byte = bytes[position++]
    if (byte === undefined) throw new Error('Truncated vector tile')
    value += (byte & 127) * scale
    if (byte < 128) return [value, position]
    scale *= 128
  }
}

function* readFields(bytes: Uint8Array): Generator<Field> {
  let position = 0
  while (position < bytes.length) {
    const start = position
    const [key, afterKey] = readVarint(bytes, position)
    const wire = key & 7
    let bodyStart = afterKey
    let end: number
    if (wire === 0) end = readVarint(bytes, afterKey)[1]
    else if (wire === 1) end = afterKey + 8
    else if (wire === 5) end = afterKey + 4
    else if (wire === 2) {
      const [length, next] = readVarint(bytes, afterKey)
      bodyStart = next
      end = next + length
    } else throw new Error(`Unsupported protobuf wire type ${wire}`)
    yield { tag: key >> 3, start, bodyStart, end }
    position = end
  }
}

function writeVarint(value: number) {
  const bytes: number[] = []
  while (value > 127) {
    bytes.push((value % 128) | 128)
    value = Math.floor(value / 128)
  }
  bytes.push(value)
  return Uint8Array.from(bytes)
}

const decoder = new TextDecoder()

/** Layer fields: 1 name, 2 feature, 3 key, 4 value. Feature field 2 holds key/value index pairs. */
function filterLanduse(layer: Uint8Array, kinds: Set<string>) {
  const fields = [...readFields(layer)]
  const keys = fields
    .filter((field) => field.tag === 3)
    .map((field) => decoder.decode(layer.subarray(field.bodyStart, field.end)))
  const kindKey = keys.indexOf('kind')
  const drawnValues = new Set<number>()
  fields
    .filter((field) => field.tag === 4)
    .forEach((field, index) => {
      const value = layer.subarray(field.bodyStart, field.end)
      for (const part of readFields(value)) {
        if (part.tag === 1 && kinds.has(decoder.decode(value.subarray(part.bodyStart, part.end)))) {
          drawnValues.add(index)
        }
      }
    })

  let features = 0
  const kept = fields.filter((field) => {
    if (field.tag !== 2) return true
    const feature = layer.subarray(field.bodyStart, field.end)
    for (const part of readFields(feature)) {
      if (part.tag !== 2) continue
      let position = part.bodyStart
      while (position < part.end) {
        const [key, afterKey] = readVarint(feature, position)
        const [value, next] = readVarint(feature, afterKey)
        if (key === kindKey && drawnValues.has(value)) {
          features += 1
          return true
        }
        position = next
      }
    }
    return false
  })
  if (features === 0) return undefined
  return Buffer.concat(kept.map((field) => layer.subarray(field.start, field.end)))
}

export function slimTile(tile: Uint8Array, kinds: Set<string>) {
  const parts: Uint8Array[] = []
  for (const field of readFields(tile)) {
    const layer = tile.subarray(field.bodyStart, field.end)
    const nameField = field.tag === 3 ? [...readFields(layer)].find((part) => part.tag === 1) : null
    const name = nameField
      ? decoder.decode(layer.subarray(nameField.bodyStart, nameField.end))
      : undefined
    if (name !== LANDUSE_LAYER) {
      parts.push(tile.subarray(field.start, field.end))
      continue
    }
    const filtered = filterLanduse(layer, kinds)
    if (filtered) parts.push(Uint8Array.of((3 << 3) | 2), writeVarint(filtered.length), filtered)
  }
  return Buffer.concat(parts)
}

const lngToTile = (lng: number, zoom: number) => Math.floor(((lng + 180) / 360) * 2 ** zoom)
const latToTile = (lat: number, zoom: number) => {
  const radians = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * 2 ** zoom)
}

/** Writes a slimmed MBTiles copy of a PMTiles archive; the pmtiles CLI converts it back. */
export async function writeSlimMbtiles(inputPath: string, mbtilesPath: string) {
  const handle = await open(inputPath, 'r')
  await rm(mbtilesPath, { force: true })
  const database = new Database(mbtilesPath, { create: true })
  try {
    const archive = new PMTiles(new FileSource(inputPath, handle))
    const header = await archive.getHeader()
    const kinds = drawnLanduseKinds()
    database.run('CREATE TABLE metadata (name TEXT, value TEXT)')
    database.run(
      'CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB)'
    )
    const metadata = (await archive.getMetadata()) as Record<string, unknown>
    const insertMetadata = database.prepare('INSERT INTO metadata VALUES (?, ?)')
    const bounds = [header.minLon, header.minLat, header.maxLon, header.maxLat].join(',')
    for (const [name, value] of Object.entries({
      name: String(metadata.name ?? 'DCC map'),
      attribution: String(metadata.attribution ?? ''),
      format: 'pbf',
      bounds,
      minzoom: String(header.minZoom),
      maxzoom: String(header.maxZoom),
      json: JSON.stringify({ vector_layers: metadata.vector_layers ?? [] })
    })) {
      insertMetadata.run(name, value)
    }

    const insertTile = database.prepare('INSERT INTO tiles VALUES (?, ?, ?, ?)')
    database.run('BEGIN')
    for (let zoom = header.minZoom; zoom <= header.maxZoom; zoom += 1) {
      for (let x = lngToTile(header.minLon, zoom); x <= lngToTile(header.maxLon, zoom); x += 1) {
        for (let y = latToTile(header.maxLat, zoom); y <= latToTile(header.minLat, zoom); y += 1) {
          const tile = await archive.getZxy(zoom, x, y)
          if (!tile) continue
          const slim = slimTile(new Uint8Array(tile.data), kinds)
          // MBTiles rows count from the south.
          insertTile.run(zoom, x, 2 ** zoom - 1 - y, gzipSync(slim, { level: 9 }))
        }
      }
    }
    database.run('COMMIT')
    database.run('CREATE UNIQUE INDEX tile_index ON tiles (zoom_level, tile_column, tile_row)')
  } finally {
    database.close()
    await handle.close()
  }
}
