import { config } from '@dcc/contracts'
import {
  evaluateCombatViability,
  findFlotStations,
  flotTouchesObjective,
  getGroundGroupUnitCount,
  theatreHasLandGraph
} from '@dcc/campaign'

import { getObjectivePosition } from '@/logic/utils/get-objective-position'
import { calculateDistance } from '@/logic/utils/calculate-distance'
import { getCoalitionCasHomeBases, selectHomeBaseAndTarget, type SpawnContext } from '../common'
import { groundOffensiveOpen } from '../../../campaign-doctrine'
import { isEnemyKnown } from '../../../intel'
import type {
  Campaign,
  Coalition,
  Position,
  CasVariantId,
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
  collectExistingPackageTargetIds,
  createPlanId,
  addMinutes,
  pushRejection
} from './plan-helpers'

function getGroundUnitCount(group: Campaign['coalitions']['player']['groundGroups'][number]) {
  return getGroundGroupUnitCount(group)
}

function findNearbyDefenderGroupIds(
  draft: Campaign,
  defenderCoalition: Coalition,
  targetPosition: Position,
  radiusMeters = 7000
) {
  return draft.coalitions[defenderCoalition].groundGroups
    .filter(
      (group) =>
        getGroundUnitCount(group) > 0 &&
        calculateDistance(group.position, targetPosition) <= radiusMeters
    )
    .map((group) => group.id)
}

function createBattleLockPlan(params: {
  draft: Campaign
  coalition: Coalition
  attackerCoalition: Coalition
  defenderCoalition: Coalition
  attackerGroupId: string
  defenderGroupIds: string[]
  targetObjectiveId?: string
  targetAirdromeName?: string
}): AtoPackagePlan['battleLock'] {
  return {
    coalition: params.coalition,
    attackerCoalition: params.attackerCoalition,
    defenderCoalition: params.defenderCoalition,
    attackerGroupIds: [params.attackerGroupId],
    defenderGroupIds: params.defenderGroupIds,
    targetObjectiveId: params.targetObjectiveId,
    targetAirdromeName: params.targetAirdromeName,
    expiresAt: addMinutes(params.draft.time, 120)
  }
}

export function makeCasPlans(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan[] {
  if (!groundOffensiveOpen(draft)) {
    return []
  }
  if (
    activeTaskCount(draft, coalition, 'CAS') >=
    scaledMaxActive(draft, config.packages.CAS.maxActive[coalition])
  ) {
    pushRejection(rejected, 'cas', 'budget exhausted')
    return []
  }
  if (!hasAircraft(draft, coalition, 'CAS')) {
    pushRejection(rejected, 'cas', 'no aircraft')
    return []
  }

  const existingTargets = collectExistingPackageTargetIds(draft, coalition)
  const aircraftType = pickAircraft(draft, coalition, 'CAS')
  if (!aircraftType) {
    pushRejection(rejected, 'cas', 'no aircraft')
    return []
  }
  const allHomeBases = getCoalitionCasHomeBases(draft, context.theatre, coalition, aircraftType)
  const homeBases = getSupportedHomeBases(draft, coalition, allHomeBases, 'CAS')
  if (allHomeBases.length > 0 && homeBases.length === 0) {
    pushRejection(rejected, 'cas', 'supply blocked')
    return []
  }

  const friendlyObjectiveIds = new Set(draft.coalitions[coalition].objectiveIds)
  const friendlyAirdromeNames = new Set(draft.coalitions[coalition].airdromeNames)
  const eligibleGroundGroups = draft.coalitions[context.enemyCoalition].groundGroups.filter(
    (group) => evaluateCombatViability(group).casEligible && !existingTargets.has(group.id)
  )
  // CAS and BAI go after units someone has seen; armed recon goes looking for the rest.
  const enemyGroundGroups = eligibleGroundGroups.filter((group) =>
    isEnemyKnown(draft, coalition, group.id)
  )
  const plans: AtoPackagePlan[] = []

  const createCasPlan = (params: {
    variantId: CasVariantId
    variantLabel: string
    reason: string
    priority: number
    group: (typeof enemyGroundGroups)[number]
    targetObjectiveId: string
    targetPosition: Position
    threatenedPosition?: Position
  }): AtoPackagePlan | null => {
    const assignment = selectHomeBaseAndTarget({
      homeBases,
      targets: [
        {
          target: {
            id: params.group.id,
            type: 'Ground Group',
            objectiveId: params.targetObjectiveId
          },
          position: params.targetPosition
        }
      ],
      maxDistance: config.packages.CAS.maxDistance
    })

    if (!assignment) {
      pushRejection(rejected, 'cas', 'out of range', params.group.id)
      return null
    }
    if (isAirbaseSupplyBlocked(draft, coalition, assignment.homeBase.name)) {
      pushRejection(rejected, 'cas', 'supply blocked', assignment.homeBase.name)
      return null
    }

    const defenderGroupIds =
      params.threatenedPosition != null
        ? findNearbyDefenderGroupIds(draft, coalition, params.threatenedPosition)
        : []
    const battleLock =
      params.variantId === 'defensive-cas' ||
      params.variantId === 'troops-in-contact' ||
      params.variantId === 'on-call-cas'
        ? createBattleLockPlan({
            draft,
            coalition,
            attackerCoalition: context.enemyCoalition,
            defenderCoalition: coalition,
            attackerGroupId: params.group.id,
            defenderGroupIds,
            targetObjectiveId: friendlyObjectiveIds.has(params.targetObjectiveId)
              ? params.targetObjectiveId
              : undefined,
            targetAirdromeName: friendlyAirdromeNames.has(params.targetObjectiveId)
              ? params.targetObjectiveId
              : undefined
          })
        : undefined

    return {
      id: createPlanId('cas', `${params.variantId}-${params.group.id}`),
      kind: 'cas',
      type: 'CAS Package',
      coalition,
      priority: params.priority,
      reason: params.reason,
      targetId: params.group.id,
      targetObjectiveId: params.targetObjectiveId,
      targetType: 'Ground Group',
      variantId: params.variantId,
      variantLabel: params.variantLabel,
      battleLock,
      tot: addMinutes(
        draft.time,
        params.variantId === 'on-call-cas' ? 10 : params.variantId === 'armed-recon' ? 38 : 25
      ),
      flights: [
        {
          role: 'cas',
          task: 'CAS',
          aircraftType,
          homeBase: assignment.homeBase,
          target: assignment.target,
          targetPosition: assignment.targetPosition
        }
      ]
    }
  }

  for (const group of enemyGroundGroups) {
    if (!group.targetObjectiveId || !friendlyObjectiveIds.has(group.targetObjectiveId)) continue
    const threatenedPosition = getObjectivePosition(context.theatre, group.targetObjectiveId)
    if (!threatenedPosition) continue
    const distanceToThreatenedObjective = calculateDistance(group.position, threatenedPosition)
    if (distanceToThreatenedObjective > 18_000) continue

    const assault = group.captureStartedAt != null
    const plan = createCasPlan({
      variantId: assault
        ? 'on-call-cas'
        : group.state === 'combat'
          ? 'troops-in-contact'
          : 'defensive-cas',
      variantLabel: assault
        ? 'On-call CAS'
        : group.state === 'combat'
          ? 'Troops In Contact'
          : 'Defensive CAS',
      reason: assault
        ? `On-call CAS for the assault on ${group.targetObjectiveId}`
        : group.state === 'combat'
          ? `Friendly troops in contact at ${group.targetObjectiveId}`
          : `Enemy ground attack threatening ${group.targetObjectiveId}`,
      priority: assault ? 90 : group.state === 'combat' ? 76 : 72,
      group,
      targetObjectiveId: group.targetObjectiveId,
      targetPosition: group.position,
      threatenedPosition
    })
    if (plan) plans.push(plan)
  }

  for (const group of enemyGroundGroups) {
    if (!group.targetAirdromeName || !friendlyAirdromeNames.has(group.targetAirdromeName)) continue
    const airdrome = context.theatre.airdromeDetails[group.targetAirdromeName]
    if (!airdrome) continue
    const threatenedPosition = { x: airdrome.x, y: airdrome.y }
    if (calculateDistance(group.position, threatenedPosition) > 22_000) continue

    const assault = group.captureStartedAt != null
    const plan = createCasPlan({
      variantId: assault
        ? 'on-call-cas'
        : group.state === 'combat'
          ? 'troops-in-contact'
          : 'defensive-cas',
      variantLabel: assault
        ? 'On-call CAS'
        : group.state === 'combat'
          ? 'Troops In Contact'
          : 'Defensive CAS',
      reason: assault
        ? `On-call CAS for the assault on ${group.targetAirdromeName}`
        : group.state === 'combat'
          ? `Friendly troops in contact at ${group.targetAirdromeName}`
          : `Enemy ground attack threatening ${group.targetAirdromeName}`,
      priority: assault ? 90 : group.state === 'combat' ? 76 : 72,
      group,
      targetObjectiveId: group.targetAirdromeName,
      targetPosition: group.position,
      threatenedPosition
    })
    if (plan) plans.push(plan)
  }

  const flotStations = theatreHasLandGraph(context.theatre)
    ? findFlotStations({
        theatre: context.theatre,
        friendlyObjectiveIds: draft.coalitions[coalition].objectiveIds,
        friendlyAirdromeNames: draft.coalitions[coalition].airdromeNames,
        enemyObjectiveIds: draft.coalitions[context.enemyCoalition].objectiveIds,
        enemyAirdromeNames: draft.coalitions[context.enemyCoalition].airdromeNames
      })
    : []
  const taskedCasTargets = new Set(plans.map((plan) => plan.targetId))

  for (const group of enemyGroundGroups) {
    if (taskedCasTargets.has(group.id)) continue
    const onFlot =
      flotTouchesObjective(flotStations, group.objectiveId) ||
      flotTouchesObjective(flotStations, group.targetObjectiveId) ||
      flotTouchesObjective(flotStations, group.targetAirdromeName)
    if (!onFlot) continue

    const plan = createCasPlan({
      variantId: 'bai',
      variantLabel: 'BAI',
      reason: `BAI against enemy forces on the FLOT near ${group.objectiveId ?? group.targetObjectiveId}`,
      priority: 68,
      group,
      targetObjectiveId: group.objectiveId ?? group.targetObjectiveId ?? group.id,
      targetPosition: group.position
    })
    if (plan) {
      plans.push(plan)
      taskedCasTargets.add(group.id)
    }
  }

  const armedReconTargets = eligibleGroundGroups
    .filter((group) => group.state !== 'combat' && group.objectiveId != null)
    .filter((group) => !taskedCasTargets.has(group.id))
    .filter((group) => {
      if (flotStations.length === 0) return true
      return (
        flotTouchesObjective(flotStations, group.objectiveId) ||
        flotTouchesObjective(flotStations, group.targetObjectiveId)
      )
    })
    .map((group) => ({
      target: {
        group,
        casTarget: {
          id: group.id,
          type: 'Ground Group',
          objectiveId: group.objectiveId!
        }
      },
      position: group.position
    }))

  const armedReconAssignment = selectHomeBaseAndTarget({
    homeBases,
    targets: armedReconTargets,
    maxDistance: config.packages.CAS.maxDistance
  })
  if (armedReconAssignment) {
    const plan = createCasPlan({
      variantId: 'armed-recon',
      variantLabel: 'Armed Recon',
      reason: `Armed recon against enemy movement near ${armedReconAssignment.target.casTarget.objectiveId}`,
      priority: 54,
      group: armedReconAssignment.target.group,
      targetObjectiveId: armedReconAssignment.target.casTarget.objectiveId,
      targetPosition: armedReconAssignment.targetPosition
    })
    if (plan) plans.push(plan)
  }

  if (plans.length === 0) {
    pushRejection(rejected, 'cas', 'no target')
  }

  return plans
}
