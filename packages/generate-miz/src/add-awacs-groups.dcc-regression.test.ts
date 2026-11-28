import { schemas } from '@dcc/contracts'
import { scenarios, theatres } from '@dcc/data'
import { describe, expect, test } from 'vitest'
import * as z from 'zod'

import { addAwacsGroups } from './add-awacs-groups'

type Campaign = z.infer<typeof schemas.campaign.campaign>
type Mission = z.infer<typeof schemas.dcs.mission>

function createMission(): Mission {
  return {
    currentKey: 100,
    coalition: {
      blue: { country: [{ plane: { group: [] } }] },
      red: { country: [{ plane: { group: [] } }] }
    }
  } as unknown as Mission
}

describe('addAwacsGroups', () => {
  test.each([undefined, 'Good', 'Random'] as const)(
    'adds AWACS to the carrier-based Falklands coalition with %s enemy skill',
    (enemySkill) => {
      const scenario = scenarios.find((candidate) => candidate.id === 'falklands-1982')
      const theatre = theatres.find((candidate) => candidate.name === scenario?.theatreName)
      if (!scenario || !theatre) throw new Error('Falklands scenario data is missing')

      const campaign = {
        campaignParams: { enemySkill },
        scenarioId: scenario.id,
        coalitions: {
          player: {
            airdromeNames: scenario.start.player.airdromeNames,
            aircraftTypes: { AWACS: ['E-3A'] },
            navalGroups: structuredClone(scenario.navalGroups?.player ?? [])
          },
          opponent: {
            airdromeNames: scenario.start.opponent.airdromeNames,
            aircraftTypes: { AWACS: ['A-50'] },
            navalGroups: structuredClone(scenario.navalGroups?.opponent ?? [])
          }
        }
      } as unknown as Campaign
      const mission = createMission()

      const result = addAwacsGroups(mission, campaign, theatre)

      expect(result.isOk()).toBe(true)
      expect(mission.coalition.blue.country?.[0]?.plane?.group[0]).toMatchObject({
        name: 'AWACS-blue',
        task: 'AWACS',
        units: [{ type: 'E-3A', skill: 'High' }]
      })
      expect(mission.coalition.red.country?.[0]?.plane?.group[0]).toMatchObject({
        name: 'AWACS-red',
        task: 'AWACS',
        units: [{ type: 'A-50', skill: enemySkill ?? 'High' }]
      })
    }
  )
})
