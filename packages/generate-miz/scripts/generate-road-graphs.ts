/**
 * Builds the hop graph (town-to-town road connections) for theatres without a hand-authored one,
 * from the OpenStreetMap roads in the theatre's cached map archive.
 *
 * Every land objective and airfield is a node. Two nodes are linked when a road joins them that is
 * not much longer than the straight line and no other node lies on the way, so the graph follows
 * the road network hop by hop. Waypoints are the road between the two, simplified.
 *
 * The roads come from a zoom-10 extract of the latest Protomaps build covering every node, cached
 * in .cache/road-graphs (about 30-60 MB per theatre). The pmtiles CLI is the one `bun run cache:map`
 * downloads in apps/frontend.
 *
 * Usage (from packages/generate-miz):
 *   bun scripts/generate-road-graphs.ts [--refresh] [Caucasus] [PersianGulf] [Syria]
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'

import {
  lngLatToTransverseMercator,
  terrainProjection,
  theatres,
  transverseMercatorToLngLat
} from '@dcc/data'
import { LLtoLO, LOtoLL, type Types } from '@kilcekru/dcs-coordinates'
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import { PMTiles, type RangeResponse, type Source } from 'pmtiles'

import { supplyNodeLandmass } from '../../../apps/frontend/src/logic/systems/landmass'

const TARGETS: Record<string, { dataDir: string }> = {
  Caucasus: { dataDir: 'caucasus' },
  PersianGulf: { dataDir: 'persian-gulf' },
  Syria: { dataDir: 'syria' }
}

const ROOT = join(import.meta.dirname, '..', '..', '..')
const CACHE = join(import.meta.dirname, '..', '.cache', 'road-graphs')
const PMTILES_CLI = join(ROOT, 'apps', 'frontend', '.cache', 'pmtiles-cli')
const TILE_ZOOM = 10
const ROAD_KINDS = new Set(['highway', 'major_road'])
/** Road vertices this close are the same junction (tiles quantise and clip lines). */
const MERGE_METERS = 25
/** A road dead end is joined to another road this close. */
const BRIDGE_METERS = 250
/** A node joins the road network at the nearest road vertex within this distance. */
const NODE_SNAP_METERS = 8_000
/** Road distances are searched this far from each node. */
const MAX_ROAD_METERS = 300_000
/** A link may wind this much more than the straight line (mountain roads). */
const MAX_DETOUR = 2.6
/** A node is on the way when going through it costs at most this much more. */
const ON_THE_WAY = 1.12
/** Waypoint simplification. */
const SIMPLIFY_METERS = 800
const MAX_WAYPOINTS = 10
/** Nodes left without a road link join their nearest neighbour across country up to this far. */
const FALLBACK_METERS = 45_000
/** Separate parts of the graph on one landmass are joined by their closest nodes up to this far. */
const STITCH_METERS = 150_000
/** Nodes this close across a gap in the roads (closed borders) are linked as well. */
const BORDER_LINK_METERS = 20_000

function findCli() {
  const name = process.platform === 'win32' ? 'pmtiles.exe' : 'pmtiles'
  if (!existsSync(PMTILES_CLI)) return undefined
  const entry = readdirSync(PMTILES_CLI, { recursive: true, withFileTypes: true }).find(
    (candidate) => candidate.isFile() && candidate.name === name
  )
  return entry ? join(entry.parentPath, entry.name) : undefined
}

async function latestBuildUrl() {
  const response = await fetch('https://build-metadata.protomaps.dev/builds.json')
  if (!response.ok) throw new Error(`Protomaps build list: ${response.status}`)
  const builds = (await response.json()) as Array<{ key: string }>
  const latest = builds
    .filter((build) => build.key.endsWith('.pmtiles'))
    .sort((a, b) => b.key.localeCompare(a.key))[0]
  if (!latest) throw new Error('No Protomaps build found')
  return `https://build.protomaps.com/${latest.key}`
}

/** A roads-capable extract covering the bounds, downloaded once. */
async function roadArchive(theatreName: string, bounds: Bounds, refresh: boolean) {
  const path = join(CACHE, `${theatreName}.pmtiles`)
  if (existsSync(path) && !refresh) return path
  const cli = findCli()
  if (!cli) throw new Error('pmtiles CLI missing: run `bun run cache:map` in apps/frontend once')
  mkdirSync(CACHE, { recursive: true })
  rmSync(path, { force: true })
  const bbox = [bounds.west, bounds.south, bounds.east, bounds.north].map((value) =>
    value.toFixed(4)
  )
  const proc = Bun.spawn(
    [
      cli,
      'extract',
      await latestBuildUrl(),
      path,
      `--bbox=${bbox.join(',')}`,
      `--maxzoom=${TILE_ZOOM}`
    ],
    { stdout: 'inherit', stderr: 'inherit' }
  )
  if ((await proc.exited) !== 0) throw new Error(`pmtiles extract failed for ${theatreName}`)
  return path
}

type Bounds = { west: number; east: number; south: number; north: number }

class FileSource implements Source {
  constructor(private readonly path: string) {}
  getKey() {
    return this.path
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const handle = await open(this.path, 'r')
    try {
      const buffer = Buffer.alloc(length)
      await handle.read(buffer, 0, length, offset)
      return { data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + length) }
    } finally {
      await handle.close()
    }
  }
}

type LngLat = { lng: number; lat: number }
type Point = { x: number; y: number }

function tileX(lng: number, z: number) {
  return Math.floor(((lng + 180) / 360) * 2 ** z)
}

function tileY(lat: number, z: number) {
  const sin = Math.sin((lat * Math.PI) / 180)
  return Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * 2 ** z)
}

function tileToLngLat(x: number, y: number, z: number): LngLat {
  const n = 2 ** z
  const lng = (x / n) * 360 - 180
  const m = Math.PI - (2 * Math.PI * y) / n
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(m) - Math.exp(-m)))
  return { lng, lat }
}

class MinHeap {
  private keys: number[] = []
  private values: number[] = []
  get size() {
    return this.keys.length
  }
  push(key: number, value: number) {
    this.keys.push(key)
    this.values.push(value)
    let index = this.keys.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (this.keys[parent]! <= key) break
      this.swap(index, parent)
      index = parent
    }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.keys[0]!, this.values[0]!]
    const lastKey = this.keys.pop()!
    const lastValue = this.values.pop()!
    if (this.keys.length > 0) {
      this.keys[0] = lastKey
      this.values[0] = lastValue
      let index = 0
      for (;;) {
        const left = index * 2 + 1
        const right = left + 1
        let smallest = index
        if (left < this.keys.length && this.keys[left]! < this.keys[smallest]!) smallest = left
        if (right < this.keys.length && this.keys[right]! < this.keys[smallest]!) smallest = right
        if (smallest === index) break
        this.swap(index, smallest)
        index = smallest
      }
    }
    return top
  }
  private swap(a: number, b: number) {
    ;[this.keys[a], this.keys[b]] = [this.keys[b]!, this.keys[a]!]
    ;[this.values[a], this.values[b]] = [this.values[b]!, this.values[a]!]
  }
}

/**
 * The parts of a tile line inside the tile itself. Tiles repeat lines into a buffer around them;
 * cutting at the exact tile edge makes the pieces from neighbouring tiles meet end to end.
 */
function clipToTile(line: Point[], extent: number): Point[][] {
  const pieces: Point[][] = []
  let current: Point[] = []
  const inside = (point: Point) =>
    point.x >= 0 && point.x <= extent && point.y >= 0 && point.y <= extent
  for (let index = 0; index < line.length - 1; index += 1) {
    const a = line[index]!
    const b = line[index + 1]!
    // Liang-Barsky clip of segment a-b to the tile square.
    let t0 = 0
    let t1 = 1
    const dx = b.x - a.x
    const dy = b.y - a.y
    let visible = true
    for (const [p, q] of [
      [-dx, a.x],
      [dx, extent - a.x],
      [-dy, a.y],
      [dy, extent - a.y]
    ] as const) {
      if (p === 0) {
        if (q < 0) visible = false
        continue
      }
      const r = q / p
      if (p < 0) t0 = Math.max(t0, r)
      else t1 = Math.min(t1, r)
    }
    if (!visible || t0 > t1) {
      if (current.length > 1) pieces.push(current)
      current = []
      continue
    }
    const start = { x: a.x + dx * t0, y: a.y + dy * t0 }
    const end = { x: a.x + dx * t1, y: a.y + dy * t1 }
    if (current.length === 0) current.push(start)
    current.push(end)
    if (!inside(b)) {
      pieces.push(current)
      current = []
    }
  }
  if (current.length > 1) pieces.push(current)
  return pieces
}

function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points
  const first = points[0]!
  const last = points.at(-1)!
  let worst = 0
  let worstIndex = 0
  const dx = last.x - first.x
  const dy = last.y - first.y
  const length = Math.hypot(dx, dy) || 1
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index]!
    const distance =
      Math.abs(dy * point.x - dx * point.y + last.x * first.y - last.y * first.x) / length
    if (distance > worst) {
      worst = distance
      worstIndex = index
    }
  }
  if (worst <= tolerance) return [first, last]
  return [
    ...simplify(points.slice(0, worstIndex + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(worstIndex), tolerance)
  ]
}

async function buildTheatre(theatreName: string, refresh: boolean) {
  const target = TARGETS[theatreName]!
  const theatre = theatres.find((entry) => entry.name === theatreName)
  if (!theatre) throw new Error(`Unknown theatre ${theatreName}`)
  const dcsTheatre = theatreName as Types.Theatre
  const projection = terrainProjection(theatreName)
  const toLngLat = ({ x, y }: Point) =>
    projection
      ? transverseMercatorToLngLat(projection, x, y)
      : LOtoLL({ theatre: dcsTheatre, x, z: y })
  const toWaypoint = ({ lng, lat }: LngLat) => {
    if (projection) {
      const { x, y } = lngLatToTransverseMercator(projection, lng, lat)
      return { x: Math.round(x), y: Math.round(y) }
    }
    const { x, z } = LLtoLO({ theatre: dcsTheatre, lat, lng })
    return { x: Math.round(x), y: Math.round(z) }
  }

  // Nodes: land objectives and airfields, in DCS coordinates and as map positions.
  const nodes = new Map<string, { position: Point; lngLat: LngLat }>()
  for (const objective of theatre.objectives) {
    if (objective.type === 'Ship') continue
    nodes.set(objective.name, {
      position: objective.position,
      lngLat: toLngLat(objective.position)
    })
  }
  for (const [name, airdrome] of Object.entries(theatre.airdromeDetails)) {
    if (nodes.has(name)) continue
    nodes.set(name, {
      position: { x: airdrome.x, y: airdrome.y },
      lngLat: toLngLat(airdrome)
    })
  }

  const lngs = [...nodes.values()].map((node) => node.lngLat.lng)
  const lats = [...nodes.values()].map((node) => node.lngLat.lat)
  const bounds: Bounds = {
    west: Math.min(...lngs) - 0.5,
    east: Math.max(...lngs) + 0.5,
    south: Math.min(...lats) - 0.5,
    north: Math.max(...lats) + 0.5
  }
  const archive = new PMTiles(new FileSource(await roadArchive(theatreName, bounds, refresh)))
  const lat0 = (bounds.south + bounds.north) / 2
  const lng0 = (bounds.west + bounds.east) / 2
  const metersPerLng = Math.cos((lat0 * Math.PI) / 180) * 111_320
  const project = (ll: LngLat): Point => ({
    x: (ll.lng - lng0) * metersPerLng,
    y: (ll.lat - lat0) * 110_574
  })
  const unproject = (point: Point): LngLat => ({
    lng: point.x / metersPerLng + lng0,
    lat: point.y / 110_574 + lat0
  })

  // Road network: vertices merged on a grid, edges weighted by length.
  const vertexX: number[] = []
  const vertexY: number[] = []
  const cells = new Map<string, number[]>()
  const adjacency: Array<Map<number, number>> = []
  const vertexAt = (point: Point) => {
    const cx = Math.floor(point.x / MERGE_METERS)
    const cy = Math.floor(point.y / MERGE_METERS)
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        for (const id of cells.get(`${cx + ox},${cy + oy}`) ?? []) {
          if (Math.hypot(vertexX[id]! - point.x, vertexY[id]! - point.y) <= MERGE_METERS) return id
        }
      }
    }
    const id = vertexX.length
    vertexX.push(point.x)
    vertexY.push(point.y)
    adjacency.push(new Map())
    const key = `${cx},${cy}`
    cells.set(key, [...(cells.get(key) ?? []), id])
    return id
  }
  const link = (a: number, b: number) => {
    if (a === b) return
    const length = Math.hypot(vertexX[a]! - vertexX[b]!, vertexY[a]! - vertexY[b]!)
    const known = adjacency[a]!.get(b)
    if (known == null || length < known) {
      adjacency[a]!.set(b, length)
      adjacency[b]!.set(a, length)
    }
  }

  let tiles = 0
  for (let x = tileX(bounds.west, TILE_ZOOM); x <= tileX(bounds.east, TILE_ZOOM); x += 1) {
    for (let y = tileY(bounds.north, TILE_ZOOM); y <= tileY(bounds.south, TILE_ZOOM); y += 1) {
      const result = await archive.getZxy(TILE_ZOOM, x, y)
      if (!result) continue
      tiles += 1
      const layer = new VectorTile(new Pbf(result.data)).layers.roads
      if (!layer) continue
      for (let index = 0; index < layer.length; index += 1) {
        const feature = layer.feature(index)
        if (feature.type !== 2 || !ROAD_KINDS.has(String(feature.properties.kind))) continue
        for (const line of feature.loadGeometry().flatMap((raw) => clipToTile(raw, layer.extent))) {
          let previous: number | undefined
          for (const point of line) {
            const ll = tileToLngLat(
              x + point.x / layer.extent,
              y + point.y / layer.extent,
              TILE_ZOOM
            )
            const id = vertexAt(project(ll))
            if (previous != null) link(previous, id)
            previous = id
          }
        }
      }
    }
  }

  // Dead ends a short gap away from another road are joined: OSM breaks lines at borders,
  // tunnels and bridges, and tile quantisation opens small gaps.
  const reachCells = Math.ceil(BRIDGE_METERS / MERGE_METERS)
  let bridged = 0
  for (let vertex = 0; vertex < vertexX.length; vertex += 1) {
    if (adjacency[vertex]!.size !== 1) continue
    const cx = Math.floor(vertexX[vertex]! / MERGE_METERS)
    const cy = Math.floor(vertexY[vertex]! / MERGE_METERS)
    const [neighbour] = adjacency[vertex]!.keys()
    let best: number | undefined
    let bestDistance = BRIDGE_METERS
    for (let ox = -reachCells; ox <= reachCells; ox += 1) {
      for (let oy = -reachCells; oy <= reachCells; oy += 1) {
        for (const other of cells.get(`${cx + ox},${cy + oy}`) ?? []) {
          if (other === vertex || other === neighbour) continue
          const distance = Math.hypot(
            vertexX[other]! - vertexX[vertex]!,
            vertexY[other]! - vertexY[vertex]!
          )
          if (distance < bestDistance) {
            best = other
            bestDistance = distance
          }
        }
      }
    }
    if (best != null && !adjacency[vertex]!.has(best)) {
      link(vertex, best)
      bridged += 1
    }
  }

  // Connected parts of the road network; nodes join the large ones, not a stray fragment.
  const part = new Int32Array(vertexX.length).fill(-1)
  const partSize: number[] = []
  for (let seed = 0; seed < vertexX.length; seed += 1) {
    if (part[seed] !== -1) continue
    const id = partSize.length
    let size = 0
    const stack = [seed]
    part[seed] = id
    while (stack.length > 0) {
      const vertex = stack.pop()!
      size += 1
      for (const next of adjacency[vertex]!.keys()) {
        if (part[next] !== -1) continue
        part[next] = id
        stack.push(next)
      }
    }
    partSize.push(size)
  }
  const MIN_PART_VERTICES = 500

  // Each node joins the network at its nearest road vertex.
  const nodeIds = [...nodes.keys()]
  const nodePoint = new Map(nodeIds.map((id) => [id, project(nodes.get(id)!.lngLat)]))
  const snap = new Map<string, number>()
  for (const id of nodeIds) {
    const point = nodePoint.get(id)!
    const reach = Math.ceil(NODE_SNAP_METERS / MERGE_METERS)
    const cx = Math.floor(point.x / MERGE_METERS)
    const cy = Math.floor(point.y / MERGE_METERS)
    let best: number | undefined
    let bestDistance = NODE_SNAP_METERS
    // Search outward ring by ring; stop once a ring is farther than the best hit.
    for (let ring = 0; ring <= reach; ring += 1) {
      if (best != null && (ring - 1) * MERGE_METERS > bestDistance) break
      for (let ox = -ring; ox <= ring; ox += 1) {
        for (let oy = -ring; oy <= ring; oy += 1) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== ring) continue
          for (const vertex of cells.get(`${cx + ox},${cy + oy}`) ?? []) {
            if (adjacency[vertex]!.size === 0) continue
            if (partSize[part[vertex]!]! < MIN_PART_VERTICES) continue
            const distance = Math.hypot(vertexX[vertex]! - point.x, vertexY[vertex]! - point.y)
            if (distance < bestDistance) {
              best = vertex
              bestDistance = distance
            }
          }
        }
      }
    }
    if (best != null) snap.set(id, best)
  }

  const nodesByVertex = new Map<number, string[]>()
  for (const [id, vertex] of snap)
    nodesByVertex.set(vertex, [...(nodesByVertex.get(vertex) ?? []), id])

  // Road distance from every snapped node to the nodes within reach, with the road taken.
  const roadDistance = new Map<string, Map<string, number>>()
  const roadPath = new Map<string, Map<string, number[]>>()
  for (const [id, start] of snap) {
    const distance = new Map<number, number>([[start, 0]])
    const previous = new Map<number, number>()
    const heap = new MinHeap()
    heap.push(0, start)
    const reached = new Map<string, number>()
    while (heap.size > 0) {
      const [d, vertex] = heap.pop()
      if (d > (distance.get(vertex) ?? Infinity)) continue
      for (const other of nodesByVertex.get(vertex) ?? []) {
        if (other !== id && !reached.has(other)) reached.set(other, d)
      }
      for (const [next, length] of adjacency[vertex]!) {
        const candidate = d + length
        if (candidate > MAX_ROAD_METERS || candidate >= (distance.get(next) ?? Infinity)) continue
        distance.set(next, candidate)
        previous.set(next, vertex)
        heap.push(candidate, next)
      }
    }
    roadDistance.set(id, reached)
    const paths = new Map<string, number[]>()
    for (const other of reached.keys()) {
      const path: number[] = []
      for (
        let vertex: number | undefined = snap.get(other)!;
        vertex != null;
        vertex = previous.get(vertex)
      ) {
        path.unshift(vertex)
        if (vertex === start) break
      }
      paths.set(other, path)
    }
    roadPath.set(id, paths)
  }

  const straight = (a: string, b: string) => {
    const pa = nodePoint.get(a)!
    const pb = nodePoint.get(b)!
    return Math.hypot(pa.x - pb.x, pa.y - pb.y)
  }

  if (process.env.DEBUG_PAIR) {
    const [x, y] = process.env.DEBUG_PAIR.split('|') as [string, string]
    console.log(
      'debug',
      x,
      snap.get(x),
      snap.get(x) != null ? partSize[part[snap.get(x)!]!] : '-',
      y,
      snap.get(y),
      snap.get(y) != null ? partSize[part[snap.get(y)!]!] : '-',
      'same part',
      snap.get(x) != null && snap.get(y) != null && part[snap.get(x)!] === part[snap.get(y)!],
      'road',
      roadDistance.get(x)?.get(y),
      'straight',
      Math.round(straight(x, y))
    )
  }
  type Edge = { from: string; to: string; waypoints: Point[] }
  const edges: Edge[] = []
  const linked = new Set<string>()
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  for (const a of snap.keys()) {
    for (const [b, dAB] of roadDistance.get(a)!) {
      if (a >= b || linked.has(key(a, b))) continue
      const direct = straight(a, b)
      // Two nodes on the same junction are one town and its airfield: always neighbours.
      if (dAB > 0 && dAB > Math.max(direct, 2_000) * MAX_DETOUR) continue
      const onTheWay = [...snap.keys()].some((c) => {
        if (c === a || c === b) return false
        const dAC = roadDistance.get(a)!.get(c)
        const dCB = roadDistance.get(c)!.get(b)
        return dAC != null && dCB != null && dAC + dCB <= dAB * ON_THE_WAY && dAC < dAB && dCB < dAB
      })
      if (onTheWay) continue
      const path = roadPath
        .get(a)!
        .get(b)!
        .map((vertex) => ({ x: vertexX[vertex]!, y: vertexY[vertex]! }))
      let tolerance = SIMPLIFY_METERS
      let simplified = simplify(path, tolerance)
      while (simplified.length - 2 > MAX_WAYPOINTS) {
        tolerance *= 1.5
        simplified = simplify(path, tolerance)
      }
      const waypoints = simplified.slice(1, -1).map((point) => toWaypoint(unproject(point)))
      edges.push({ from: a, to: b, waypoints })
      linked.add(key(a, b))
    }
  }

  const landmass = new Map(
    nodeIds.map((id) => [id, supplyNodeLandmass(theatre, id, nodes.get(id)!.position)])
  )
  const fallbacks: string[] = []
  const addLink = (a: string, b: string, why: string) => {
    if (linked.has(key(a, b))) return
    const path = roadPath.get(a)?.get(b)
    const waypoints = path
      ? simplify(
          path.map((vertex) => ({ x: vertexX[vertex]!, y: vertexY[vertex]! })),
          SIMPLIFY_METERS
        )
          .slice(1, -1)
          .slice(0, MAX_WAYPOINTS)
          .map((point) => toWaypoint(unproject(point)))
      : []
    edges.push({ from: a, to: b, waypoints })
    linked.add(key(a, b))
    fallbacks.push(`${a} -> ${b} (${why}${path ? ', by road' : ''})`)
  }

  // Nodes the roads left out join their nearest neighbour on the same land, if one is close.
  const degree = new Map<string, number>()
  for (const edge of edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1)
  }
  for (const id of nodeIds) {
    if ((degree.get(id) ?? 0) > 0) continue
    let best: string | undefined
    let bestDistance = FALLBACK_METERS
    for (const other of nodeIds) {
      if (other === id || landmass.get(other) !== landmass.get(id)) continue
      const distance = straight(id, other)
      if (distance < bestDistance) {
        best = other
        bestDistance = distance
      }
    }
    if (best) addLink(id, best, 'no road')
  }

  // Parts of the graph on the same land are joined: closest pairs first, by road where one runs.
  const parent = new Map(nodeIds.map((id) => [id, id]))
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root)!
    return root
  }
  for (const edge of edges) parent.set(find(edge.from), find(edge.to))
  const roadParts = new Map(nodeIds.map((id) => [id, find(id)]))
  const candidates: Array<{ a: string; b: string; cost: number }> = []
  for (let i = 0; i < nodeIds.length; i += 1) {
    for (let j = i + 1; j < nodeIds.length; j += 1) {
      const a = nodeIds[i]!
      const b = nodeIds[j]!
      if (landmass.get(a) !== landmass.get(b) || roadParts.get(a) === roadParts.get(b)) continue
      const direct = straight(a, b)
      if (direct > STITCH_METERS) continue
      candidates.push({ a, b, cost: roadDistance.get(a)?.get(b) ?? direct * 1.5 })
    }
  }
  candidates.sort((left, right) => left.cost - right.cost)
  for (const { a, b } of candidates) {
    if (find(a) === find(b)) continue
    parent.set(find(a), find(b))
    addLink(a, b, 'joins parts')
  }
  for (const { a, b } of candidates) {
    if (straight(a, b) <= BORDER_LINK_METERS) addLink(a, b, 'across a road gap')
  }

  const isolated = nodeIds.filter((id) => !edges.some((edge) => edge.from === id || edge.to === id))
  const largeParts = partSize.filter((size) => size >= MIN_PART_VERTICES).length
  console.log(
    `${theatreName}: ${tiles} tiles, ${vertexX.length} road vertices in ${largeParts} large networks (${bridged} gaps bridged), ${nodes.size} nodes, ` +
      `${snap.size} on roads, ${edges.length} links (${fallbacks.length} cross-country), ` +
      `${isolated.length} isolated`
  )
  if (fallbacks.length) console.log(`  cross-country: ${fallbacks.join('; ')}`)
  if (isolated.length) console.log(`  isolated: ${isolated.join(', ')}`)

  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))
  const lines = edges.map((edge) => {
    const waypoints = edge.waypoints.length
      ? `, [${edge.waypoints.map((point) => `{ x: ${point.x}, y: ${point.y} }`).join(', ')}]`
      : ''
    return `  road(${JSON.stringify(edge.from)}, ${JSON.stringify(edge.to)}${waypoints})`
  })
  const source = `import { schemas } from '@dcc/contracts'
import type * as z from 'zod'

// Generated by packages/generate-miz/scripts/generate-road-graphs.ts from the OpenStreetMap roads
// in the theatre's cached map archive. Do not edit by hand.

type Connection = z.infer<typeof schemas.objectiveConnection>

function road(from: string, to: string, waypoints: Connection['waypoints'] = []): Connection {
  return { from, to, mode: 'road', bidirectional: true, waypoints }
}

export const connections: Connection[] = [
${lines.join(',\n')}
]
`
  const output = join(ROOT, 'packages', 'data', 'src', 'theatres', target.dataDir, 'connections.ts')
  writeFileSync(output, source)
  await Bun.spawn(['bunx', 'prettier', '--write', output], { cwd: ROOT, stdout: 'ignore' }).exited
}

const refresh = process.argv.includes('--refresh')
const requested = process.argv.slice(2).filter((arg) => !arg.startsWith('--'))
for (const name of requested.length ? requested : Object.keys(TARGETS)) {
  await buildTheatre(name, refresh)
}
