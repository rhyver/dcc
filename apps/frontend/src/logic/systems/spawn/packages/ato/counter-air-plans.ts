import { config } from '@dcc/contracts'
import { theatreHasLandGraph } from '@dcc/campaign'
import { coalitionOperationProfile, flotAmbushDepth, flotCapDepth, flotSweepDepth } from '@dcc/data'

import { getObjectivePosition } from '@/logic/utils/get-objective-position'
import { calculateDistance } from '@/logic/utils/calculate-distance'
import {
  getCoalitionAirdromes,
  selectCapPatrolAssignment,
  type AirdromeSelection,
  type SpawnContext
} from '../common'
import { isEnemyKnown, INTEL_RETENTION_MS } from '../../../intel'
import type {
  Campaign,
  Coalition,
  Position,
  MissionPackage,
  AtoPackagePlan,
  RejectedAtoPackage
} from './types'
import {
  scaledMaxActive,
  hasAircraft,
  pickAircraft,
  activeTaskCount,
  activeAutomaticCapHomeBases,
  isAirbaseSupplyBlocked,
  getSupportedHomeBases
} from './availability'
import {
  collectExistingPackageTargetIds,
  FLOT_CAP_COVER_METERS,
  capPatrolPosition,
  selectFlotOrbitAssignment,
  createPlanId,
  addMinutes,
  pushRejection
} from './plan-helpers'

export function makeCapPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (
    activeTaskCount(draft, coalition, 'CAP') >=
    scaledMaxActive(draft, config.packages.CAP.maxActive[coalition])
  ) {
    pushRejection(rejected, 'cap', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'CAP')) {
    pushRejection(rejected, 'cap', 'no aircraft')
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'CAP')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'cap', 'supply blocked')
    return null
  }

  const enemyAirdromes = getCoalitionAirdromes(draft, context.theatre, context.enemyCoalition)
  const flotAssignment = selectFlotOrbitAssignment({
    draft,
    coalition,
    context,
    homeBases,
    maxDistance: config.packages.CAP.maxDistance,
    depth: flotCapDepth(coalitionOperationProfile(draft, coalition)),
    occupiedTask: 'CAP'
  })
  const assignment =
    flotAssignment ??
    selectCapPatrolAssignment({
      homeBases,
      enemyAirdromes,
      coveredHomeBases: activeAutomaticCapHomeBases(draft, coalition),
      maxHomeToEnemyDistance: config.packages.CAP.maxDistance * 2
    })
  if (!assignment) {
    pushRejection(rejected, 'cap', 'no target')
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
    pushRejection(rejected, 'cap', 'supply blocked', assignment.homeBase.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'CAP', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'cap', 'no aircraft')
    return null
  }

  const targetId = flotAssignment?.stationId ?? assignment.homeBase.name
  const tot = addMinutes(draft.time, 20)
  return {
    id: createPlanId('cap', targetId),
    kind: 'cap',
    type: 'CAP Package',
    coalition,
    priority: 70,
    reason: flotAssignment ? 'BARCAP on the FLOT' : 'Uncovered CAP lane',
    targetId,
    targetObjectiveId: targetId,
    targetType: 'airspace',
    tot,
    flights: [
      {
        role: 'cap',
        task: 'CAP',
        aircraftType,
        homeBase: assignment.homeBase,
        targetPosition: assignment.patrolCenter,
        patrolCenter: assignment.patrolCenter
      }
    ]
  }
}

const HAVCAP_RANGE_METERS = 45 * 1852
const AMBUSH_PATROL_MS = 15 * 60 * 1000
const AMBUSH_ALTITUDE_METERS = 450

export function makeHavcapPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  const pilots = draft.coalitions[coalition].downedPilots ?? []
  if (pilots.length === 0) return null
  if (
    activeTaskCount(draft, coalition, 'CAP') >=
    scaledMaxActive(draft, config.packages.CAP.maxActive[coalition])
  ) {
    pushRejection(rejected, 'cap', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'CAP')) {
    pushRejection(rejected, 'cap', 'no aircraft')
    return null
  }

  const covered = new Set(
    draft.coalitions[coalition].flightGroups.map((group) => group.target?.id).filter(Boolean)
  )
  const homeBases = getSupportedHomeBases(
    draft,
    coalition,
    getCoalitionAirdromes(draft, context.theatre, coalition),
    'CAP'
  )
  let chosen: {
    pilot: (typeof pilots)[number]
    homeBase: (typeof homeBases)[number]
    range: number
  } | null = null
  for (const pilot of pilots) {
    if (covered.has(pilot.id)) continue
    for (const homeBase of homeBases) {
      const range = calculateDistance(homeBase.position, pilot.position)
      if (range > HAVCAP_RANGE_METERS) continue
      if (!chosen || range < chosen.range) chosen = { pilot, homeBase, range }
    }
  }
  if (!chosen) {
    pushRejection(rejected, 'cap', 'no target')
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'CAP', chosen.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'cap', 'no aircraft')
    return null
  }

  const tot = addMinutes(draft.time, 10)
  return {
    id: createPlanId('cap', chosen.pilot.id),
    kind: 'cap',
    type: 'CAP Package',
    coalition,
    variantId: 'havcap',
    variantLabel: 'HAVCAP',
    priority: 86,
    reason: `HAVCAP over ${chosen.pilot.name}`,
    targetId: chosen.pilot.id,
    targetObjectiveId: chosen.pilot.id,
    targetType: 'Downed Pilot',
    tot,
    flights: [
      {
        role: 'cap',
        task: 'CAP',
        aircraftType,
        homeBase: chosen.homeBase,
        targetPosition: chosen.pilot.position,
        patrolCenter: chosen.pilot.position,
        tot,
        target: {
          id: chosen.pilot.id,
          type: 'Downed Pilot',
          objectiveId: chosen.pilot.id
        }
      }
    ]
  }
}

export function makeAmbushPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (!theatreHasLandGraph(context.theatre)) return null
  if (
    activeTaskCount(draft, coalition, 'CAP') >=
    scaledMaxActive(draft, config.packages.CAP.maxActive[coalition])
  ) {
    pushRejection(rejected, 'cap', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'CAP')) {
    pushRejection(rejected, 'cap', 'no aircraft')
    return null
  }
  if (
    draft.coalitions[coalition].packages.some(
      (pkg) => pkg.status === 'active' && pkg.variantId === 'ambush-cap'
    )
  ) {
    pushRejection(rejected, 'cap', 'duplicate target')
    return null
  }

  const homeBases = getSupportedHomeBases(
    draft,
    coalition,
    getCoalitionAirdromes(draft, context.theatre, coalition),
    'CAP'
  )
  const assignment = selectFlotOrbitAssignment({
    draft,
    coalition,
    context,
    homeBases,
    maxDistance: config.packages.CAP.maxDistance,
    depth: flotAmbushDepth(coalitionOperationProfile(draft, coalition)),
    occupiedTask: 'CAP',
    coverMeters: 4_000
  })
  if (!assignment) {
    pushRejection(rejected, 'cap', 'no target')
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'CAP', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'cap', 'no aircraft')
    return null
  }

  const tot = addMinutes(draft.time, 30)
  return {
    id: createPlanId('cap', `ambush-${assignment.stationId}`),
    kind: 'cap',
    type: 'CAP Package',
    coalition,
    variantId: 'ambush-cap',
    variantLabel: 'Ambush CAP',
    priority: 64,
    reason: 'Ambush CAP forward of the FLOT',
    targetId: `ambush-${assignment.stationId}`,
    targetObjectiveId: assignment.stationId,
    targetType: 'airspace',
    tot,
    flights: [
      {
        role: 'cap',
        task: 'CAP',
        aircraftType,
        homeBase: assignment.homeBase,
        targetPosition: assignment.patrolCenter,
        patrolCenter: assignment.patrolCenter,
        patrolAltitude: AMBUSH_ALTITUDE_METERS,
        patrolDurationMs: AMBUSH_PATROL_MS,
        tot
      }
    ]
  }
}

const INBOUND_ATTACK_PACKAGE_TYPES = new Set<MissionPackage['type']>([
  'Strike Package',
  'SEAD Strike Package',
  'SEAD Strategic Strike Package',
  'OCA Package',
  'SEAD OCA Package',
  'CAS Package',
  'DEAD Package',
  'Antiship Package'
])

function resolveThreatenedPosition(
  theatre: SpawnContext['theatre'],
  objectiveId: string
): Position | null {
  const airdrome = theatre.airdromeDetails[objectiveId]
  if (airdrome) return { x: airdrome.x, y: airdrome.y }
  return getObjectivePosition(theatre, objectiveId)
}

function inboundInterceptPoint(raider: Position, target: Position): Position {
  const dx = target.x - raider.x
  const dy = target.y - raider.y
  const distance = Math.hypot(dx, dy)
  if (distance === 0) return target
  const standoff = Math.min(25_000, Math.max(8_000, distance * 0.25))
  return {
    x: target.x - (dx / distance) * standoff,
    y: target.y - (dy / distance) * standoff
  }
}

function isAirspaceCoveredByCap(draft: Campaign, coalition: Coalition, position: Position) {
  return draft.coalitions[coalition].flightGroups
    .filter((group) => group.task === 'CAP')
    .some((group) => calculateDistance(capPatrolPosition(group), position) < FLOT_CAP_COVER_METERS)
}

function findInboundRaid(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext
): {
  packageId: string
  targetObjectiveId: string
  tot: Date
  interceptPoint: Position
} | null {
  const friendly = draft.coalitions[coalition]
  const enemy = draft.coalitions[context.enemyCoalition]
  const friendlyIds = new Set([...friendly.objectiveIds, ...friendly.airdromeNames])
  const assigned = collectExistingPackageTargetIds(draft, coalition)
  const ranked: Array<{
    packageId: string
    targetObjectiveId: string
    tot: Date
    interceptPoint: Position
  }> = []

  for (const inbound of enemy.packages) {
    if (inbound.status !== 'active') continue
    if (!INBOUND_ATTACK_PACKAGE_TYPES.has(inbound.type)) continue
    if (!friendlyIds.has(inbound.targetObjectiveId)) continue
    if (assigned.has(inbound.id)) continue

    const threatened = resolveThreatenedPosition(context.theatre, inbound.targetObjectiveId)
    if (!threatened) continue

    // Under fog of war a raid is only known once radar or a fighter has one of its flights.
    const raider = inbound.members
      .map((member) => enemy.flightGroups.find((group) => group.id === member.flightGroupId))
      .find(
        (group) => group != null && isEnemyKnown(draft, coalition, group.id, INTEL_RETENTION_MS)
      )
    if (!raider && !isEnemyKnown(draft, coalition, inbound.id)) continue
    const interceptPoint = raider ? inboundInterceptPoint(raider.position, threatened) : threatened
    if (isAirspaceCoveredByCap(draft, coalition, interceptPoint)) continue

    ranked.push({
      packageId: inbound.id,
      targetObjectiveId: inbound.targetObjectiveId,
      tot: inbound.tot,
      interceptPoint
    })
  }

  ranked.sort((left, right) => left.tot.getTime() - right.tot.getTime())
  return ranked[0] ?? null
}

export function makeInterceptPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (
    activeTaskCount(draft, coalition, 'Intercept') >=
    scaledMaxActive(draft, config.packages.Intercept.maxActive[coalition])
  ) {
    pushRejection(rejected, 'intercept', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'Intercept')) {
    pushRejection(rejected, 'intercept', 'no aircraft')
    return null
  }

  const inbound = findInboundRaid(draft, coalition, context)
  if (!inbound) {
    pushRejection(rejected, 'intercept', 'no target')
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'Intercept')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'intercept', 'supply blocked')
    return null
  }

  let nearest: AirdromeSelection | null = null
  let nearestRange = Number.POSITIVE_INFINITY
  for (const homeBase of homeBases) {
    const range = calculateDistance(homeBase.position, inbound.interceptPoint)
    if (range > config.packages.Intercept.maxDistance || range >= nearestRange) continue
    nearest = homeBase
    nearestRange = range
  }
  if (!nearest) {
    pushRejection(rejected, 'intercept', 'out of range', inbound.packageId)
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, nearest.name)) {
    pushRejection(rejected, 'intercept', 'supply blocked', nearest.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'Intercept', nearest.name)
  if (!aircraftType) {
    pushRejection(rejected, 'intercept', 'no aircraft')
    return null
  }

  const cruiseSpeed = 220
  const travelMs = nearestRange > 0 ? (nearestRange / cruiseSpeed) * 1000 : 0
  const startupMs = 10 * 60 * 1000
  const arriveEarlyMs = 5 * 60 * 1000
  const startTime = new Date(
    Math.max(
      draft.time.getTime() + startupMs,
      inbound.tot.getTime() - arriveEarlyMs - travelMs - startupMs
    )
  )

  const profile = coalitionOperationProfile(draft, coalition)
  return {
    id: createPlanId('intercept', inbound.packageId),
    kind: 'intercept',
    type: 'Intercept Package',
    coalition,
    priority: profile.archetype === 'defense-crisis' ? 94 : 88,
    reason: 'Scramble against an inbound raid',
    targetId: inbound.packageId,
    targetObjectiveId: inbound.targetObjectiveId,
    targetType: 'raid',
    tot: inbound.tot,
    flights: [
      {
        role: 'intercept',
        task: 'Intercept',
        aircraftType,
        homeBase: nearest,
        target: {
          id: inbound.packageId,
          type: 'Package',
          objectiveId: inbound.targetObjectiveId
        },
        targetPosition: inbound.interceptPoint,
        tot: startTime
      }
    ]
  }
}

export function makeSweepPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  const profile = coalitionOperationProfile(draft, coalition)
  if (profile.tempo === 'cautious' || profile.archetype === 'defense-crisis') {
    pushRejection(rejected, 'sweep', 'no target')
    return null
  }
  if (
    activeTaskCount(draft, coalition, 'Fighter Sweep') >=
    scaledMaxActive(draft, config.packages['Fighter Sweep'].maxActive[coalition])
  ) {
    pushRejection(rejected, 'sweep', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'Fighter Sweep')) {
    pushRejection(rejected, 'sweep', 'no aircraft')
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'Fighter Sweep')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'sweep', 'supply blocked')
    return null
  }

  const enemyAirdromes = getCoalitionAirdromes(draft, context.theatre, context.enemyCoalition)
  const flotAssignment = selectFlotOrbitAssignment({
    draft,
    coalition,
    context,
    homeBases,
    maxDistance: config.packages['Fighter Sweep'].maxDistance,
    depth: flotSweepDepth(profile),
    occupiedTask: 'Fighter Sweep'
  })
  const laneAssignment = flotAssignment
    ? null
    : selectCapPatrolAssignment({
        homeBases,
        enemyAirdromes,
        coveredHomeBases: new Set(),
        maxHomeToEnemyDistance: config.packages['Fighter Sweep'].maxDistance
      })
  const assignment = flotAssignment
    ? flotAssignment
    : laneAssignment
      ? {
          homeBase: laneAssignment.homeBase,
          patrolCenter: {
            x:
              laneAssignment.homeBase.position.x +
              (laneAssignment.patrolCenter.x - laneAssignment.homeBase.position.x) * 2,
            y:
              laneAssignment.homeBase.position.y +
              (laneAssignment.patrolCenter.y - laneAssignment.homeBase.position.y) * 2
          }
        }
      : null
  if (!assignment) {
    pushRejection(rejected, 'sweep', 'no target')
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
    pushRejection(rejected, 'sweep', 'supply blocked', assignment.homeBase.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'Fighter Sweep', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'sweep', 'no aircraft')
    return null
  }

  const targetId = flotAssignment
    ? `sweep-${flotAssignment.stationId}`
    : `sweep-${assignment.homeBase.name}`
  const tot = addMinutes(draft.time, 25)
  return {
    id: createPlanId('sweep', targetId),
    kind: 'sweep',
    type: 'Sweep Package',
    coalition,
    priority: profile.archetype === 'air-superiority' ? 82 : 74,
    reason: flotAssignment ? 'Fighter sweep past the FLOT' : 'Fighter sweep toward enemy airspace',
    targetId,
    targetObjectiveId: targetId,
    targetType: 'airspace',
    tot,
    flights: [
      {
        role: 'sweep',
        task: 'Fighter Sweep',
        aircraftType,
        homeBase: assignment.homeBase,
        targetPosition: assignment.patrolCenter,
        patrolCenter: assignment.patrolCenter,
        tot
      }
    ]
  }
}
