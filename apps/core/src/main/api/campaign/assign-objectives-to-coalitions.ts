import { schemas } from '@dcc/contracts'
import * as z from 'zod'
import { applyVariance, getNearestDistance, ObjectiveSeed } from './utils'

type CoalitionKey = z.infer<typeof schemas.coalition>
type TheatreObjective = z.infer<typeof schemas.objective>
type ScenarioStart = z.infer<typeof schemas.scenario>['start']

type AssignObjectivesParams = {
  objectives: TheatreObjective[]
  start: ScenarioStart
  /**
   * Where each side's starting airbases are. They anchor territory alongside the start towns, so
   * the country behind an enemy airbase stays enemy instead of coin-flipping to whichever side's
   * start towns happen to be marginally closer.
   */
  airdromePositions?: Partial<Record<CoalitionKey, ObjectiveSeed['position'][]>>
  onMissingObjective: (params: { coalition: CoalitionKey; objectiveId: string }) => never
}

const coalitionKeys = schemas.coalition.options as CoalitionKey[]

export function assignObjectivesToCoalitions({
  objectives,
  start,
  airdromePositions,
  onMissingObjective
}: AssignObjectivesParams): Record<CoalitionKey, string[]> {
  const objectiveMap = new Map<string, TheatreObjective>(
    objectives.map((objective) => [objective.name, objective])
  )

  const seeds = {} as Record<CoalitionKey, ObjectiveSeed[]>
  const assignments = {} as Record<CoalitionKey, string[]>

  for (const coalition of coalitionKeys) {
    const coalitionStart = start[coalition]
    const baseObjectiveIds = coalitionStart?.objectiveIds ?? []
    const uniqueObjectiveIds = Array.from(new Set(baseObjectiveIds))

    assignments[coalition] = [...uniqueObjectiveIds]
    seeds[coalition] = uniqueObjectiveIds.map((objectiveId) => {
      const objective = objectiveMap.get(objectiveId)
      if (objective == null) {
        onMissingObjective({ coalition, objectiveId })
      }
      const ensuredObjective = objective ?? objectiveMap.get(objectiveId)!
      return {
        id: objectiveId,
        position: ensuredObjective.position
      }
    })
    for (const [index, position] of (airdromePositions?.[coalition] ?? []).entries()) {
      seeds[coalition].push({ id: `airdrome-${index}`, position })
    }
  }

  const assignedObjectiveIds = new Set<string>(
    coalitionKeys.flatMap((coalition) => assignments[coalition])
  )

  for (const objective of objectives) {
    if (assignedObjectiveIds.has(objective.name)) continue

    let chosenCoalition: CoalitionKey | null = null
    let bestDistance = Number.POSITIVE_INFINITY

    for (const coalition of coalitionKeys) {
      const distance = getNearestDistance(objective.position, seeds[coalition])
      const jitteredDistance =
        distance === Number.POSITIVE_INFINITY ? distance : applyVariance(distance)
      if (jitteredDistance < bestDistance) {
        bestDistance = jitteredDistance
        chosenCoalition = coalition
      }
    }

    if (chosenCoalition == null) {
      chosenCoalition = coalitionKeys[0]
    }

    assignments[chosenCoalition].push(objective.name)
    assignedObjectiveIds.add(objective.name)
  }

  return assignments
}

type ScenarioGoal = { coalition: CoalitionKey; objectiveIds: string[] }

/**
 * A goal objective must start in the hands of the side that has to take it. Nearest-seed
 * assignment cannot promise that when the goal lies deep behind the lines and roughly equidistant
 * from both starts: the distance jitter could hand it to the attacker, and the campaign was won
 * on its first tick.
 */
export function assignGoalObjectivesToDefenders(
  assignments: Record<CoalitionKey, string[]>,
  goals: Array<ScenarioGoal | undefined>
) {
  for (const goal of goals) {
    if (!goal) continue
    const defender: CoalitionKey = goal.coalition === 'player' ? 'opponent' : 'player'
    for (const objectiveId of goal.objectiveIds) {
      const index = assignments[goal.coalition].indexOf(objectiveId)
      if (index === -1) continue
      assignments[goal.coalition].splice(index, 1)
      if (!assignments[defender].includes(objectiveId)) assignments[defender].push(objectiveId)
    }
  }
}
