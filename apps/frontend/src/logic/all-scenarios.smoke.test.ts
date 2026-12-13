import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { createCampaignInput, schemas } from '@dcc/contracts'
import { scenarios, theatres } from '@dcc/data'
import type * as z from 'zod'

import { fastTick, logicTick } from '@/logic'
import { getCoalitionAirdromes } from '@/logic/systems/spawn/packages/common'
import { getScenarioCampaignDefaults } from '@/routes/shell/start-campaign-options'
import { activeStore } from '@/stores/active'

/**
 * Smoke test for every playable scenario and side: build the campaign the way the app does, run
 * it for a few game hours with the real tick, and check it is still a playable war.
 */

type Campaign = z.infer<typeof schemas.campaign.campaign>
type Coalition = 'player' | 'opponent'

// Campaigns are built by apps/core. That package sits outside this tsconfig's rootDir and is
// checked under its own compiler options, so it is loaded by path at runtime and typed here
// from the shared createCampaign contract.
const CORE_BUILD_CAMPAIGN = fileURLToPath(
  new URL('../../../core/src/main/api/campaign/build-campaign.ts', import.meta.url)
)
const { buildCampaign } = (await import(/* @vite-ignore */ CORE_BUILD_CAMPAIGN)) as {
  buildCampaign: (
    input: z.infer<typeof createCampaignInput>,
    options: { installedMods: string[] }
  ) => Campaign
}

const COALITIONS: Coalition[] = ['player', 'opponent']
const TIME_MULTIPLIER = 300 // one logic tick = 5 game minutes
const GAME_HOURS = 6
const LOGIC_TICKS = (GAME_HOURS * 60 * 60) / TIME_MULTIPLIER
const START_BUILDS = 30
// The big theatres (Syria, Germany) take 10-20 s for the full run.
const RUN_TIMEOUT_MS = 60_000

const cases = scenarios
  .filter((scenario) => scenario.available)
  .flatMap((scenario) =>
    (scenario.sideSelectable ? (['blue', 'red'] as const) : (['blue'] as const)).map((side) => ({
      scenario,
      side
    }))
  )

function createCampaign(scenarioId: string, side: 'blue' | 'red'): Campaign {
  const scenario = scenarios.find((entry) => entry.id === scenarioId)!
  const defaults = getScenarioCampaignDefaults(scenario)
  // The start screen swaps the faction picks when the player takes the red side.
  const [playerFactionId, opponentFactionId] =
    side === 'red'
      ? [defaults.opponentFactionId, defaults.playerFactionId]
      : [defaults.playerFactionId, defaults.opponentFactionId]
  // No installed mods: the stock DCS install every player has.
  return buildCampaign(
    { scenarioId, era: defaults.era, playerFactionId, opponentFactionId, playerSide: side },
    { installedMods: [] }
  )
}

/** Objectives each side must take to win; the other side has to hold them at the start. */
function goalsOf(campaign: Campaign, side: 'blue' | 'red') {
  const scenario = scenarios.find((entry) => entry.id === campaign.scenarioId)!
  const goals: Array<{ coalition: Coalition; objectiveIds: string[] }> = []
  if (campaign.goal) goals.push(campaign.goal)
  if (scenario.opponentGoal) {
    const objectiveIds =
      side === 'red' ? scenario.goal?.objectiveIds : scenario.opponentGoal.objectiveIds
    if (objectiveIds?.length) goals.push({ coalition: 'opponent', objectiveIds })
  }
  return goals
}

/** Advances the campaign like the timer in routes/campaign/tick.ts, one second per step. */
function runGameHours() {
  const launched: Record<Coalition, Set<string>> = { player: new Set(), opponent: new Set() }
  for (let tick = 0; tick < LOGIC_TICKS; tick++) {
    const { time, timeMultiplier } = activeStore.getSnapshot().context
    activeStore.trigger.updateTime({ time: new Date(time.getTime() + 1000 * timeMultiplier) })
    logicTick(1000)
    fastTick(1000)
    const campaign = activeStore.getSnapshot().context
    for (const coalition of COALITIONS) {
      for (const group of campaign.coalitions[coalition].flightGroups) {
        launched[coalition].add(group.id)
      }
    }
    if ((campaign.status ?? 'active') !== 'active') break
  }
  return launched
}

describe.each(cases)('$scenario.id ($side side)', ({ scenario, side }) => {
  test(
    'starts as an active campaign with every goal still to be won',
    () => {
      // Objective ownership is randomised at creation, so one build can hide a bad draw.
      for (let build = 0; build < START_BUILDS; build++) {
        const campaign = createCampaign(scenario.id, side)

        expect(campaign.status).toBe('active')
        for (const goal of goalsOf(campaign, side)) {
          const held = goal.objectiveIds.filter((id) =>
            campaign.coalitions[goal.coalition].objectiveIds.includes(id)
          )
          expect(held, `${goal.coalition} already holds its goal objectives`).toEqual([])
        }
      }
    },
    RUN_TIMEOUT_MS
  )

  test(
    `both sides fly and the war is still on after ${GAME_HOURS} game hours`,
    () => {
      activeStore.send({ type: 'loadCampaign', campaign: createCampaign(scenario.id, side) })
      activeStore.trigger.updateTimeMultiplier({ timeMultiplier: TIME_MULTIPLIER })

      const launched = runGameHours()
      const campaign = activeStore.getSnapshot().context

      expect(campaign.status, 'campaign ended within the first game hours').toBe('active')
      for (const coalition of COALITIONS) {
        expect(launched[coalition].size, `${coalition} launched no flights`).toBeGreaterThan(0)
      }

      // A base the planner launches from must not be stuck empty with nothing refilling it.
      const theatre = theatres.find((entry) => entry.name === scenario.theatreName)!
      for (const coalition of COALITIONS) {
        for (const base of getCoalitionAirdromes(campaign, theatre, coalition)) {
          const supply = campaign.coalitions[coalition].supplyNodes?.[base.name]
          const stranded =
            supply != null && supply.status === 'depleted' && supply.productionRate <= 0
          expect(stranded, `${coalition} base ${base.name} is stranded without supply`).toBe(false)
        }
      }
    },
    RUN_TIMEOUT_MS
  )
})
