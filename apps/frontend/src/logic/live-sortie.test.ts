import { describe, expect, test } from 'vitest'
import { schemas } from '@dcc/contracts'
import type * as z from 'zod'

import { applyLiveSortie } from './live-sortie'
import { applyFastTick, applyLogicTick } from './campaign-tick'
import { applyMissionStateUpdate } from '@/routes/campaign/mission/mission-state-update'

type Campaign = z.infer<typeof schemas.campaign.campaign>
type CoalitionData = Campaign['coalitions']['player']
type FlightGroup = CoalitionData['flightGroups'][number]
type MissionState = z.infer<typeof schemas.missionState>

const campaignTime = new Date('2026-01-01T12:00:00.000Z')

function createCoalition(id: 'player' | 'opponent'): CoalitionData {
  const aircraftTypes = Object.fromEntries(
    schemas.task.options.map((task) => [task, [] as string[]])
  ) as CoalitionData['aircraftTypes']
  aircraftTypes.CAP = ['F-16C_50']

  const groundUnitTypes = Object.fromEntries(
    schemas.groundUnitType.options.map((type) => [type, [] as string[]])
  ) as CoalitionData['groundUnitTypes']

  return {
    id,
    aircraftTypes,
    groundUnitTypes,
    airdromeNames: [],
    objectiveIds: [],
    structures: [],
    samGroups: [],
    groundGroups: [],
    flightGroups: [],
    packages: [],
    supplyNodes: {}
  }
}

function createCampaign(): Campaign {
  return {
    version: 'test',
    id: 'campaign-1',
    name: 'Test Campaign',
    createdAt: campaignTime,
    updatedAt: campaignTime,
    time: campaignTime,
    timeMultiplier: 300,
    logs: [],
    scenarioId: 'red-bullet',
    coalitions: {
      player: createCoalition('player'),
      opponent: createCoalition('opponent')
    }
  }
}

function landedFlight(id: string, callsign: string): FlightGroup {
  const startTime = new Date(campaignTime.getTime() - 30 * 60 * 1000)
  return {
    id,
    aircrafts: [
      {
        id: `${id}-aircraft-1`,
        unitName: `${callsign}-1`,
        aircraftName: 'F-16C_50'
      }
    ],
    task: 'CAP',
    position: { x: 0, y: 0 },
    homeBase: 'Kobuleti',
    callsign,
    flightplan: {
      id: `${id}-flightplan`,
      startTime,
      waypoints: [
        { name: 'TakeOff', position: { x: 0, y: 0 }, altitude: 0, speed: 150, type: 'TakeOff' },
        { name: 'Landing', position: { x: 0, y: 0 }, altitude: 0, speed: 150, type: 'Landing' }
      ]
    }
  }
}

function missionState(overrides: Partial<MissionState> = {}): MissionState {
  return {
    missionId: 'campaign-1',
    time: 12 * 3600 + 45,
    ejectedPilots: [],
    troopExtractions: [],
    casevacPickups: [],
    lostUnits: [],
    landedUnits: [],
    cargoDeliveries: {},
    groupPositions: {
      blue: { aircraft: [], ground: [], ships: [] },
      red: { aircraft: [], ground: [], ships: [] }
    },
    ...overrides
  }
}

describe('sortie integration boundaries', () => {
  test('rejects a previous export from the same campaign', () => {
    const campaign = createCampaign()
    campaign.activeSortieId = 'current-export'
    const stale = missionState({ sortieId: 'previous-export' })
    expect(applyLiveSortie(campaign, stale)).toBe(campaign)
    expect(applyMissionStateUpdate(campaign, stale)).toBe(campaign)
  })

  test('does not roll an older live sample forward into the next day', () => {
    const campaign = createCampaign()
    campaign.activeSortieId = 'current-export'
    campaign.activeSortieStartedAt = campaignTime
    campaign.time = new Date(campaignTime.getTime() + 30_000)
    const stale = missionState({ sortieId: 'current-export', time: 12 * 3600 + 15 })
    const held = applyLiveSortie(campaign, stale)
    expect(held.time).toEqual(campaign.time)
    // DCS is still loading; the campaign waits for it instead of running the sortie twice.
    expect(held.timeMultiplier).toBe(0)
    expect(applyLiveSortie(held, stale)).toBe(held)
  })

  test('the debrief never winds the campaign clock back', () => {
    const campaign = createCampaign()
    campaign.activeSortieId = 'current-export'
    campaign.activeSortieStartedAt = campaignTime
    campaign.time = new Date(campaignTime.getTime() + 180_000)
    const debrief = missionState({ sortieId: 'current-export', time: 12 * 3600 + 60 })
    expect(applyMissionStateUpdate(campaign, debrief).time).toEqual(campaign.time)
  })

  test.each(['blue', 'red'] as const)(
    'settles convoy cargo once for a %s-side campaign',
    (playerSide) => {
      const campaign = createCampaign()
      campaign.playerSide = playerSide
      campaign.activeSortieId = 'current-export'
      campaign.activeSortieStartedAt = campaignTime
      campaign.coalitions.player.supplyNodes = {
        Depot: { current: 100, max: 1000, consumptionRate: 0, productionRate: 0, status: 'low' }
      }
      campaign.coalitions.player.supplyConvoys = [
        {
          id: 'c1',
          kind: 'road',
          routeId: 'Alpha->Depot',
          from: 'Alpha',
          to: 'Depot',
          path: [
            { x: 0, y: 0 },
            { x: 50_000, y: 0 }
          ],
          nextPoint: 1,
          position: { x: 0, y: 0 },
          cargo: { supply: 90, fuel: 45, munitions: 30, repair: 15 },
          vehicles: 3,
          departedAt: campaignTime
        }
      ]
      const name = 'DCC-CNV-player-c1'
      const state = missionState({
        sortieId: 'current-export',
        lostUnits: [{ name: `${name}-1`, groupName: name, type: 'truck', x: 20_000, y: 0 }],
        groupPositions: {
          blue: { aircraft: [], ships: [], ground: [{ name, x: 20_000, y: 0, units: [] }] },
          red: { aircraft: [], ships: [], ground: [] }
        }
      })
      const imported = applyMissionStateUpdate(campaign, state)
      expect(imported.coalitions.player.supplyConvoys?.[0]?.cargo.supply).toBe(60)
      expect(imported.coalitions.player.supplyConvoys?.[0]?.position.x).toBe(20_000)
      expect(applyMissionStateUpdate(imported, state)).toBe(imported)
      expect(applyLiveSortie(imported, state)).toBe(imported)
    }
  )

  test.each(['won', 'lost', 'stalemate'] as const)('does not simulate a %s campaign', (status) => {
    const campaign = createCampaign()
    campaign.status = status
    const before = structuredClone(campaign)
    applyFastTick(campaign, 1000)
    applyLogicTick(campaign, 1000)
    expect(campaign).toEqual(before)
  })
})

describe('applyLiveSortie', () => {
  test('follows DCS time at 1x and keeps the in-mission flight', () => {
    const campaign = createCampaign()
    campaign.coalitions.player.flightGroups = [
      landedFlight('in-dcs', 'Enfield-1'),
      landedFlight('on-map', 'Dodge-1')
    ]
    campaign.coalitions.player.groundGroups = [
      {
        id: 'column-1',
        objectiveId: 'column-1-objective',
        position: { x: 10, y: 10 },
        state: 'idle',
        units: [{ name: 'M-1 Abrams', count: 2 }]
      }
    ]

    const updated = applyLiveSortie(
      campaign,
      missionState({
        groupPositions: {
          blue: {
            aircraft: [
              {
                name: 'Enfield-1',
                x: 400,
                y: 500,
                units: [{ name: 'Enfield-1-1', type: 'F-16C_50', x: 400, y: 500, inAir: true }]
              }
            ],
            ground: [
              {
                name: 'Ground-column-1-1',
                x: 80,
                y: 90,
                units: [{ name: 'GroundUnit-column-1-a', type: 'M-1 Abrams', x: 80, y: 90 }]
              }
            ],
            ships: []
          },
          red: { aircraft: [], ground: [], ships: [] }
        }
      })
    )

    expect(updated.timeMultiplier).toBe(0)
    expect(updated.time).toEqual(new Date('2026-01-01T12:00:45.000Z'))
    expect(updated.coalitions.player.flightGroups.map((group) => group.callsign)).toEqual([
      'Enfield-1'
    ])
    expect(updated.coalitions.player.flightGroups[0]?.position).toEqual({ x: 400, y: 500 })
    expect(updated.coalitions.player.flightGroups[0]?.aircrafts).toHaveLength(1)
    expect(updated.coalitions.player.groundGroups[0]?.position).toEqual({ x: 80, y: 90 })
    expect(updated.coalitions.player.groundGroups[0]?.units).toEqual([
      { name: 'M-1 Abrams', count: 2 }
    ])
  })

  test('remembers a destroyed search radar while the sortie clock is already caught up', () => {
    const campaign = createCampaign()
    campaign.scenarioId = 'fulda-gap'
    campaign.timeMultiplier = 0

    const updated = applyLiveSortie(
      campaign,
      missionState({
        time: 12 * 3600,
        lostUnits: [
          {
            name: 'EWR-28-1',
            groupName: 'EWR-28',
            type: 'RLS_19J6',
            x: -195775,
            y: -468033
          }
        ]
      })
    )

    expect(updated.germanyIadsDeadUnits?.['EWR-28']).toEqual(['EWR-28-1'])
    expect(updated.timeMultiplier).toBe(0)
  })

  test('does not treat a state file from another campaign as a live sortie', () => {
    const campaign = createCampaign()
    const updated = applyLiveSortie(campaign, missionState({ missionId: 'other' }))
    expect(updated).toBe(campaign)
  })
})
