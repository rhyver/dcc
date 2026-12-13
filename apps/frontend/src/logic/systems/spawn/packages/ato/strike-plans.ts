import { config } from '@dcc/contracts'
import { coalitionOperationProfile } from '@dcc/data'

import { getObjectivePosition } from '@/logic/utils/get-objective-position'
import { getClosestThreateningSam } from '@/logic/utils/threat-analyzer'
import { calculateDistance } from '@/logic/utils/calculate-distance'
import { getIadsEmitterTargets } from '@/logic/iads-emitter-targets'
import {
  getCoalitionAirdromes,
  selectHomeBaseAndTarget,
  type AirdromeSelection,
  type SpawnContext
} from '../common'
import { isLogisticsStructure } from '../../../logistics-interdiction'
import {
  doctrineStrikePriorityBoost,
  groundOffensiveOpen,
  strategicTargetsOpen,
  strikeStructuresForDoctrine
} from '../../../campaign-doctrine'
import { activeRoadCutKeys, roadTargetId } from '../../../road-cuts'
import { isAirdromeRecovering } from '../../../airport-capture'
import { isEnemyKnown } from '../../../intel'
import { isPlanSuppressed, priorityScore } from '../../../commander-priorities'
import type {
  Campaign,
  Coalition,
  Position,
  AtoPackageKind,
  FlightPlanDescriptor,
  AtoPackagePlan,
  RejectedAtoPackage
} from './types'
import {
  scaledMaxActive,
  hasAircraft,
  pickAircraft,
  activeTaskCount,
  isAirbaseSupplyBlocked,
  getSupportedHomeBases
} from './availability'
import {
  isTargetAlreadyAssigned,
  collectExistingPackageTargetIds,
  createPlanId,
  addMinutes,
  pushRejection,
  escortPatrolCenter
} from './plan-helpers'
import { ecmOrbitIsUp } from './orbit-plans'

function strikeWaitsForSuppression(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  targetPosition: Position,
  flights: FlightPlanDescriptor[]
) {
  if (ecmOrbitIsUp(draft, coalition)) return false
  const covered = getClosestThreateningSam(
    targetPosition,
    draft.coalitions[context.enemyCoalition].samGroups,
    context.theatre,
    draft,
    context.enemyCoalition
  )
  if (!covered) return false
  const canSuppress = hasAircraft(draft, coalition, 'SEAD') || hasAircraft(draft, coalition, 'DEAD')
  if (!canSuppress) return false
  return !flights.some((flight) => flight.task === 'SEAD' || flight.task === 'DEAD')
}

function attachStrikePackageEscorts(params: {
  draft: Campaign
  coalition: Coalition
  context: SpawnContext
  homeBase: AirdromeSelection
  targetPosition: Position
  tot: Date
  flights: FlightPlanDescriptor[]
}) {
  const threateningSam = getClosestThreateningSam(
    params.targetPosition,
    params.draft.coalitions[params.context.enemyCoalition].samGroups,
    params.context.theatre,
    params.draft,
    params.context.enemyCoalition
  )

  const canAddSead =
    !isPlanSuppressed(params.draft, params.coalition, { kind: 'dead', targetType: 'SAM' }) &&
    threateningSam != null &&
    hasAircraft(params.draft, params.coalition, 'SEAD') &&
    activeTaskCount(params.draft, params.coalition, 'SEAD') <
      scaledMaxActive(params.draft, config.packages.SEAD.maxActive[params.coalition])
  if (threateningSam && canAddSead) {
    const seadAircraftType = pickAircraft(
      params.draft,
      params.coalition,
      'SEAD',
      params.homeBase.name
    )
    if (seadAircraftType) {
      params.flights.push({
        role: 'sead',
        task: 'SEAD',
        aircraftType: seadAircraftType,
        homeBase: params.homeBase,
        target: {
          id: threateningSam.samGroup.id,
          type: threateningSam.samGroup.type,
          objectiveId: threateningSam.samGroup.objectiveId
        },
        targetPosition: threateningSam.position,
        tot: new Date(params.tot.getTime() - config.packages.SEAD.leadTime)
      })
    }
  }

  const canAddDead =
    !isPlanSuppressed(params.draft, params.coalition, { kind: 'dead', targetType: 'SAM' }) &&
    threateningSam != null &&
    hasAircraft(params.draft, params.coalition, 'DEAD') &&
    activeTaskCount(params.draft, params.coalition, 'DEAD') <
      scaledMaxActive(params.draft, config.packages.DEAD.maxActive[params.coalition])
  if (threateningSam && canAddDead) {
    const deadAircraftType = pickAircraft(
      params.draft,
      params.coalition,
      'DEAD',
      params.homeBase.name
    )
    if (deadAircraftType) {
      params.flights.push({
        role: 'dead',
        task: 'DEAD',
        aircraftType: deadAircraftType,
        homeBase: params.homeBase,
        target: {
          id: threateningSam.samGroup.id,
          type: threateningSam.samGroup.type,
          objectiveId: threateningSam.samGroup.objectiveId
        },
        targetPosition: threateningSam.position,
        tot: new Date(params.tot.getTime() - config.packages.DEAD.leadTime)
      })
    }
  }

  const canAddEscortCap =
    !isPlanSuppressed(params.draft, params.coalition, { kind: 'cap', targetType: 'airspace' }) &&
    hasAircraft(params.draft, params.coalition, 'CAP') &&
    activeTaskCount(params.draft, params.coalition, 'CAP') <
      scaledMaxActive(params.draft, config.packages.CAP.maxActive[params.coalition])
  if (canAddEscortCap) {
    const capAircraftType = pickAircraft(
      params.draft,
      params.coalition,
      'CAP',
      params.homeBase.name
    )
    if (capAircraftType) {
      const patrolCenter = escortPatrolCenter(params.homeBase.position, params.targetPosition)
      params.flights.push({
        role: 'cap',
        task: 'CAP',
        aircraftType: capAircraftType,
        homeBase: params.homeBase,
        targetPosition: patrolCenter,
        patrolCenter,
        tot: new Date(params.tot.getTime() - config.packages.CAP.escortLeadTime)
      })
    }
  }
}

export function makeStrikePlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  task: 'Pinpoint Strike' | 'Strategic Strike',
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  const kind: AtoPackageKind = task === 'Strategic Strike' ? 'strategicStrike' : 'strike'
  if (task === 'Strategic Strike' && !strategicTargetsOpen(draft)) {
    if (draft.strategicStrikeAt != null) {
      pushRejection(rejected, kind, 'strategic shift')
      return null
    }
    if (coalition !== 'opponent') return null
  }
  if (
    activeTaskCount(draft, coalition, task) >=
    scaledMaxActive(draft, config.packages[task].maxActive[coalition])
  ) {
    pushRejection(rejected, kind, 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, task)) {
    pushRejection(rejected, kind, 'no aircraft')
    return null
  }

  const cooldownUntil = draft.coalitions[coalition].strategicStrikeCooldownUntil
  if (task === 'Strategic Strike' && cooldownUntil && draft.time < cooldownUntil) {
    pushRejection(rejected, kind, 'cooldown active', undefined, cooldownUntil.toISOString())
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, task)
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, kind, 'supply blocked')
    return null
  }

  const profile = coalitionOperationProfile(draft, coalition)
  const liveStructures = strikeStructuresForDoctrine(
    draft,
    draft.coalitions[context.enemyCoalition].structures.filter(
      (structure) =>
        !isTargetAlreadyAssigned(draft, coalition, structure.id) &&
        structure.buildings.some((building) => building.alive)
    )
  )
  const targets = liveStructures
    .map((structure) => {
      const position = getObjectivePosition(context.theatre, structure.objectiveId)
      return position
        ? {
            target: {
              id: structure.id,
              type: structure.type,
              objectiveId: structure.objectiveId,
              position: structure.position,
              buildings: structure.buildings
            },
            position
          }
        : null
    })
    .filter((target): target is NonNullable<typeof target> => target != null)

  if (targets.length === 0) {
    pushRejection(rejected, kind, 'no target')
    return null
  }

  const assignment = selectHomeBaseAndTarget({
    homeBases,
    targets,
    maxDistance: config.packages[task].maxDistance,
    preference: task === 'Strategic Strike' ? 'farthest' : 'random',
    targetPriority: (target) => {
      const plan = { kind, targetType: target.type }
      if (isPlanSuppressed(draft, coalition, plan)) return -Infinity
      return (
        priorityScore(draft, coalition, plan) +
        (profile.archetype === 'attrition' && isLogisticsStructure(target.type) ? 4 : 0)
      )
    }
  })
  if (!assignment) {
    pushRejection(rejected, kind, 'out of range')
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
    pushRejection(rejected, kind, 'supply blocked', assignment.homeBase.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, task, assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, kind, 'no aircraft')
    return null
  }

  const tot = addMinutes(draft.time, task === 'Strategic Strike' ? 50 : 40)
  const flights: FlightPlanDescriptor[] = [
    {
      role: 'primary',
      task,
      aircraftType,
      homeBase: assignment.homeBase,
      target: assignment.target,
      targetPosition: assignment.targetPosition,
      tot
    }
  ]

  attachStrikePackageEscorts({
    draft,
    coalition,
    context,
    homeBase: assignment.homeBase,
    targetPosition: assignment.targetPosition,
    tot,
    flights
  })

  if (strikeWaitsForSuppression(draft, coalition, context, assignment.targetPosition, flights)) {
    pushRejection(rejected, kind, 'threat too high', assignment.target.id)
    return null
  }

  const hasSead = flights.some((flight) => flight.task === 'SEAD')
  const hasDead = flights.some((flight) => flight.task === 'DEAD')
  const hasEscortCap = flights.some((flight) => flight.task === 'CAP')
  const suppressionLabel =
    hasSead && hasDead ? 'SEAD/DEAD' : hasSead ? 'SEAD' : hasDead ? 'DEAD' : null
  return {
    id: createPlanId(kind, assignment.target.id),
    kind,
    type:
      hasSead && task === 'Strategic Strike'
        ? 'SEAD Strategic Strike Package'
        : hasSead
          ? 'SEAD Strike Package'
          : 'Strike Package',
    coalition,
    priority:
      (task === 'Strategic Strike' ? 55 : 65) +
      (flights.length - 1) * 6 +
      doctrineStrikePriorityBoost(draft, assignment.target.type),
    reason: suppressionLabel
      ? `Strike package with ${suppressionLabel} timed to ToT`
      : hasEscortCap
        ? 'Strike package with escort CAP timed to ToT'
        : 'Reachable strike target',
    targetId: assignment.target.id,
    targetObjectiveId: assignment.target.objectiveId,
    targetType: assignment.target.type,
    tot,
    flights
  }
}

export function makeDeadPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (
    activeTaskCount(draft, coalition, 'DEAD') >=
    scaledMaxActive(draft, config.packages.DEAD.maxActive[coalition])
  ) {
    pushRejection(rejected, 'dead', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'DEAD')) {
    pushRejection(rejected, 'dead', 'no aircraft')
    return null
  }

  const existingTargets = collectExistingPackageTargetIds(draft, coalition)
  const targets = getIadsEmitterTargets(draft, context.enemyCoalition, context.theatre, 'DEAD')
    .filter((emitter) => !existingTargets.has(emitter.target.id))
    .sort((a, b) => Number(b.operational) - Number(a.operational))

  if (targets.length === 0) {
    pushRejection(rejected, 'dead', 'no target')
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'DEAD')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'dead', 'supply blocked')
    return null
  }

  const assignment = selectHomeBaseAndTarget({
    homeBases,
    targets,
    maxDistance: config.packages.DEAD.maxDistance,
    preference: 'nearest'
  })
  if (!assignment) {
    pushRejection(rejected, 'dead', 'out of range')
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
    pushRejection(rejected, 'dead', 'supply blocked', assignment.homeBase.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'DEAD', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'dead', 'no aircraft')
    return null
  }

  return {
    id: createPlanId('dead', assignment.target.id),
    kind: 'dead',
    type: 'DEAD Package',
    coalition,
    priority: targets[0]?.operational ? 82 : 72,
    reason: 'Nearest untargeted radar emitter',
    targetId: assignment.target.id,
    targetObjectiveId: assignment.target.objectiveId,
    targetType: assignment.target.type,
    tot: addMinutes(draft.time, 40),
    flights: [
      {
        role: 'dead',
        task: 'DEAD',
        aircraftType,
        homeBase: assignment.homeBase,
        target: assignment.target,
        targetPosition: assignment.targetPosition
      }
    ]
  }
}

export function makeOcaPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (
    activeTaskCount(draft, coalition, 'Runway Attack') >=
    scaledMaxActive(draft, config.packages['Runway Attack'].maxActive[coalition])
  ) {
    pushRejection(rejected, 'oca', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'Runway Attack')) {
    pushRejection(rejected, 'oca', 'no aircraft')
    return null
  }

  const allHomeBases = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'Runway Attack')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'oca', 'supply blocked')
    return null
  }

  const existingTargets = collectExistingPackageTargetIds(draft, coalition)
  // Carriers are home bases too, but they have no runway to crater.
  const enemyAirdromeNames = new Set(draft.coalitions[context.enemyCoalition].airdromeNames)
  const enemyAirdromes = getCoalitionAirdromes(draft, context.theatre, context.enemyCoalition)
    .filter(
      (airdrome) =>
        enemyAirdromeNames.has(airdrome.name) &&
        !existingTargets.has(airdrome.name) &&
        !isTargetAlreadyAssigned(draft, coalition, airdrome.name) &&
        !isAirdromeRecovering(draft, context.enemyCoalition, airdrome.name)
    )
    .map((airdrome) => ({
      target: {
        id: airdrome.name,
        type: 'Airbase',
        objectiveId: airdrome.name
      },
      position: airdrome.position
    }))

  if (enemyAirdromes.length === 0) {
    pushRejection(rejected, 'oca', 'no target')
    return null
  }

  const assignment = selectHomeBaseAndTarget({
    homeBases,
    targets: enemyAirdromes,
    maxDistance: config.packages['Runway Attack'].maxDistance,
    preference: 'nearest'
  })
  if (!assignment) {
    pushRejection(rejected, 'oca', 'out of range')
    return null
  }
  if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
    pushRejection(rejected, 'oca', 'supply blocked', assignment.homeBase.name)
    return null
  }

  const aircraftType = pickAircraft(draft, coalition, 'Runway Attack', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'oca', 'no aircraft')
    return null
  }

  const tot = addMinutes(draft.time, 40)
  const flights: FlightPlanDescriptor[] = [
    {
      role: 'primary',
      task: 'Runway Attack',
      aircraftType,
      homeBase: assignment.homeBase,
      target: assignment.target,
      targetPosition: assignment.targetPosition,
      tot
    }
  ]

  attachStrikePackageEscorts({
    draft,
    coalition,
    context,
    homeBase: assignment.homeBase,
    targetPosition: assignment.targetPosition,
    tot,
    flights
  })

  if (strikeWaitsForSuppression(draft, coalition, context, assignment.targetPosition, flights)) {
    pushRejection(rejected, 'oca', 'threat too high', assignment.target.id)
    return null
  }

  const hasSead = flights.some((flight) => flight.task === 'SEAD')
  const profile = coalitionOperationProfile(draft, coalition)
  const priority =
    profile.archetype === 'breakthrough' || profile.archetype === 'air-superiority'
      ? 80
      : profile.archetype === 'defense-crisis'
        ? 58
        : 70

  return {
    id: createPlanId('oca', assignment.target.id),
    kind: 'oca',
    type: hasSead ? 'SEAD OCA Package' : 'OCA Package',
    coalition,
    priority: priority + (flights.length - 1) * 6,
    reason: hasSead
      ? 'OCA against an enemy airfield with SEAD timed to ToT'
      : 'OCA against an enemy airfield',
    targetId: assignment.target.id,
    targetObjectiveId: assignment.target.objectiveId,
    targetType: assignment.target.type,
    tot,
    flights
  }
}

function namedTheatrePosition(context: SpawnContext, name: string): Position | undefined {
  return (
    getObjectivePosition(context.theatre, name) ??
    (context.theatre.airdromeDetails[name]
      ? { x: context.theatre.airdromeDetails[name].x, y: context.theatre.airdromeDetails[name].y }
      : undefined)
  )
}

export function makeRoadCutPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (!groundOffensiveOpen(draft)) return null
  if (!hasAircraft(draft, coalition, 'Pinpoint Strike')) {
    return null
  }
  const closed = activeRoadCutKeys(draft)
  const enemy = draft.coalitions[context.enemyCoalition]
  const seen = new Set<string>()
  let hop: { from: string; to: string; position: Position } | null = null
  for (const group of enemy.groundGroups) {
    if (group.state !== 'moving' && group.state !== 'combat') continue
    if (!isEnemyKnown(draft, coalition, group.id)) continue
    const from = group.objectiveId
    const to = group.targetObjectiveId ?? group.targetAirdromeName
    if (!from || !to || from === to) continue
    const id = roadTargetId(from, to)
    if (seen.has(id) || closed.has(id.slice('road|'.length))) continue
    if (isTargetAlreadyAssigned(draft, coalition, id)) continue
    const fromPosition = namedTheatrePosition(context, from)
    const toPosition = namedTheatrePosition(context, to)
    if (!fromPosition || !toPosition) continue
    seen.add(id)
    hop = {
      from,
      to,
      position: {
        x: (fromPosition.x + toPosition.x) / 2,
        y: (fromPosition.y + toPosition.y) / 2
      }
    }
    break
  }
  if (!hop) return null

  const homeBases = getSupportedHomeBases(
    draft,
    coalition,
    getCoalitionAirdromes(draft, context.theatre, coalition),
    'Pinpoint Strike'
  )
  const homeBase = [...homeBases].sort(
    (left, right) =>
      calculateDistance(left.position, hop.position) -
      calculateDistance(right.position, hop.position)
  )[0]
  if (!homeBase) {
    pushRejection(rejected, 'strike', 'supply blocked')
    return null
  }
  const aircraftType = pickAircraft(draft, coalition, 'Pinpoint Strike', homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'strike', 'no aircraft')
    return null
  }

  const targetId = roadTargetId(hop.from, hop.to)
  const tot = addMinutes(draft.time, 25)
  const flights: FlightPlanDescriptor[] = [
    {
      role: 'primary',
      task: 'Pinpoint Strike',
      aircraftType,
      homeBase,
      targetPosition: hop.position,
      tot,
      target: {
        id: targetId,
        type: 'Road',
        objectiveId: hop.to
      }
    }
  ]
  if (strikeWaitsForSuppression(draft, coalition, context, hop.position, flights)) {
    pushRejection(rejected, 'strike', 'threat too high', targetId)
    return null
  }

  return {
    id: createPlanId('strike', targetId),
    kind: 'strike',
    type: 'Strike Package',
    coalition,
    variantId: 'road-cut',
    variantLabel: 'Road Cut',
    priority: 78,
    reason: `Cut the road from ${hop.from} to ${hop.to}`,
    targetId,
    targetObjectiveId: hop.to,
    targetType: 'Road',
    tot,
    flights
  }
}
