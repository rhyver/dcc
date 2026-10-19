import { schemas } from '@dcc/contracts'
import { readdir, readFile, stat } from 'fs/promises'
import path from 'path'
import * as z from 'zod'

import { buildModAircraftDraft } from './build-definition'
import {
  type DcsPayload,
  type DcsUnitInfo,
  extractUnitDefinitions,
  parseEntryLua,
  parsePayloadFile
} from './dcs-lua'

type ModAircraftSource = z.infer<typeof schemas.modAircraftSource>
type AircraftDefinition = z.infer<typeof schemas.dcs.aircraft>

export type ScannedModAircraft = {
  name: string
  source: ModAircraftSource
  draft: AircraftDefinition
  payloadCount: number
  warnings: string[]
}

// Folders inside a mod that hold assets, cockpit or weapon scripts rather than unit definitions.
const SKIPPED_FOLDERS = new Set(
  [
    'bin',
    'cockpit',
    'doc',
    'docs',
    'effects',
    'fm',
    'imagesgui',
    'input',
    'liveries',
    'missions',
    'options',
    'scripthook',
    'shapes',
    'skins',
    'sounds',
    'srs',
    'textures',
    'theme',
    'unitpayloads',
    'voip_radios',
    'weapons'
  ].map((name) => name.toLowerCase())
)
const MAX_LUA_FILE_BYTES = 2 * 1024 * 1024
const MAX_SCAN_DEPTH = 3

async function listDirectories(directory: string) {
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
}

async function readText(filePath: string) {
  try {
    const info = await stat(filePath)
    if (!info.isFile() || info.size > MAX_LUA_FILE_BYTES) return undefined
    return await readFile(filePath, 'utf8')
  } catch {
    return undefined
  }
}

async function listLuaFiles(directory: string, depth = 0): Promise<string[]> {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return []
  }

  const files: string[] = []
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      if (depth < MAX_SCAN_DEPTH && !SKIPPED_FOLDERS.has(entry.name.toLowerCase())) {
        files.push(...(await listLuaFiles(entryPath, depth + 1)))
      }
    } else if (entry.name.toLowerCase().endsWith('.lua') && entry.name !== 'entry.lua') {
      files.push(entryPath)
    }
  }
  return files
}

async function readPayloadFolder(directory: string) {
  const payloadsByUnit = new Map<string, DcsPayload[]>()
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return payloadsByUnit
  }

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.lua')) continue
    const source = await readText(path.join(directory, entry.name))
    const parsed = source ? parsePayloadFile(source) : undefined
    if (!parsed) continue
    payloadsByUnit.set(parsed.unitType, [
      ...(payloadsByUnit.get(parsed.unitType) ?? []),
      ...parsed.payloads
    ])
  }
  return payloadsByUnit
}

/** User-built Mission Editor payloads come first and replace mod payloads with the same name. */
function mergePayloads(userPayloads: DcsPayload[], modPayloads: DcsPayload[]) {
  const userNames = new Set(userPayloads.map((payload) => payload.name))
  return [...userPayloads, ...modPayloads.filter((payload) => !userNames.has(payload.name))]
}

/** Saved Games/DCS, DCS.openbeta and any other DCS* profile folder, release profile first. */
export async function findDcsProfileFolders(savedGamesRoot: string) {
  const folders = (await listDirectories(savedGamesRoot)).filter((name) => /^DCS/i.test(name))
  const rank = (name: string) => (name === 'DCS' ? 0 : name === 'DCS.openbeta' ? 1 : 2)
  return folders
    .sort((left, right) => rank(left) - rank(right) || left.localeCompare(right))
    .map((name) => path.join(savedGamesRoot, name))
}

/**
 * Variants such as UH-60L_DAP often only ship payloads and reuse the base unit's flight model;
 * borrow performance values from the unit whose type name is the longest prefix.
 */
function findVariantBase(unitType: string, units: Map<string, DcsUnitInfo>) {
  return [...units.values()]
    .filter((unit) => unitType.startsWith(unit.name))
    .sort((left, right) => right.name.length - left.name.length)[0]
}

async function scanModFolder(
  modPath: string,
  userPayloads: Map<string, DcsPayload[]>
): Promise<ScannedModAircraft[]> {
  const entrySource = await readText(path.join(modPath, 'entry.lua'))
  if (!entrySource) return []
  const entry = parseEntryLua(entrySource)

  const units = new Map<string, DcsUnitInfo>()
  for (const file of await listLuaFiles(modPath)) {
    const source = await readText(file)
    if (!source || !source.includes('M_fuel_max')) continue
    for (const unit of extractUnitDefinitions(source)) {
      if (!units.has(unit.name)) units.set(unit.name, unit)
    }
  }

  const modPayloads = await readPayloadFolder(path.join(modPath, 'UnitPayloads'))
  const unitTypes = [...new Set([...units.keys(), ...modPayloads.keys(), ...entry.flyableTypes])]
  const source: ModAircraftSource = {
    modFolder: path.basename(modPath),
    modPath,
    pluginId: entry.pluginId,
    modDisplayName: entry.displayName
  }

  return unitTypes.map((unitType) => {
    const payloads = mergePayloads(
      userPayloads.get(unitType) ?? [],
      modPayloads.get(unitType) ?? []
    )
    const unit = units.get(unitType) ?? findVariantBase(unitType, units)
    const { definition, warnings } = buildModAircraftDraft({
      unitType,
      unit: unit && { ...unit, name: unitType, displayName: units.get(unitType)?.displayName },
      fallbackDisplayName: unitTypes.length === 1 ? entry.displayName : undefined,
      flyable: entry.flyableTypes.includes(unitType),
      requiredModule: entry.pluginId,
      payloads
    })
    return { name: unitType, source, draft: definition, payloadCount: payloads.length, warnings }
  })
}

/** Find every aircraft defined by mods in the user's DCS Saved Games profiles. */
export async function scanInstalledModAircraft(savedGamesRoot: string) {
  const searchedFolders: string[] = []
  const found = new Map<string, ScannedModAircraft>()

  for (const profile of await findDcsProfileFolders(savedGamesRoot)) {
    const modsFolder = path.join(profile, 'Mods', 'aircraft')
    const modFolders = await listDirectories(modsFolder)
    if (modFolders.length === 0) continue
    searchedFolders.push(modsFolder)

    const userPayloads = await readPayloadFolder(
      path.join(profile, 'MissionEditor', 'UnitPayloads')
    )
    for (const modFolder of modFolders) {
      for (const aircraft of await scanModFolder(path.join(modsFolder, modFolder), userPayloads)) {
        // The same mod is often installed in several profiles; the first profile wins.
        if (!found.has(aircraft.name)) found.set(aircraft.name, aircraft)
      }
    }
  }

  return {
    searchedFolders,
    aircraft: [...found.values()].sort((left, right) =>
      left.draft.display_name.localeCompare(right.draft.display_name)
    )
  }
}
