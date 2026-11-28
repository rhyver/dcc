import { describe, expect, it } from 'vitest'

import {
  evaluateLuaNumber,
  extractUnitDefinitions,
  parseEntryLua,
  parsePayloadFile,
  stripLuaComments
} from './dcs-lua'

describe('stripLuaComments', () => {
  it('removes line and block comments but keeps strings', () => {
    const source = `a = 1 -- note\n--[[ block\n x = 2 ]]\nb = "--not a comment"\n--aircraft_task(CAP),`
    expect(stripLuaComments(source)).toBe(`a = 1 \n\nb = "--not a comment"\n`)
  })
})

describe('evaluateLuaNumber', () => {
  it('evaluates plain numbers and unit conversion products', () => {
    expect(evaluateLuaNumber('7200')).toBe(7200)
    expect(evaluateLuaNumber('5440*POUNDS_TO_KG')).toBeCloseTo(2467.5, 1)
    expect(evaluateLuaNumber('43900 * FEET_TO_M')).toBeCloseTo(13380.7, 1)
  })

  it('returns undefined for expressions it cannot evaluate', () => {
    expect(evaluateLuaNumber('math.rad(180.0)')).toBeUndefined()
    expect(evaluateLuaNumber('UNKNOWN_CONSTANT')).toBeUndefined()
  })
})

describe('parsePayloadFile', () => {
  it('reads payloads, drops <CLEAN> stations and sorts pylons', () => {
    const source = `local unitPayloads = {
	["name"] = "OH-6A",
	["payloads"] = {
		[1] = {
			["name"] = "Default",
			["pylons"] = {
				[1] = { ["CLSID"] = "<CLEAN>", ["num"] = 6, },
				[2] = { ["CLSID"] = "{OH6_FRAG}", ["num"] = 5, },
				[3] = { ["CLSID"] = "{OH6_SMOKE_RED}", ["num"] = 2, },
			},
			["tasks"] = { [1] = 35, [2] = 31, },
		},
		[2] = {
			["displayName"] = "Minigun",
			["name"] = "Minigun",
			["pylons"] = { [1] = { ["CLSID"] = "{OH-6 M134 Minigun}", ["num"] = 8, }, },
			["tasks"] = {},
		},
	},
	["unitType"] = "OH-6A",
}
return unitPayloads`

    expect(parsePayloadFile(source)).toEqual({
      unitType: 'OH-6A',
      payloads: [
        {
          name: 'Default',
          displayName: undefined,
          pylons: [
            { CLSID: '{OH6_SMOKE_RED}', num: 2 },
            { CLSID: '{OH6_FRAG}', num: 5 }
          ],
          tasks: [35, 31]
        },
        {
          name: 'Minigun',
          displayName: 'Minigun',
          pylons: [{ CLSID: '{OH-6 M134 Minigun}', num: 8 }],
          tasks: []
        }
      ]
    })
  })

  it('returns undefined for files that are not payload tables', () => {
    expect(parsePayloadFile('print("hello")')).toBeUndefined()
  })
})

describe('extractUnitDefinitions', () => {
  it('reads performance values and ignores nested Name keys', () => {
    const source = `VSN_F104C = {
		Name 			= 'VSN_F104C',--AG
		DisplayName		= _('F-104C Starfighter'),--AG
		LandRWCategories = {
			[1] = { Name = "AircraftCarrier With Catapult", },
		},
		M_fuel_max					=	5440*POUNDS_TO_KG,
		H_max						=	15000,
		V_opt						=	253,
		V_max_sea_level				=	408,
		V_max_h						=	649,
		passivCounterm = {
			chaff = {default = 30, increment = 30, chargeSz = 1},
			flare = {default = 15, increment = 15, chargeSz = 1},
		},
		Tasks = {
			aircraft_task(CAP),
			--aircraft_task(SEAD),
			aircraft_task(GroundAttack),
		},
		DefaultTask = aircraft_task(CAP),
}
add_aircraft(VSN_F104C)`

    expect(extractUnitDefinitions(source)).toEqual([
      {
        name: 'VSN_F104C',
        displayName: 'F-104C Starfighter',
        maxFuel: expect.closeTo(2467.5, 1),
        maxHeight: 15000,
        maxSpeedAtAltitude: 649,
        maxSpeedAtSeaLevel: 408,
        cruiseSpeed: 253,
        chaff: 30,
        flare: 15,
        tasks: ['CAP', 'GroundAttack'],
        isHelicopter: false,
        carrierCapable: true
      }
    ])
  })

  it('detects helicopters and separates multiple units in one file', () => {
    const source = `
local a = { Name = 'HELO', DisplayName = _('Helo'), M_fuel_max = 181, rotor_diameter = 8.33 }
local b = { Name = 'HELO_AI', DisplayName = _('Helo AI'), M_fuel_max = 200 }`
    const units = extractUnitDefinitions(source)
    expect(units.map((unit) => [unit.name, unit.maxFuel, unit.isHelicopter])).toEqual([
      ['HELO', 181, true],
      ['HELO_AI', 200, false]
    ])
  })
})

describe('parseEntryLua', () => {
  it('resolves plugin ids declared through a variable', () => {
    const source = `local self_ID = "OH-6A"
declare_plugin(self_ID, {
	displayName   = _("OH-6A Cayuse"),
})
make_flyable('OH-6A', current_mod_path .. '/Cockpit/Scripts/', FM, current_mod_path .. '/comm.lua')`

    expect(parseEntryLua(source)).toEqual({
      pluginId: 'OH-6A',
      displayName: 'OH-6A Cayuse',
      flyableTypes: ['OH-6A']
    })
  })
})
