import { describe, expect, test } from 'vitest'
import { scenarios, theatres } from '@dcc/data'

import {
  assignGoalObjectivesToDefenders,
  assignObjectivesToCoalitions
} from './assign-objectives-to-coalitions'

describe('goal objectives at campaign start', () => {
  test('moves a goal objective the attacker drew back to the defender', () => {
    const assignments = { player: ['Haifa', 'Hama Center'], opponent: ['Aadloun'] }

    assignGoalObjectivesToDefenders(assignments, [
      { coalition: 'player', objectiveIds: ['Hama Center'] }
    ])

    expect(assignments).toEqual({ player: ['Haifa'], opponent: ['Aadloun', 'Hama Center'] })
  })

  test('Operation Northern Shield never starts with the player holding Hama Center', () => {
    const scenario = scenarios.find((entry) => entry.id === 'operation-northern-shield')!
    const theatre = theatres.find((entry) => entry.name === scenario.theatreName)!
    const objectives = theatre.objectives.filter((objective) => objective.name !== 'Alpha')

    for (let run = 0; run < 50; run++) {
      const assignments = assignObjectivesToCoalitions({
        objectives,
        start: scenario.start,
        onMissingObjective: () => {
          throw new Error('missing objective')
        }
      })
      assignGoalObjectivesToDefenders(assignments, [scenario.goal])

      expect(assignments.player).not.toContain('Hama Center')
      expect(assignments.opponent).toContain('Hama Center')
    }
  })

  test('enemy airbases anchor the country around them', () => {
    const scenario = scenarios.find((entry) => entry.id === 'operation-northern-shield')!
    const theatre = theatres.find((entry) => entry.name === scenario.theatreName)!
    const objectives = theatre.objectives.filter((objective) => objective.name !== 'Alpha')
    const position = (name: string) => objectives.find((objective) => objective.name === name)!
    const hama = position('Hama Center').position
    const airdromePositions = {
      player: scenario.start.player.airdromeNames.map((name) => theatre.airdromeDetails[name]!),
      opponent: scenario.start.opponent.airdromeNames.map((name) => theatre.airdromeDetails[name]!)
    }

    for (let run = 0; run < 30; run++) {
      const assignments = assignObjectivesToCoalitions({
        objectives,
        start: scenario.start,
        airdromePositions,
        onMissingObjective: () => {
          throw new Error('missing objective')
        }
      })
      // Without the airbase anchors the player drew towns as close as 6 km to Hama Center.
      const nearHama = assignments.player.filter((name) => {
        const { x, y } = position(name).position
        return Math.hypot(x - hama.x, y - hama.y) < 100_000
      })
      expect(nearHama).toEqual([])
    }
  })
})
