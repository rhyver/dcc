import { schemas } from '@dcc/contracts'
import {
  aircrafts,
  collectCampaignModAircraft,
  getAircraftDefinition,
  setCampaignModAircraft,
  setUserModAircraft
} from '@dcc/data'
import { afterEach, describe, expect, test } from 'vitest'
import * as z from 'zod'

import { addRequiredModules } from './required-modules'

type Campaign = z.infer<typeof schemas.campaign.campaign>
type Mission = z.infer<typeof schemas.dcs.mission>

const starfighter = {
  ...aircrafts.f_16a,
  name: 'VSN_F104C',
  display_name: 'F-104C Starfighter',
  requiredModule: 'VSN_F104C'
}

function campaignUsing(aircraftNames: string[], modAircraft?: Campaign['modAircraft']) {
  return {
    modAircraft,
    coalitions: {
      player: { aircraftTypes: { CAP: aircraftNames }, flightGroups: [] },
      opponent: {
        aircraftTypes: {},
        flightGroups: [{ aircrafts: [{ aircraftName: 'MiG-21Bis' }] }]
      }
    }
  } as unknown as Campaign
}

function missionWithUnits(planeTypes: string[], helicopterTypes: string[]) {
  const group = (types: string[]) => ({ group: [{ units: types.map((type) => ({ type })) }] })
  return {
    coalition: {
      blue: { country: [{ plane: group(planeTypes), helicopter: group(helicopterTypes) }] },
      red: { country: [] }
    }
  } as unknown as Mission
}

afterEach(() => {
  setUserModAircraft([])
  setCampaignModAircraft([])
})

describe('collectCampaignModAircraft', () => {
  test('copies only the mod aircraft a campaign uses', () => {
    setUserModAircraft([starfighter, { ...starfighter, name: 'UNUSED_MOD' }])

    const collected = collectCampaignModAircraft(campaignUsing(['VSN_F104C', 'F-16C_50']))
    expect(collected.map((definition) => definition.name)).toEqual(['VSN_F104C'])
  })

  test('prefers the current import and keeps old copies of removed mods', () => {
    const oldCopy = { ...starfighter, display_name: 'Old copy' }
    setUserModAircraft([{ ...starfighter, display_name: 'Current import' }])
    expect(
      collectCampaignModAircraft(campaignUsing(['VSN_F104C'], [oldCopy]))[0]?.display_name
    ).toBe('Current import')

    setUserModAircraft([])
    expect(
      collectCampaignModAircraft(campaignUsing(['VSN_F104C'], [oldCopy]))[0]?.display_name
    ).toBe('Old copy')
  })
})

describe('campaign mod aircraft registry', () => {
  test('resolves removed mods from the campaign copy, but a current import wins', () => {
    setCampaignModAircraft([{ ...starfighter, display_name: 'Campaign copy' }])
    expect(getAircraftDefinition('VSN_F104C')?.display_name).toBe('Campaign copy')

    setUserModAircraft([{ ...starfighter, display_name: 'Current import' }])
    expect(getAircraftDefinition('VSN_F104C')?.display_name).toBe('Current import')
  })
})

describe('addRequiredModules', () => {
  test('lists the plugins of mod aircraft present in the mission', () => {
    setUserModAircraft([starfighter])
    const mission = missionWithUnits(['VSN_F104C', 'VSN_F104C', 'F-16C_50'], ['UH-60L'])

    addRequiredModules(mission)

    expect(mission.requiredModules).toEqual({ 'UH-60L': 'UH-60L', VSN_F104C: 'VSN_F104C' })
  })

  test('leaves missions without mod aircraft untouched', () => {
    const mission = missionWithUnits(['F-16C_50'], [])
    addRequiredModules(mission)
    expect(mission.requiredModules).toBeUndefined()
  })
})
