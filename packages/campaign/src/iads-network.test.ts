import { schemas } from '@dcc/contracts'
import {
  GCI_PICTURE_RADAR_TYPES,
  getGermanyIadsSites,
  isGermanyIadsTheatre,
  theatres
} from '@dcc/data'
import { describe, expect, test } from 'vitest'
import * as z from 'zod'

import { ensurePersistentGciEwrs, ensurePersistentIadsEwrs } from './iads-network'

type Campaign = z.infer<typeof schemas.campaign.campaign>
type Theatre = z.infer<typeof schemas.theatre>

function campaign(): Campaign {
  const coalition = (id: 'player' | 'opponent') => ({
    id,
    aircraftTypes: {} as Campaign['coalitions']['player']['aircraftTypes'],
    groundUnitTypes: {} as Campaign['coalitions']['player']['groundUnitTypes'],
    airdromeNames: [],
    objectiveIds: id === 'opponent' ? ['Alpha', 'Bravo', 'Charlie', 'Delta'] : [],
    structures: [],
    samGroups:
      id === 'opponent'
        ? ([
            { id: 'sam-alpha', type: 'Hawk', objectiveId: 'Alpha' }
          ] as Campaign['coalitions']['player']['samGroups'])
        : [],
    groundGroups: [],
    flightGroups: [],
    packages: []
  })

  return {
    version: 'test',
    id: 'campaign',
    name: 'Campaign',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    time: new Date('2026-01-01T00:00:00Z'),
    timeMultiplier: 1,
    campaignParams: { iads: true },
    logs: [],
    scenarioId: 'scenario',
    coalitions: { player: coalition('player'), opponent: coalition('opponent') }
  }
}

const theatre: Theatre = {
  name: 'Test',
  objectives: [
    { name: 'Alpha', type: 'primary', position: { x: 0, y: 0 } },
    { name: 'Bravo', type: 'primary', position: { x: 50_000, y: 0 } },
    { name: 'Charlie', type: 'primary', position: { x: 100_000, y: 0 } },
    { name: 'Delta', type: 'primary', position: { x: 150_000, y: 0 } }
  ],
  targets: {},
  airdromeDetails: {},
  info: {
    center: { x: 0, y: 0 },
    weather: {
      temperature: { amplitude: 0, mean: 20 },
      cloudCover: { baseCloudCover: 0, seasonEffect: 0 },
      wind: { speed: 0, direction: 0 }
    },
    night: { startHour: 20, endHour: 6 }
  }
}

describe('persistent IADS EWR network', () => {
  test('creates stable campaign entities at separated opponent objectives', () => {
    const state = campaign()

    ensurePersistentIadsEwrs(state, theatre)

    expect(state.coalitions.opponent.ewrGroups).toEqual([
      {
        id: 'iads-ewr-alpha-1',
        type: '55G6 EWR',
        objectiveId: 'Alpha',
        position: { x: 0, y: 0 }
      },
      {
        id: 'iads-ewr-bravo-2',
        type: '55G6 EWR',
        objectiveId: 'Bravo',
        position: { x: 50_000, y: 0 }
      },
      {
        id: 'iads-ewr-charlie-3',
        type: '55G6 EWR',
        objectiveId: 'Charlie',
        position: { x: 100_000, y: 0 }
      }
    ])
  })

  test('does not recreate an authoritative destroyed network', () => {
    const state = campaign()
    state.coalitions.opponent.ewrGroups = []

    ensurePersistentIadsEwrs(state, theatre)

    expect(state.coalitions.opponent.ewrGroups).toEqual([])
  })
})

describe('GCI reserve radars', () => {
  test('count Germany authored EW sites, so no reserve dishes are planted beside them', () => {
    const germany = theatres.find((entry) => isGermanyIadsTheatre(entry.name))!
    const radar = getGermanyIadsSites().find(
      (site) =>
        site.kind === 'ewr' &&
        site.coalition === 'opponent' &&
        site.units.some((unit) => GCI_PICTURE_RADAR_TYPES.has(unit.type))
    )!
    const [field] = Object.values(germany.airdromeDetails).sort(
      (a, b) => Math.hypot(a.x - radar.x, a.y - radar.y) - Math.hypot(b.x - radar.x, b.y - radar.y)
    )
    const drafted = campaign()
    drafted.scenarioId = 'fulda-gap'
    drafted.coalitions.opponent.airdromeNames = [field!.name]

    ensurePersistentGciEwrs(drafted, germany)

    expect(drafted.coalitions.opponent.gciRadarSites).toEqual([field!.name])
    expect(drafted.coalitions.opponent.ewrGroups ?? []).toEqual([])
  })
})
