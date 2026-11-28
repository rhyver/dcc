import { config } from '@dcc/contracts'

import { isEnemyKnown } from '../../intel'
import { getCoalitionAirdromes, selectHomeBaseAndTarget, type SpawnContext } from './common'
import {
  activeTaskCount,
  getSupportedHomeBases,
  hasAircraft,
  pickAircraft,
  scaledMaxActive
} from './ato/availability'
import { addMinutes, createPlanId, pushRejection } from './ato/plan-helpers'
import type { AtoPackagePlan, Campaign, Coalition, RejectedAtoPackage } from './ato/types'

/** Anti-shipping shares the priority, aircraft and logistics budgets of other missions. */
export function makeAntiShipPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  if (!hasAircraft(draft, coalition, 'Antiship Strike')) return null
  if (
    activeTaskCount(draft, coalition, 'Antiship Strike') >=
    scaledMaxActive(draft, config.packages['Antiship Strike'].maxActive[coalition])
  )
    return null

  const active = draft.coalitions[coalition].flightGroups.filter(
    (group) => group.task === 'Antiship Strike'
  )
  const targetedIds = new Set(active.map((group) => group.target?.id).filter(Boolean))
  const targets = (draft.coalitions[context.enemyCoalition].navalGroups ?? [])
    .filter(
      (group) =>
        group.role !== 'carrier' &&
        group.state !== 'sunk' &&
        group.damage < 1 &&
        !targetedIds.has(group.id) &&
        isEnemyKnown(draft, coalition, group.id)
    )
    .map((group) => ({ target: group, position: group.position }))
  if (targets.length === 0) return null
  const assignment = selectHomeBaseAndTarget({
    homeBases: getSupportedHomeBases(
      draft,
      coalition,
      getCoalitionAirdromes(draft, context.theatre, coalition),
      'Antiship Strike'
    ),
    targets,
    maxDistance: config.packages['Antiship Strike'].maxDistance,
    preference: 'nearest'
  })
  if (!assignment) return null
  const aircraftType = pickAircraft(draft, coalition, 'Antiship Strike', assignment.homeBase.name)
  if (!aircraftType) {
    pushRejection(rejected, 'antiship', 'no aircraft', assignment.target.id)
    return null
  }
  const tot = addMinutes(draft.time, 30)
  return {
    id: createPlanId('antiship', assignment.target.id),
    kind: 'antiship',
    type: 'Antiship Package',
    coalition,
    priority: 65,
    reason: 'Nearest known enemy naval group',
    targetId: assignment.target.id,
    targetObjectiveId: assignment.target.name,
    targetType: assignment.target.role,
    tot,
    flights: [
      {
        role: 'antiship',
        task: 'Antiship Strike',
        aircraftType,
        homeBase: assignment.homeBase,
        targetPosition: assignment.targetPosition,
        target: {
          id: assignment.target.id,
          type: assignment.target.role,
          objectiveId: assignment.target.name,
          kind: 'naval-group'
        },
        tot: addMinutes(draft.time, 10)
      }
    ]
  }
}
