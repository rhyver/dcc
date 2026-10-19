import { parse } from '@dcc/lua-table'

// Best-effort readers for the Lua files that DCS aircraft mods ship. Mods are hand-written Lua,
// so everything here is defensive: unknown shapes yield undefined instead of throwing.

export type DcsPayload = {
  name: string
  displayName?: string
  pylons: { CLSID: string; num: number }[]
  /** Numeric DCS Mission Editor task ids */
  tasks: number[]
}

export type DcsPayloadFile = {
  unitType: string
  payloads: DcsPayload[]
}

export type DcsUnitInfo = {
  name: string
  displayName?: string
  maxFuel?: number
  maxHeight?: number
  maxSpeedAtAltitude?: number
  maxSpeedAtSeaLevel?: number
  cruiseSpeed?: number
  chaff?: number
  flare?: number
  /** DCS task identifiers from aircraft_task(...), e.g. "CAP", "GroundAttack" */
  tasks: string[]
  isHelicopter: boolean
  carrierCapable: boolean
}

export type DcsEntryInfo = {
  pluginId?: string
  displayName?: string
  flyableTypes: string[]
}

const LUA_CONSTANTS: Record<string, number> = {
  POUNDS_TO_KG: 0.453592,
  LBS_TO_KG: 0.453592,
  FEET_TO_M: 0.3048,
  FT_TO_M: 0.3048,
  KNOTS_TO_MPS: 0.514444,
  KTS_TO_MPS: 0.514444,
  NM_TO_M: 1852
}

/** Remove Lua comments while leaving string literals intact. */
export function stripLuaComments(source: string) {
  let result = ''
  let index = 0
  while (index < source.length) {
    const char = source[index]
    if (char === '"' || char === "'") {
      const start = index
      index++
      while (index < source.length && source[index] !== char && source[index] !== '\n') {
        index += source[index] === '\\' ? 2 : 1
      }
      index++
      result += source.slice(start, index)
      continue
    }
    if (char === '-' && source[index + 1] === '-') {
      const longComment = /^--\[(=*)\[/.exec(source.slice(index, index + 16))
      if (longComment) {
        const end = source.indexOf(`]${longComment[1]}]`, index)
        index = end === -1 ? source.length : end + longComment[1].length + 2
      } else {
        const end = source.indexOf('\n', index)
        index = end === -1 ? source.length : end
      }
      continue
    }
    result += char
    index++
  }
  return result
}

/** Evaluate simple numeric products such as `5440*POUNDS_TO_KG`. */
export function evaluateLuaNumber(expression: string): number | undefined {
  const factors = expression.trim().split(/\s*([*/])\s*/)
  let value: number | undefined
  let operator = '*'
  for (const token of factors) {
    if (token === '*' || token === '/') {
      operator = token
      continue
    }
    const factor = /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(token) ? Number(token) : LUA_CONSTANTS[token]
    if (factor == null || Number.isNaN(factor)) return undefined
    value = value == null ? factor : operator === '*' ? value * factor : value / factor
  }
  return value
}

function readNumber(segment: string, key: string) {
  const match = new RegExp(`(?<![A-Za-z0-9_])${key}\\s*=\\s*([^,\\n}]+)`).exec(segment)
  return match ? evaluateLuaNumber(match[1]) : undefined
}

function readCountermeasure(segment: string, key: 'chaff' | 'flare') {
  const match = new RegExp(`(?<![A-Za-z0-9_])${key}\\s*=\\s*\\{[^}]*?default\\s*=\\s*(\\d+)`).exec(
    segment
  )
  return match ? Number(match[1]) : undefined
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.filter((item) => item != null)
  const record = asRecord(value)
  return record ? Object.values(record) : []
}

/** Parse a Mission Editor UnitPayloads file (`local unitPayloads = {...} return unitPayloads`). */
export function parsePayloadFile(source: string): DcsPayloadFile | undefined {
  const cleaned = stripLuaComments(source)
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined

  const parsed = parse(cleaned.slice(start, end + 1), {
    mixedKeyTypes: true,
    booleanKeys: true,
    nonPositiveIntegerKeys: true
  })
  if (parsed.isErr()) return undefined

  const root = asRecord(parsed.value)
  if (!root) return undefined
  const unitType =
    typeof root.unitType === 'string'
      ? root.unitType
      : typeof root.name === 'string'
        ? root.name
        : ''
  if (!unitType) return undefined

  const payloads: DcsPayload[] = []
  for (const rawPayload of asList(root.payloads)) {
    const payload = asRecord(rawPayload)
    if (!payload || typeof payload.name !== 'string') continue

    const pylons = asList(payload.pylons).flatMap((rawPylon) => {
      const pylon = asRecord(rawPylon)
      if (!pylon || typeof pylon.CLSID !== 'string' || typeof pylon.num !== 'number') return []
      // <CLEAN> is the Mission Editor's marker for an explicitly empty station.
      if (pylon.CLSID === '<CLEAN>') return []
      return [{ CLSID: pylon.CLSID, num: pylon.num }]
    })
    const tasks = asList(payload.tasks).filter((task): task is number => typeof task === 'number')

    payloads.push({
      name: payload.name,
      displayName: typeof payload.displayName === 'string' ? payload.displayName : undefined,
      pylons: pylons.sort((left, right) => left.num - right.num),
      tasks
    })
  }

  return { unitType, payloads }
}

/**
 * Find aircraft unit definitions (`Name = '...'` ... `M_fuel_max = ...`) in a mod Lua file and
 * read the performance values DCC needs.
 */
export function extractUnitDefinitions(source: string): DcsUnitInfo[] {
  const cleaned = stripLuaComments(source)
  const nameMatches = [...cleaned.matchAll(/(?<![A-Za-z0-9_])Name\s*=\s*(['"])([^'"]+)\1/g)]
  const fuelIndexes = [...cleaned.matchAll(/(?<![A-Za-z0-9_])M_fuel_max\s*=/g)].map(
    (match) => match.index
  )

  // A unit's `Name` is the one directly followed by its `DisplayName`; other `Name` keys belong to
  // nested tables such as LandRWCategories.
  const isUnitName = (match: RegExpExecArray) =>
    /^\s*,?\s*DisplayName\s*=/.test(
      cleaned.slice(match.index + match[0].length, match.index + match[0].length + 200)
    )

  const unitStarts: { name: string; index: number }[] = []
  let previousFuelIndex = -1
  for (const fuelIndex of fuelIndexes) {
    const inRange = nameMatches.filter(
      (match) => match.index > previousFuelIndex && match.index < fuelIndex
    )
    const owner = inRange.find(isUnitName) ?? inRange[0]
    previousFuelIndex = fuelIndex
    if (owner && !unitStarts.some((start) => start.index === owner.index)) {
      unitStarts.push({ name: owner[2], index: owner.index })
    }
  }

  return unitStarts.map((start, position) => {
    const segment = cleaned.slice(start.index, unitStarts[position + 1]?.index ?? cleaned.length)
    const displayName = /(?<![A-Za-z0-9_])DisplayName\s*=\s*_?\(?\s*(['"])([^'"]+)\1/.exec(segment)
    const tasks = [...segment.matchAll(/aircraft_task\(\s*([A-Za-z]+)\s*\)/g)].map(
      (match) => match[1]
    )

    return {
      name: start.name,
      displayName: displayName?.[2],
      maxFuel: readNumber(segment, 'M_fuel_max'),
      maxHeight: readNumber(segment, 'H_max'),
      maxSpeedAtAltitude: readNumber(segment, 'V_max_h'),
      maxSpeedAtSeaLevel: readNumber(segment, 'V_max_sea_level'),
      cruiseSpeed: readNumber(segment, 'V_opt'),
      chaff: readCountermeasure(segment, 'chaff'),
      flare: readCountermeasure(segment, 'flare'),
      tasks: [...new Set(tasks)],
      isHelicopter: /(?<![A-Za-z0-9_])(rotor_diameter|rotor_height|rotor_RPM|main_rotor)/.test(
        segment
      ),
      carrierCapable: /["']AircraftCarrier/.test(segment)
    }
  })
}

/** Read plugin id, display name and player-flyable unit types from a mod's entry.lua. */
export function parseEntryLua(source: string): DcsEntryInfo {
  const cleaned = stripLuaComments(source)

  let pluginId: string | undefined
  const plugin = /declare_plugin\s*\(\s*(?:(['"])([^'"]+)\1|([A-Za-z_][A-Za-z0-9_]*))/.exec(cleaned)
  if (plugin?.[2]) {
    pluginId = plugin[2]
  } else if (plugin?.[3]) {
    const variable = new RegExp(`(?<![A-Za-z0-9_])${plugin[3]}\\s*=\\s*(['"])([^'"]+)\\1`).exec(
      cleaned
    )
    pluginId = variable?.[2]
  }

  const displayName = /(?<![A-Za-z0-9_])displayName\s*=\s*_?\(?\s*(['"])([^'"]+)\1/.exec(cleaned)
  const flyableTypes = [...cleaned.matchAll(/make_flyable\s*\(\s*(['"])([^'"]+)\1/g)].map(
    (match) => match[2]
  )

  return { pluginId, displayName: displayName?.[2], flyableTypes: [...new Set(flyableTypes)] }
}
