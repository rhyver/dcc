import { schemas } from '@dcc/contracts'
import { describe, expect, it } from 'vitest'

import { buildLoadouts, buildModAircraftDraft, mapDcsTask } from './build-definition'

describe('mapDcsTask', () => {
  it('maps Mission Editor task ids and aircraft_task names to DCC tasks', () => {
    expect(mapDcsTask(11)).toBe('CAP')
    expect(mapDcsTask(32)).toBe('Ground Attack')
    expect(mapDcsTask('FighterSweep')).toBe('Fighter Sweep')
    expect(mapDcsTask(17)).toBeUndefined()
  })
})

describe('buildLoadouts', () => {
  it('creates one loadout per task, a default and derived DEAD loadouts', () => {
    const sead = { name: 'SEAD', pylons: [{ CLSID: '{SHRIKE}', num: 1 }], tasks: [29] }
    const cap = { name: 'CAP', pylons: [{ CLSID: '{AIM9}', num: 2 }], tasks: [11, 18] }

    expect(buildLoadouts([sead, cap]).map((loadout) => [loadout.task, loadout.name])).toEqual([
      ['default', 'SEAD'],
      ['SEAD', 'SEAD'],
      ['CAP', 'CAP'],
      ['Escort', 'CAP'],
      ['DEAD', 'SEAD']
    ])
  })

  it('always provides an empty default loadout', () => {
    expect(buildLoadouts([])).toEqual([
      { task: 'default', name: 'default', displayName: 'Default', pylons: [] }
    ])
  })
})

describe('buildModAircraftDraft', () => {
  it('produces a valid aircraft definition from mod data', () => {
    const { definition, warnings } = buildModAircraftDraft({
      unitType: 'VSN_F104C',
      flyable: true,
      unit: {
        name: 'VSN_F104C',
        displayName: 'F-104C Starfighter',
        maxFuel: 2644,
        maxHeight: 15000,
        maxSpeedAtAltitude: 649,
        maxSpeedAtSeaLevel: 408,
        cruiseSpeed: 253,
        chaff: 0,
        flare: 0,
        tasks: ['CAP', 'Intercept'],
        isHelicopter: false,
        carrierCapable: false
      },
      payloads: [{ name: 'AIM-9B', pylons: [{ CLSID: '{AIM9B}', num: 1 }], tasks: [11] }]
    })

    expect(schemas.dcs.aircraft.safeParse(definition).success).toBe(true)
    expect(definition).toMatchObject({
      name: 'VSN_F104C',
      display_name: 'F-104C Starfighter',
      max_speed: 2336,
      cruiseSpeed: 253,
      cruiseAltitude: 6096,
      controllable: true,
      isMod: true,
      availableTasks: ['CAP', 'Intercept']
    })
    expect(warnings).toEqual([])
  })

  it('falls back to defaults and explains missing data', () => {
    const { definition, warnings } = buildModAircraftDraft({
      unitType: 'UNKNOWN',
      flyable: false,
      payloads: []
    })

    expect(schemas.dcs.aircraft.safeParse(definition).success).toBe(true)
    expect(definition.display_name).toBe('UNKNOWN')
    expect(warnings).toHaveLength(3)
  })

  it('replaces implausible AI cruise speeds', () => {
    const { definition } = buildModAircraftDraft({
      unitType: 'SU22',
      flyable: true,
      unit: {
        name: 'SU22',
        maxSpeedAtSeaLevel: 423,
        maxSpeedAtAltitude: 736,
        cruiseSpeed: 80,
        tasks: [],
        isHelicopter: false,
        carrierCapable: false
      },
      payloads: []
    })

    expect(definition.cruiseSpeed).toBeCloseTo(274.95, 2)
  })
})
