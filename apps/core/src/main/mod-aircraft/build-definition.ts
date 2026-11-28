import { schemas } from '@dcc/contracts'
import * as z from 'zod'

import type { DcsPayload, DcsUnitInfo } from './dcs-lua'

type AircraftDefinition = z.infer<typeof schemas.dcs.aircraft>
type Task = z.infer<typeof schemas.task>
type Loadout = AircraftDefinition['loadouts'][number]

// Mission Editor task ids as used in UnitPayloads files.
const DCS_TASK_IDS: Record<number, string> = {
  10: 'Intercept',
  11: 'CAP',
  13: 'Refueling',
  14: 'AWACS',
  16: 'AFAC',
  17: 'Reconnaissance',
  18: 'Escort',
  19: 'FighterSweep',
  29: 'SEAD',
  30: 'AntishipStrike',
  31: 'CAS',
  32: 'GroundAttack',
  33: 'PinpointStrike',
  34: 'RunwayAttack',
  35: 'Transport'
}

const DCS_TASK_TO_DCC: Record<string, Task> = {
  CAP: 'CAP',
  Escort: 'Escort',
  FighterSweep: 'Fighter Sweep',
  Intercept: 'Intercept',
  CAS: 'CAS',
  GroundAttack: 'Ground Attack',
  RunwayAttack: 'Runway Attack',
  AntishipStrike: 'Antiship Strike',
  SEAD: 'SEAD',
  PinpointStrike: 'Pinpoint Strike',
  AFAC: 'AFAC',
  AWACS: 'AWACS',
  Refueling: 'Refueling',
  Transport: 'Transport'
}

// DCC tasks without a DCS equivalent, filled from the closest DCS loadout.
const DERIVED_TASKS: { task: Task; from: Task[] }[] = [
  { task: 'DEAD', from: ['SEAD', 'Pinpoint Strike'] }
]

const MPS_TO_KMH = 3.6

export function mapDcsTask(dcsTask: string | number): Task | undefined {
  const name = typeof dcsTask === 'number' ? DCS_TASK_IDS[dcsTask] : dcsTask
  return name ? DCS_TASK_TO_DCC[name] : undefined
}

export type ModAircraftDraftInput = {
  unitType: string
  unit?: DcsUnitInfo
  fallbackDisplayName?: string
  /** DCS plugin id from the mod's declare_plugin() */
  requiredModule?: string
  flyable: boolean
  /** Ordered by preference; the first loadout per task is the one DCC uses. */
  payloads: DcsPayload[]
}

export type ModAircraftDraft = {
  definition: AircraftDefinition
  warnings: string[]
}

function toLoadout(payload: DcsPayload, task: Loadout['task']): Loadout {
  return {
    task,
    name: payload.name,
    displayName: payload.displayName ?? payload.name,
    pylons: payload.pylons
  }
}

export function buildLoadouts(payloads: DcsPayload[]) {
  const loadouts: Loadout[] = []
  for (const payload of payloads) {
    const tasks = new Set(
      payload.tasks.map((task) => mapDcsTask(task)).filter((task) => task != null)
    )
    for (const task of tasks) {
      loadouts.push(toLoadout(payload, task))
    }
  }

  for (const derived of DERIVED_TASKS) {
    if (loadouts.some((loadout) => loadout.task === derived.task)) continue
    const source = derived.from
      .map((task) => loadouts.find((loadout) => loadout.task === task))
      .find((loadout) => loadout != null)
    if (source) loadouts.push({ ...source, task: derived.task })
  }

  const first = payloads[0]
  loadouts.unshift(
    first
      ? toLoadout(first, 'default')
      : { task: 'default', name: 'default', displayName: 'Default', pylons: [] }
  )
  return loadouts
}

function round(value: number, digits = 0) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function buildModAircraftDraft(input: ModAircraftDraftInput): ModAircraftDraft {
  const { unit } = input
  const warnings: string[] = []
  const isHelicopter = unit?.isHelicopter ?? false

  const loadouts = buildLoadouts(input.payloads)
  const loadoutTasks = loadouts.map((loadout) => loadout.task).filter((task) => task !== 'default')
  const unitTasks = (unit?.tasks ?? [])
    .map((task) => mapDcsTask(task))
    .filter((task) => task != null)
  const availableTasks = [...new Set<Task>([...unitTasks, ...loadoutTasks])]

  if (input.payloads.length === 0) {
    warnings.push(
      'No loadouts found. Build loadouts for this aircraft in the DCS Mission Editor, then use Re-import.'
    )
  }
  if (availableTasks.length === 0) {
    warnings.push('No supported tasks detected. Select the tasks this aircraft should fly.')
  }

  const maxSpeedMps = unit?.maxSpeedAtAltitude ?? unit?.maxSpeedAtSeaLevel
  const seaLevelSpeedMps = unit?.maxSpeedAtSeaLevel ?? maxSpeedMps
  if (!unit || maxSpeedMps == null || unit.maxFuel == null || unit.maxHeight == null) {
    warnings.push('Some performance values could not be read from the mod. Check the defaults.')
  }

  // Some mods ship nonsensical AI cruise speeds; keep it within a plausible band of max speed.
  let cruiseSpeed = unit?.cruiseSpeed ?? (isHelicopter ? 50 : 220)
  if (
    seaLevelSpeedMps != null &&
    (cruiseSpeed < seaLevelSpeedMps * 0.3 || cruiseSpeed > seaLevelSpeedMps)
  ) {
    cruiseSpeed = seaLevelSpeedMps * 0.65
  }

  const maxHeight = unit?.maxHeight ?? (isHelicopter ? 5000 : 12000)
  const cruiseAltitude = isHelicopter ? 150 : Math.min(6096, round(maxHeight * 0.6))

  const definition: AircraftDefinition = {
    name: input.unitType,
    display_name: unit?.displayName ?? input.fallbackDisplayName ?? input.unitType,
    chaff: unit?.chaff ?? 0,
    flare: unit?.flare ?? 0,
    max_fuel: round(unit?.maxFuel ?? (isHelicopter ? 500 : 3000)),
    max_height: round(maxHeight),
    max_speed: round((maxSpeedMps ?? (isHelicopter ? 70 : 250)) * MPS_TO_KMH),
    availableTasks,
    controllable: input.flyable,
    isHelicopter,
    isMod: true,
    requiredModule: input.requiredModule,
    cruiseAltitude,
    cruiseSpeed: round(cruiseSpeed, 2),
    era: 'Late CW',
    carrierCapable: unit?.carrierCapable ?? false,
    loadouts
  }

  return { definition, warnings }
}
