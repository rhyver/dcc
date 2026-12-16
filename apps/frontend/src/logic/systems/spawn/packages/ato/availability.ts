import { config, resolveAirActivity, schemas } from '@dcc/contracts'
import { getAircraftDefinitions } from '@dcc/data'

import { hasAirframes } from '../../../air-order-of-battle'
import { canOperateFromHomeBase, pickRandomAircraftType, type AirdromeSelection } from '../common'
import { canSupportFlightLogistics, getNodeSupply } from '../../../update-supply'
import { isAirdromeRecovering } from '../../../airport-capture'
import type { Campaign, Coalition, FlightTask, FlightPlanDescriptor, AtoPackagePlan } from './types'

/** Per-task active limits follow the campaign's air activity multiplier. */
export function scaledMaxActive(draft: Campaign, base: number) {
  return Math.max(1, Math.round(base * resolveAirActivity(draft.campaignParams?.airActivity)))
}

function turnaroundKey(homeBase: string, aircraftType: string) {
  return `${homeBase}:${aircraftType}`
}

function aircraftIsTurning(
  draft: Campaign,
  coalition: Coalition,
  homeBase: string,
  aircraftType: string
) {
  const until =
    draft.coalitions[coalition].aircraftTurnaroundUntil?.[turnaroundKey(homeBase, aircraftType)]
  return until != null && until > draft.time.getTime()
}

function readyAircraftTypes(
  draft: Campaign,
  coalition: Coalition,
  task: FlightTask,
  homeBase?: string
) {
  const types = getAvailableAircraftTypes(draft, coalition, task)
  if (!homeBase) return types
  return types.filter(
    (type) =>
      canOperateFromHomeBase(draft, coalition, homeBase, type) &&
      !aircraftIsTurning(draft, coalition, homeBase, type)
  )
}

export function hasAircraft(draft: Campaign, coalition: Coalition, task: FlightTask) {
  return getAvailableAircraftTypes(draft, coalition, task).length > 0
}

export function pickAircraft(
  draft: Campaign,
  coalition: Coalition,
  task: FlightTask,
  homeBase?: string
) {
  return pickRandomAircraftType(readyAircraftTypes(draft, coalition, task, homeBase))
}

/** Types the coalition flies for the task and still has enough airframes of on the ground. */
function getAvailableAircraftTypes(draft: Campaign, coalition: Coalition, task: FlightTask) {
  const needed = getTaskAircraftCount(task)
  return getConfiguredAircraftTypes(draft, coalition, task).filter((type) =>
    hasAirframes(draft, coalition, type, needed)
  )
}

function getConfiguredAircraftTypes(draft: Campaign, coalition: Coalition, task: FlightTask) {
  if (task === 'Intercept' || task === 'Fighter Sweep') {
    return schemas.resolveTaskAircraftTypes(draft.coalitions[coalition].aircraftTypes, task)
  }

  const configuredAircraftTypes = draft.coalitions[coalition].aircraftTypes[task] ?? []
  if (configuredAircraftTypes.length > 0 || task !== 'DEAD') {
    return configuredAircraftTypes
  }

  const coalitionAircraftTypes = new Set(
    Object.values(draft.coalitions[coalition].aircraftTypes).flat()
  )

  return [...coalitionAircraftTypes].filter((aircraftType) =>
    getAircraftDefinitions().some(
      (aircraft) => aircraft.name === aircraftType && aircraft.availableTasks.includes(task)
    )
  )
}

export function activeTaskCount(draft: Campaign, coalition: Coalition, task: FlightTask) {
  return draft.coalitions[coalition].flightGroups.filter((group) => group.task === task).length
}

export function activeAircraftCount(draft: Campaign, coalition: Coalition) {
  return draft.coalitions[coalition].flightGroups.reduce(
    (sum, group) => sum + group.aircrafts.length,
    0
  )
}

export function getFlightAircraftCount(flight: FlightPlanDescriptor) {
  return flight.aircraftCount ?? getTaskAircraftCount(flight.task)
}

function getTaskAircraftCount(task: FlightTask) {
  if (task === 'Strategic Strike') {
    return config.packages['Strategic Strike'].maxAircraftsPerGroup
  }
  const packageConfig = config.packages[task as keyof typeof config.packages]
  return packageConfig && 'aircraftsPerGroup' in packageConfig ? packageConfig.aircraftsPerGroup : 1
}

export function getPlanAircraftCount(plan: AtoPackagePlan) {
  return plan.flights.reduce((sum, flight) => sum + getFlightAircraftCount(flight), 0)
}

export function activeAutomaticCapHomeBases(draft: Campaign, coalition: Coalition) {
  return new Set(
    draft.coalitions[coalition].flightGroups
      .filter((group) => group.task === 'CAP' && group.spawnSource !== 'manual')
      .map((group) => group.homeBase)
  )
}

function getSupplySpawnModifier(draft: Campaign, coalition: Coalition, airbaseName: string) {
  const supply = getNodeSupply(draft, coalition, airbaseName)
  if (!supply) return 1

  switch (supply.status) {
    case 'abundant':
    case 'adequate':
    case 'low':
      return 1
    case 'critical':
      return 0.5
    case 'depleted':
      return 0
  }
}

export function isAirbaseSupplyBlocked(draft: Campaign, coalition: Coalition, airbaseName: string) {
  return (
    getSupplySpawnModifier(draft, coalition, airbaseName) <= 0 ||
    isAirdromeRecovering(draft, coalition, airbaseName)
  )
}

function canHomeBaseSupportTask(
  draft: Campaign,
  coalition: Coalition,
  homeBase: AirdromeSelection,
  task: FlightTask
) {
  return (
    !isAirbaseSupplyBlocked(draft, coalition, homeBase.name) &&
    readyAircraftTypes(draft, coalition, task, homeBase.name).length > 0 &&
    canSupportFlightLogistics(
      getNodeSupply(draft, coalition, homeBase.name),
      task,
      getTaskAircraftCount(task)
    )
  )
}

export function getSupportedHomeBases(
  draft: Campaign,
  coalition: Coalition,
  homeBases: AirdromeSelection[],
  task: FlightTask
) {
  return homeBases.filter((homeBase) => canHomeBaseSupportTask(draft, coalition, homeBase, task))
}
