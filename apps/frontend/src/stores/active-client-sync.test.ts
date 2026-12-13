import { describe, expect, test } from 'vitest'
import { createCampaignNavalGroups } from '@dcc/campaign'
import { schemas } from '@dcc/contracts'
import { scenarios, theatres } from '@dcc/data'
import type * as z from 'zod'

import { activeStore } from './active'

type Campaign = z.infer<typeof schemas.campaign.campaign>
type CoalitionData = Campaign['coalitions']['player']
type FlightGroup = CoalitionData['flightGroups'][number]

const campaignTime = new Date('2026-01-01T12:00:00.000Z')

function createAircraftTypes(): CoalitionData['aircraftTypes'] {
  return {
    DEAD: [],
    AWACS: [],
    CAP: [],
    Escort: [],
    'Pinpoint Strike': [],
    'Strategic Strike': [],
    CAS: [],
    CSAR: [],
    CASEVAC: [],
    'Troop Extraction': [],
    'Air Assault': [],
    SEAD: [],
    Intercept: [],
    'Antiship Strike': [],
    'Fighter Sweep': [],
    'Ground Attack': [],
    'Runway Attack': [],
    Transport: [],
    Refueling: [],
    RescueHelo: [],
    AFAC: [],
    Training: [],
    ECM: []
  }
}

function createGroundUnitTypes(): CoalitionData['groundUnitTypes'] {
  return {
    SAM: [],
    Vehicle: [],
    Infantry: [],
    'Shorad Vehicle': [],
    'Shorad Infantry': [],
    EWS: []
  }
}

function createCoalition(id: 'player' | 'opponent'): CoalitionData {
  return {
    id,
    aircraftTypes: createAircraftTypes(),
    groundUnitTypes: createGroundUnitTypes(),
    airdromeNames: ['Home'],
    objectiveIds: [],
    structures: [],
    samGroups: [],
    groundGroups: [],
    flightGroups: [],
    packages: []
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
    timeMultiplier: 1,
    logs: [],
    scenarioId: 'scenario-1',
    coalitions: {
      player: createCoalition('player'),
      opponent: createCoalition('opponent')
    }
  }
}

function createFlightGroup(params: {
  id: string
  callsign: string
  startTime: string
  tot: string
  task?: FlightGroup['task']
  packageId?: string
}): FlightGroup {
  return {
    id: params.id,
    callsign: params.callsign,
    task: params.task ?? 'CAP',
    homeBase: 'Home',
    position: { x: 0, y: 0 },
    aircrafts: [
      {
        id: `${params.id}-1`,
        unitName: `${params.callsign}-1`,
        aircraftName: 'F-16C_50'
      }
    ],
    flightplan: {
      id: `${params.id}-plan`,
      startTime: new Date(params.startTime),
      waypoints: []
    },
    packageId: params.packageId,
    tot: new Date(params.tot)
  }
}

describe('active store client flight timing sync', () => {
  test('prepares GCI radar state before export and preserves it after reload', () => {
    const scenario = scenarios.find((scenario) => scenario.id === 'red-bullet')!
    const theatre = theatres.find((theatre) => theatre.name === scenario.theatreName)!
    const home = Object.keys(theatre.airdromeDetails)[0]!
    const campaign = createCampaign()
    campaign.scenarioId = scenario.id
    campaign.coalitions.player.airdromeNames = [home]
    const flight = createFlightGroup({
      id: 'fulcrum',
      callsign: 'Enfield-1',
      startTime: campaignTime.toISOString(),
      tot: campaignTime.toISOString()
    })
    flight.homeBase = home
    flight.aircrafts[0]!.aircraftName = 'MiG-29 Fulcrum'
    flight.aircrafts[0]!.client = true
    campaign.coalitions.player.flightGroups = [flight]
    activeStore.trigger.loadCampaign({ campaign })
    activeStore.trigger.prepareGciNetwork()
    const prepared = activeStore.getSnapshot().context
    expect(prepared.coalitions.player.ewrGroups).toHaveLength(3)
    expect(prepared.coalitions.player.gciRadarSites).toEqual([home])
    const reloaded = structuredClone(prepared)
    reloaded.coalitions.player.ewrGroups![0]!.destroyed = true
    activeStore.trigger.loadCampaign({ campaign: reloaded })
    activeStore.trigger.prepareGciNetwork()
    expect(activeStore.getSnapshot().context.coalitions.player.ewrGroups).toHaveLength(3)
    expect(activeStore.getSnapshot().context.coalitions.player.ewrGroups?.[0]?.destroyed).toBe(true)

    activeStore.trigger.setGci({ gci: false })
    const disabled = schemas.campaign.campaign.parse(
      structuredClone(activeStore.getSnapshot().context)
    )
    activeStore.trigger.loadCampaign({ campaign: disabled })
    activeStore.trigger.prepareGciNetwork()
    expect(activeStore.getSnapshot().context.campaignParams?.gci).toBe(false)
    expect(activeStore.getSnapshot().context.coalitions.player.ewrGroups?.[0]?.destroyed).toBe(true)
    activeStore.trigger.setGci({ gci: true })
    activeStore.trigger.prepareGciNetwork()
    expect(activeStore.getSnapshot().context.coalitions.player.ewrGroups).toHaveLength(3)
    expect(activeStore.getSnapshot().context.coalitions.player.ewrGroups?.[0]?.destroyed).toBe(true)
  })

  test.each([{ types: ['hms_invincible', 'hms_invincible'] }, { types: ['LHA_Tarawa'] }])(
    'adds the conventional carrier to a Falklands save with $types before the map renders',
    ({ types }) => {
      const campaign = createCampaign()
      const scenario = scenarios.find((candidate) => candidate.id === 'falklands-1982')
      expect(scenario).toBeDefined()

      campaign.scenarioId = 'falklands-1982'
      campaign.coalitions.player.navalGroups = structuredClone(scenario?.navalGroups?.player ?? [])
      const carrier = campaign.coalitions.player.navalGroups.find(
        (group) => group.id === 'uk-carrier-group'
      )
      expect(carrier).toBeDefined()
      carrier!.position = { x: 87_402, y: 206_382 }
      carrier!.unitTypes = types
      carrier!.units = carrier!.unitTypes.map((type, index) => ({
        id: `uk-carrier-group-ship-${index + 1}`,
        type,
        damage: 0,
        ammunition: 1,
        fuel: 1,
        state: 'operational'
      }))

      activeStore.send({ type: 'loadCampaign', campaign })

      const migratedCarrier = activeStore
        .getSnapshot()
        .context.coalitions.player.navalGroups?.find((group) => group.id === 'uk-carrier-group')
      expect(migratedCarrier?.position).toEqual({ x: 87_610, y: 184_267 })
      expect(migratedCarrier?.unitTypes).toEqual(['LHA_Tarawa', 'CVN_71'])
      expect(migratedCarrier?.units).toEqual([
        expect.objectContaining({ id: 'uk-carrier-group-ship-1', type: 'LHA_Tarawa' }),
        expect.objectContaining({ id: 'uk-carrier-group-supercarrier', type: 'CVN_71' })
      ])
    }
  )

  test('adds persistent EWR state when loading a legacy Falklands campaign', () => {
    const campaign = createCampaign()
    campaign.scenarioId = 'falklands-1982'
    campaign.campaignParams = { iads: true }
    campaign.coalitions.opponent.objectiveIds = ['Stanley Airport', 'Fox Bay']
    campaign.coalitions.opponent.samGroups = [
      { id: 'arg-stanley-hawk', type: 'Hawk', objectiveId: 'Stanley Airport' }
    ]

    activeStore.send({ type: 'loadCampaign', campaign })

    expect(activeStore.getSnapshot().context.coalitions.opponent.ewrGroups).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: '55G6 EWR',
          objectiveId: 'Stanley Airport'
        })
      ])
    )
  })

  test('moves a saved San Carlos FARP inland when loading the campaign', () => {
    const campaign = createCampaign()
    campaign.scenarioId = 'falklands-1982'
    campaign.campaignPhase = 'land-campaign'
    campaign.landingOperation = {
      startedAt: campaignTime,
      completesAt: campaignTime,
      completed: true,
      reservedSiteIds: ['recovery-San Carlos-reserve']
    }
    campaign.coalitions.player.structures = [
      {
        id: 'uk-san-carlos-farp',
        type: 'Farp',
        objectiveId: 'San Carlos',
        position: { x: 99_695, y: 6_383 },
        name: 'San Carlos FARP',
        resources: 0,
        buildings: [{ offset: { x: 0, y: 0 }, type: 'FARP', alive: true }]
      }
    ]
    const flightGroup = createFlightGroup({
      id: 'san-carlos-cas',
      callsign: 'Uzi-1',
      startTime: campaignTime.toISOString(),
      tot: campaignTime.toISOString(),
      task: 'CAS'
    })
    flightGroup.homeBase = 'uk-san-carlos-farp'
    flightGroup.position = { x: 99_695, y: 6_383 }
    flightGroup.flightplan.waypoints = [
      {
        name: 'Take Off',
        position: { x: 99_695, y: 6_383 },
        altitude: 0,
        speed: 0,
        type: 'TakeOff'
      },
      {
        name: 'Landing',
        position: { x: 99_695, y: 6_383 },
        altitude: 0,
        speed: 0,
        type: 'Landing'
      }
    ]
    campaign.coalitions.player.flightGroups = [flightGroup]

    activeStore.send({ type: 'loadCampaign', campaign })

    const loaded = activeStore.getSnapshot().context
    expect(loaded.coalitions.player.structures[0]?.position).toEqual({ x: 99_695, y: 7_883 })
    expect(loaded.coalitions.player.flightGroups[0]?.position).toEqual({ x: 99_695, y: 7_883 })
    expect(loaded.coalitions.player.flightGroups[0]?.flightplan.waypoints).toMatchObject([
      { type: 'TakeOff', position: { x: 99_695, y: 7_883 } },
      { type: 'Landing', position: { x: 99_695, y: 7_883 } }
    ])
  })

  test('repairs saved campaigns that have compatible aircraft but no DEAD task list', () => {
    const campaign = createCampaign()
    campaign.coalitions.player.id = 'usa-1977'
    campaign.coalitions.player.aircraftTypes.SEAD = ['F-4E-45MC']
    campaign.coalitions.player.aircraftTypes['Ground Attack'] = ['F-4E-45MC']
    campaign.coalitions.player.aircraftTypes.DEAD = []

    activeStore.send({ type: 'loadCampaign', campaign })

    expect(activeStore.getSnapshot().context.coalitions.player.aircraftTypes.DEAD).toEqual([
      'F-4E-45MC'
    ])
  })

  test('repairs saved campaigns with AI-only Russian DEAD-capable aircraft', () => {
    const campaign = createCampaign()
    campaign.coalitions.player.id = 'russia-1971'
    campaign.coalitions.player.aircraftTypes.SEAD = ['Su-17M4']
    campaign.coalitions.player.aircraftTypes['Ground Attack'] = ['Su-17M4']
    campaign.coalitions.player.aircraftTypes.DEAD = []

    activeStore.send({ type: 'loadCampaign', campaign })

    expect(activeStore.getSnapshot().context.coalitions.player.aircraftTypes.DEAD).toEqual([
      'Su-17M4'
    ])
  })

  test('backfills helicopter tasks when loading a career campaign with AH-64D_BLK_II', () => {
    const campaign = createCampaign()
    campaign.coalitions.player.id = 'usa-1977'
    campaign.career = {
      preferredAircraft: 'AH-64D_BLK_II',
      acquisitionRule: 'arcade',
      money: 40,
      airframes: [
        {
          id: 'airframe-1',
          tailNumber: '01',
          aircraftName: 'AH-64D_BLK_II',
          condition: 'new',
          integrity: 1,
          hiddenDefects: [],
          location: 'Home',
          status: 'ready',
          acquiredAt: campaignTime
        }
      ],
      pilots: [],
      inventory: {},
      presets: [],
      radios: {},
      ledger: [],
      nextTailNumber: 2
    }

    activeStore.send({ type: 'loadCampaign', campaign })

    const playerTypes = activeStore.getSnapshot().context.coalitions.player.aircraftTypes
    expect(playerTypes.CAS).toContain('AH-64D_BLK_II')
    expect(playerTypes['Ground Attack']).toContain('AH-64D_BLK_II')
    expect(playerTypes['Pinpoint Strike']).toContain('AH-64D_BLK_II')
    expect(playerTypes.DEAD).toContain('AH-64D_BLK_II')
    expect(playerTypes.CSAR).toContain('AH-64D_BLK_II')
  })

  test('shifts ToT and package members when syncing client flight starts', () => {
    const campaign = createCampaign()
    campaign.coalitions.player.flightGroups = [
      createFlightGroup({
        id: 'strike',
        callsign: 'Enfield-1',
        task: 'Pinpoint Strike',
        packageId: 'package-1',
        startTime: '2026-01-01T12:30:00.000Z',
        tot: '2026-01-01T13:00:00.000Z'
      }),
      createFlightGroup({
        id: 'sead',
        callsign: 'Enfield-2',
        task: 'SEAD',
        packageId: 'package-1',
        startTime: '2026-01-01T12:28:00.000Z',
        tot: '2026-01-01T12:58:00.000Z'
      })
    ]
    campaign.coalitions.player.packages = [
      {
        id: 'package-1',
        type: 'SEAD Strike Package',
        targetObjectiveId: 'target-1',
        members: [
          { flightGroupId: 'strike', role: 'primary', totOffset: 0 },
          { flightGroupId: 'sead', role: 'sead', totOffset: -2 * 60 * 1000 }
        ],
        tot: new Date('2026-01-01T13:00:00.000Z'),
        status: 'active'
      }
    ]
    campaign.coalitions.opponent.flightGroups = [
      createFlightGroup({
        id: 'cap',
        callsign: 'Ford-1',
        startTime: '2026-01-01T12:10:00.000Z',
        tot: '2026-01-01T12:40:00.000Z'
      })
    ]

    activeStore.send({ type: 'loadCampaign', campaign })
    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'cap', count: 1 })
    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'strike', count: 1 })

    const synced = activeStore.getSnapshot().context
    const strike = synced.coalitions.player.flightGroups.find((group) => group.id === 'strike')!
    const sead = synced.coalitions.player.flightGroups.find((group) => group.id === 'sead')!
    const missionPackage = synced.coalitions.player.packages[0]!

    expect(strike.flightplan.startTime).toEqual(new Date('2026-01-01T12:10:00.000Z'))
    expect(strike.tot).toEqual(new Date('2026-01-01T12:40:00.000Z'))
    expect(sead.flightplan.startTime).toEqual(new Date('2026-01-01T12:08:00.000Z'))
    expect(sead.tot).toEqual(new Date('2026-01-01T12:38:00.000Z'))
    expect(missionPackage.tot).toEqual(new Date('2026-01-01T12:40:00.000Z'))
  })
})

describe('active store aircraft overrides', () => {
  test.each([
    [undefined, 'CVN_71'],
    ['standard', 'Stennis']
  ] as const)(
    'keeps the campaign carrier type %s after load and aircraft changes',
    (carrierType, shipType) => {
      const campaign = createCampaign()
      const scenario = scenarios.find((candidate) => candidate.id === 'falklands-1982')
      expect(scenario).toBeDefined()

      campaign.scenarioId = 'falklands-1982'
      campaign.coalitions.player.navalGroups = createCampaignNavalGroups(
        scenario?.navalGroups?.player,
        carrierType
      )
      const flightGroup = createFlightGroup({
        id: 'carrier-cap',
        callsign: 'Ford-1',
        task: 'CAP',
        startTime: '2026-01-01T12:10:00.000Z',
        tot: '2026-01-01T12:40:00.000Z'
      })
      flightGroup.homeBase = 'uk-carrier-group'
      flightGroup.aircrafts[0]!.aircraftName = 'F-14BU'
      campaign.coalitions.player.flightGroups = [flightGroup]

      activeStore.send({ type: 'loadCampaign', campaign })
      activeStore.send({
        type: 'setFlightGroupAircraftType',
        flightGroupId: 'carrier-cap',
        aircraftType: 'FA-18C_hornet'
      })
      activeStore.send({
        type: 'setFlightGroupAircraftType',
        flightGroupId: 'carrier-cap',
        aircraftType: 'FA-18C_hornet'
      })

      const { player } = activeStore.getSnapshot().context.coalitions
      expect(player.flightGroups[0]?.aircrafts[0]?.aircraftName).toBe('FA-18C_hornet')
      const carrierGroup = player.navalGroups?.find((group) => group.id === 'uk-carrier-group')
      expect(carrierGroup?.unitTypes).toEqual(['LHA_Tarawa', shipType])
      expect(carrierGroup?.units?.map((unit) => unit.type)).toEqual(['LHA_Tarawa', shipType])
    }
  )

  test('keeps CAS at the airport when it is closer than a FARP after changing to a helicopter', () => {
    const campaign = createCampaign()
    const caucasus = theatres.find((theatre) => theatre.name === 'Caucasus')!
    const kobuleti = caucasus.airdromeDetails.Kobuleti!
    const farpPosition = { x: kobuleti.x - 40_000, y: kobuleti.y }
    const targetPosition = { x: kobuleti.x + 10_000, y: kobuleti.y }
    campaign.scenarioId = 'red-bullet'
    campaign.coalitions.player.airdromeNames = ['Kobuleti']
    campaign.coalitions.player.structures = [
      {
        id: 'farp-1',
        type: 'Farp',
        objectiveId: 'Home Objective',
        position: farpPosition,
        name: 'Forward FARP',
        resources: 0,
        buildings: []
      }
    ]
    campaign.coalitions.player.flightGroups = [
      {
        id: 'cas-1',
        callsign: 'Hawg-1',
        task: 'CAS',
        homeBase: 'Kobuleti',
        position: { x: kobuleti.x, y: kobuleti.y },
        aircrafts: [
          {
            id: 'cas-1-1',
            unitName: 'Hawg-1-1',
            aircraftName: 'A-10C_2',
            client: true
          }
        ],
        flightplan: {
          id: 'cas-plan',
          startTime: campaignTime,
          waypoints: [
            {
              name: 'TakeOff',
              position: { x: kobuleti.x, y: kobuleti.y },
              altitude: 0,
              speed: 150,
              type: 'TakeOff'
            },
            {
              name: 'Ascend',
              position: { x: kobuleti.x + 20_000, y: kobuleti.y },
              altitude: 2000,
              speed: 200,
              type: 'Nav'
            },
            {
              name: 'Target',
              position: targetPosition,
              altitude: 0,
              speed: 180,
              type: 'Task'
            },
            {
              name: 'Descent',
              position: { x: kobuleti.x - 20_000, y: kobuleti.y },
              altitude: 2000,
              speed: 200,
              type: 'Nav'
            },
            {
              name: 'Landing',
              position: { x: kobuleti.x, y: kobuleti.y },
              altitude: 0,
              speed: 150,
              type: 'Landing'
            }
          ]
        }
      }
    ]

    activeStore.send({ type: 'loadCampaign', campaign })
    activeStore.send({
      type: 'setFlightGroupAircraftType',
      flightGroupId: 'cas-1',
      aircraftType: 'AH-64D_BLK_II'
    })

    const group = activeStore.getSnapshot().context.coalitions.player.flightGroups[0]!
    expect(group.aircrafts[0]?.aircraftName).toBe('AH-64D_BLK_II')
    expect(group.homeBase).toBe('Kobuleti')
    expect(group.position).toEqual({ x: kobuleti.x, y: kobuleti.y })
    expect(group.flightplan.waypoints.some((waypoint) => waypoint.name === 'Ascend')).toBe(false)
    expect(group.flightplan.waypoints.some((waypoint) => waypoint.name === 'Descent')).toBe(false)
  })

  test('moves airbase-based CAS to a FARP when changed to a helicopter', () => {
    const campaign = createCampaign()
    const caucasus = theatres.find((theatre) => theatre.name === 'Caucasus')!
    const kobuleti = caucasus.airdromeDetails.Kobuleti!
    const farpPosition = { x: kobuleti.x + 20_000, y: kobuleti.y }
    const targetPosition = { x: kobuleti.x + 40_000, y: kobuleti.y }
    campaign.scenarioId = 'red-bullet'
    campaign.coalitions.player.airdromeNames = ['Kobuleti']
    campaign.coalitions.player.structures = [
      {
        id: 'farp-1',
        type: 'Farp',
        objectiveId: 'Home Objective',
        position: farpPosition,
        name: 'Forward FARP',
        resources: 0,
        buildings: []
      }
    ]
    campaign.coalitions.player.flightGroups = [
      {
        id: 'cas-1',
        callsign: 'Hawg-1',
        task: 'CAS',
        homeBase: 'Kobuleti',
        position: { x: kobuleti.x, y: kobuleti.y },
        aircrafts: [
          {
            id: 'cas-1-1',
            unitName: 'Hawg-1-1',
            aircraftName: 'A-10C_2',
            client: true
          }
        ],
        flightplan: {
          id: 'cas-plan',
          startTime: campaignTime,
          waypoints: [
            {
              name: 'TakeOff',
              position: { x: kobuleti.x, y: kobuleti.y },
              altitude: 0,
              speed: 150,
              type: 'TakeOff'
            },
            {
              name: 'Ascend',
              position: { x: kobuleti.x + 20_000, y: kobuleti.y },
              altitude: 2000,
              speed: 200,
              type: 'Nav'
            },
            {
              name: 'Contact',
              position: { x: targetPosition.x - 10_000, y: targetPosition.y },
              altitude: 3500,
              speed: 200,
              type: 'Task'
            },
            {
              name: 'Target',
              position: targetPosition,
              altitude: 0,
              speed: 180,
              type: 'Nav'
            },
            {
              name: 'Descent',
              position: { x: kobuleti.x - 20_000, y: kobuleti.y },
              altitude: 2000,
              speed: 200,
              type: 'Nav'
            },
            {
              name: 'Landing',
              position: { x: kobuleti.x, y: kobuleti.y },
              altitude: 0,
              speed: 150,
              type: 'Landing'
            }
          ]
        }
      }
    ]

    activeStore.send({ type: 'loadCampaign', campaign })
    activeStore.send({
      type: 'setFlightGroupAircraftType',
      flightGroupId: 'cas-1',
      aircraftType: 'AH-64D_BLK_II'
    })

    const group = activeStore.getSnapshot().context.coalitions.player.flightGroups[0]!
    expect(group.aircrafts[0]?.aircraftName).toBe('AH-64D_BLK_II')
    expect(group.homeBase).toBe('farp-1')
    expect(group.position).toEqual(farpPosition)
    expect(group.flightplan.waypoints[0]).toMatchObject({
      name: 'TakeOff',
      position: farpPosition
    })
    expect(group.flightplan.waypoints.some((waypoint) => waypoint.name === 'Ascend')).toBe(false)
    expect(group.flightplan.waypoints.some((waypoint) => waypoint.name === 'Descent')).toBe(false)
    expect(group.flightplan.waypoints.at(-1)).toMatchObject({
      name: 'Landing',
      position: farpPosition
    })
  })

  test('moves FARP-based CAS to an airbase when changed to fixed-wing', () => {
    const campaign = createCampaign()
    const caucasus = theatres.find((theatre) => theatre.name === 'Caucasus')!
    const kobuleti = caucasus.airdromeDetails.Kobuleti!
    const farpPosition = { x: kobuleti.x + 20_000, y: kobuleti.y }
    const targetPosition = { x: kobuleti.x + 40_000, y: kobuleti.y }
    campaign.scenarioId = 'red-bullet'
    campaign.coalitions.player.airdromeNames = ['Kobuleti']
    campaign.coalitions.player.structures = [
      {
        id: 'farp-1',
        type: 'Farp',
        objectiveId: 'Home Objective',
        position: farpPosition,
        name: 'Forward FARP',
        resources: 0,
        buildings: []
      }
    ]
    campaign.coalitions.player.flightGroups = [
      {
        id: 'cas-1',
        callsign: 'Uzi-1',
        task: 'CAS',
        homeBase: 'farp-1',
        position: farpPosition,
        aircrafts: [
          {
            id: 'cas-1-1',
            unitName: 'Uzi-1-1',
            aircraftName: 'AH-64D_BLK_II',
            client: true
          }
        ],
        flightplan: {
          id: 'cas-plan',
          startTime: campaignTime,
          waypoints: [
            { name: 'TakeOff', position: farpPosition, altitude: 0, speed: 50, type: 'TakeOff' },
            {
              name: 'Contact',
              position: { x: targetPosition.x - 10_000, y: targetPosition.y },
              altitude: 3500,
              speed: 200,
              type: 'Task'
            },
            {
              name: 'Target',
              position: targetPosition,
              altitude: 0,
              speed: 180,
              type: 'Nav'
            },
            { name: 'Landing', position: farpPosition, altitude: 0, speed: 50, type: 'Landing' }
          ]
        }
      }
    ]

    activeStore.send({ type: 'loadCampaign', campaign })
    activeStore.send({
      type: 'setFlightGroupAircraftType',
      flightGroupId: 'cas-1',
      aircraftType: 'A-10C_2'
    })

    const group = activeStore.getSnapshot().context.coalitions.player.flightGroups[0]!
    expect(group.aircrafts[0]?.aircraftName).toBe('A-10C_2')
    expect(group.homeBase).toBe('Kobuleti')
    expect(group.position).toEqual({ x: kobuleti.x, y: kobuleti.y })
    expect(group.flightplan.waypoints[0]).toMatchObject({
      name: 'TakeOff',
      position: { x: kobuleti.x, y: kobuleti.y }
    })
    expect(group.flightplan.waypoints.some((waypoint) => waypoint.name === 'Ascend')).toBe(true)
    expect(group.flightplan.waypoints.at(-1)).toMatchObject({
      name: 'Landing',
      position: { x: kobuleti.x, y: kobuleti.y }
    })
  })

  test('keeps the helicopter when a FARP-based CAS flight has no reachable airbase', () => {
    const campaign = createCampaign()
    campaign.scenarioId = 'red-bullet'
    campaign.coalitions.player.airdromeNames = []
    campaign.coalitions.player.structures = [
      {
        id: 'farp-1',
        type: 'Farp',
        objectiveId: 'Home Objective',
        position: { x: 0, y: 0 },
        name: 'Forward FARP',
        resources: 0,
        buildings: []
      }
    ]
    campaign.coalitions.player.flightGroups = [
      {
        id: 'cas-1',
        callsign: 'Uzi-1',
        task: 'CAS',
        homeBase: 'farp-1',
        position: { x: 0, y: 0 },
        aircrafts: [
          {
            id: 'cas-1-1',
            unitName: 'Uzi-1-1',
            aircraftName: 'AH-64D_BLK_II',
            client: true
          }
        ],
        flightplan: {
          id: 'cas-plan',
          startTime: campaignTime,
          waypoints: [
            { name: 'TakeOff', position: { x: 0, y: 0 }, altitude: 0, speed: 50, type: 'TakeOff' },
            {
              name: 'Target',
              position: { x: 10_000, y: 0 },
              altitude: 0,
              speed: 180,
              type: 'Task'
            },
            { name: 'Landing', position: { x: 0, y: 0 }, altitude: 0, speed: 50, type: 'Landing' }
          ]
        }
      }
    ]

    activeStore.send({ type: 'loadCampaign', campaign })
    activeStore.send({
      type: 'setFlightGroupAircraftType',
      flightGroupId: 'cas-1',
      aircraftType: 'A-10C_2'
    })

    const group = activeStore.getSnapshot().context.coalitions.player.flightGroups[0]!
    expect(group.aircrafts[0]?.aircraftName).toBe('AH-64D_BLK_II')
    expect(group.homeBase).toBe('farp-1')
  })
})

describe('active store client flight size', () => {
  function loadTwoShip() {
    const campaign = createCampaign()
    const group = createFlightGroup({
      id: 'cap',
      callsign: 'Enfield-1',
      startTime: '2026-01-01T12:10:00.000Z',
      tot: '2026-01-01T12:40:00.000Z'
    })
    group.aircrafts.push({ id: 'cap-2', unitName: 'Enfield-1-2', aircraftName: 'F-16C_50' })
    campaign.coalitions.player.flightGroups = [group]
    activeStore.send({ type: 'loadCampaign', campaign })
  }

  function getAircrafts() {
    return activeStore.getSnapshot().context.coalitions.player.flightGroups[0]!.aircrafts
  }

  test('grows the flight to fit up to four clients', () => {
    loadTwoShip()

    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'cap', count: 4 })

    expect(getAircrafts().map((aircraft) => aircraft.client)).toEqual([true, true, true, true])
    expect(getAircrafts().map((aircraft) => aircraft.aircraftName)).toEqual(
      Array(4).fill('F-16C_50')
    )
    expect(getAircrafts().map((aircraft) => aircraft.addedForClient === true)).toEqual([
      false,
      false,
      true,
      true
    ])
  })

  test('does not grow the flight beyond four aircraft', () => {
    loadTwoShip()

    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'cap', count: 6 })

    expect(getAircrafts()).toHaveLength(4)
  })

  test('shrinks back to the planned flight size when clients leave', () => {
    loadTwoShip()

    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'cap', count: 4 })
    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'cap', count: 3 })
    expect(getAircrafts()).toHaveLength(3)

    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'cap', count: 1 })
    expect(getAircrafts().map((aircraft) => aircraft.client === true)).toEqual([true, false])
  })

  test('removes added client aircraft when all client selections are cleared', () => {
    loadTwoShip()

    activeStore.send({ type: 'setFlightGroupClientCount', flightGroupId: 'cap', count: 4 })
    activeStore.send({ type: 'clearFlightGroupClientSelections' })

    expect(getAircrafts().map((aircraft) => aircraft.id)).toEqual(['cap-1', 'cap-2'])
  })
})
