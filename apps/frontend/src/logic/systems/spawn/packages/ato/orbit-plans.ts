import { config } from '@dcc/contracts'
import { coalitionOperationProfile, flotAwacsDepth, flotEcmDepth } from '@dcc/data'

import { getCoalitionAirdromes, selectCapPatrolAssignment, type SpawnContext } from '../common'
import type { Campaign, Coalition, Position, AtoPackagePlan, RejectedAtoPackage } from './types'
import {
  scaledMaxActive,
  hasAircraft,
  pickAircraft,
  activeTaskCount,
  isAirbaseSupplyBlocked,
  getSupportedHomeBases
} from './availability'
import { selectFlotOrbitAssignment, createPlanId, addMinutes, pushRejection } from './plan-helpers'

function pullOrbitTowardHome(home: Position, patrolCenter: Position, factor: number): Position {
  return {
    x: home.x + (patrolCenter.x - home.x) * factor,
    y: home.y + (patrolCenter.y - home.y) * factor
  }
}

export function ecmOrbitIsUp(draft: Campaign, coalition: Coalition) {
  return draft.coalitions[coalition].flightGroups.some((group) => {
    if (group.task !== 'ECM') return false
    const start = group.flightplan.startTime
    return new Date(start).getTime() <= draft.time.getTime()
  })
}

export function makeAwacsPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (
    activeTaskCount(draft, coalition, 'AWACS') >=
    scaledMaxActive(draft, config.packages.AWACS.maxActive[coalition])
  ) {
    pushRejection(rejected, 'awacs', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'AWACS')) {
    pushRejection(rejected, 'awacs', 'no aircraft')
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'AWACS')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'awacs', 'supply blocked')
    return null
  }

  const profile = coalitionOperationProfile(draft, coalition)
  const enemyAirdromes = getCoalitionAirdromes(draft, context.theatre, context.enemyCoalition)
  const flotAssignment = selectFlotOrbitAssignment({
    draft,
    coalition,
    context,
    homeBases,
    maxDistance: config.packages.AWACS.maxDistance,
    depth: flotAwacsDepth(profile),
    occupiedTask: 'AWACS'
  })
  const laneAssignment = flotAssignment
    ? null
    : selectCapPatrolAssignment({
        homeBases,
        enemyAirdromes,
        coveredHomeBases: new Set(),
        maxHomeToEnemyDistance: config.packages.AWACS.maxDistance
      })
  const assignment = flotAssignment
    ? flotAssignment
    : laneAssignment
      ? {
          homeBase: laneAssignment.homeBase,
          patrolCenter: pullOrbitTowardHome(
            laneAssignment.homeBase.position,
            laneAssignment.patrolCenter,
            0.5
          )
        }
      : null
  if (!assignment) {
    pushRejection(rejected, 'awacs', 'no target')
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
    pushRejection(rejected, 'awacs', 'supply blocked', assignment.homeBase.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'AWACS', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'awacs', 'no aircraft')
    return null
  }

  const targetId = flotAssignment
    ? `awacs-${flotAssignment.stationId}`
    : `awacs-${assignment.homeBase.name}`
  const tot = addMinutes(draft.time, 15)
  return {
    id: createPlanId('awacs', targetId),
    kind: 'awacs',
    type: 'AWACS Package',
    coalition,
    priority:
      profile.archetype === 'air-superiority'
        ? 84
        : profile.archetype === 'defense-crisis'
          ? 76
          : 78,
    reason: flotAssignment ? 'AWACS orbit behind the FLOT' : 'AWACS orbit behind own lines',
    targetId,
    targetObjectiveId: targetId,
    targetType: 'airspace',
    tot,
    flights: [
      {
        role: 'awacs',
        task: 'AWACS',
        aircraftType,
        homeBase: assignment.homeBase,
        targetPosition: assignment.patrolCenter,
        patrolCenter: assignment.patrolCenter,
        tot
      }
    ]
  }
}

export function makeEcmPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (
    activeTaskCount(draft, coalition, 'ECM') >=
    scaledMaxActive(draft, config.packages.ECM.maxActive[coalition])
  ) {
    pushRejection(rejected, 'ecm', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'ECM')) {
    pushRejection(rejected, 'ecm', 'no aircraft')
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'ECM')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'ecm', 'supply blocked')
    return null
  }

  const profile = coalitionOperationProfile(draft, coalition)
  const enemyAirdromes = getCoalitionAirdromes(draft, context.theatre, context.enemyCoalition)
  const flotAssignment = selectFlotOrbitAssignment({
    draft,
    coalition,
    context,
    homeBases,
    maxDistance: config.packages.ECM.maxDistance,
    depth: flotEcmDepth(profile),
    occupiedTask: 'ECM'
  })
  const laneAssignment = flotAssignment
    ? null
    : selectCapPatrolAssignment({
        homeBases,
        enemyAirdromes,
        coveredHomeBases: new Set(),
        maxHomeToEnemyDistance: config.packages.ECM.maxDistance
      })
  const assignment = flotAssignment
    ? flotAssignment
    : laneAssignment
      ? {
          homeBase: laneAssignment.homeBase,
          patrolCenter: pullOrbitTowardHome(
            laneAssignment.homeBase.position,
            laneAssignment.patrolCenter,
            0.35
          )
        }
      : null
  if (!assignment) {
    pushRejection(rejected, 'ecm', 'no target')
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
    pushRejection(rejected, 'ecm', 'supply blocked', assignment.homeBase.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'ECM', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'ecm', 'no aircraft')
    return null
  }

  const targetId = flotAssignment
    ? `ecm-${flotAssignment.stationId}`
    : `ecm-${assignment.homeBase.name}`
  const tot = addMinutes(draft.time, 20)
  return {
    id: createPlanId('ecm', targetId),
    kind: 'ecm',
    type: 'ECM Package',
    coalition,
    priority: profile.archetype === 'defense-crisis' ? 70 : 80,
    reason: flotAssignment
      ? 'ECM orbit between the FLOT and the AWACS'
      : 'ECM orbit behind own lines',
    targetId,
    targetObjectiveId: targetId,
    targetType: 'airspace',
    tot,
    flights: [
      {
        role: 'ecm',
        task: 'ECM',
        aircraftType,
        homeBase: assignment.homeBase,
        targetPosition: assignment.patrolCenter,
        patrolCenter: assignment.patrolCenter,
        tot
      }
    ]
  }
}
