import { getAircraftDefinition, getAircraftDefinitions } from '@dcc/data'
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import path from 'path'
import superjson from 'superjson'
import { afterEach, describe, expect, it } from 'vitest'

import { readModAircraftStore, registerModAircraft, writeModAircraftStore } from './store'

const definition = {
  name: 'VSN_F104C',
  display_name: 'F-104C Starfighter',
  chaff: 0,
  flare: 0,
  max_fuel: 2644,
  max_height: 15000,
  max_speed: 2336,
  availableTasks: ['CAP' as const],
  controllable: true,
  isHelicopter: false,
  isMod: true,
  isLarge: false,
  cruiseAltitude: 6096,
  cruiseSpeed: 253,
  era: 'Vietnam' as const,
  carrierCapable: false,
  loadouts: [{ task: 'default' as const, name: 'default', displayName: 'Default', pylons: [] }]
}

let directory: string | undefined

afterEach(async () => {
  registerModAircraft([])
  if (directory) await rm(directory, { recursive: true, force: true })
  directory = undefined
})

describe('mod aircraft store', () => {
  it('round-trips aircraft and skips invalid entries', async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'dcc-mod-aircraft-'))
    const file = path.join(directory, 'mod-aircraft.json')
    const entry = { definition, importedAt: '2026-10-19T00:00:00.000Z' }

    expect((await writeModAircraftStore(file, [entry])).isOk()).toBe(true)
    expect(await readModAircraftStore(file)).toEqual([entry])

    await writeFile(
      file,
      superjson.stringify({ version: 1, aircraft: [entry, { definition: { name: 'broken' } }] })
    )
    expect(await readModAircraftStore(file)).toEqual([entry])
  })

  it('returns an empty list when no store exists yet', async () => {
    expect(await readModAircraftStore(path.join(tmpdir(), 'dcc-missing', 'none.json'))).toEqual([])
  })

  it('registers mods without overriding built-in aircraft', () => {
    const builtinCount = getAircraftDefinitions().length
    registerModAircraft([
      { definition, importedAt: 'x' },
      { definition: { ...definition, name: 'F-16C_50', display_name: 'Fake' }, importedAt: 'x' }
    ])

    expect(getAircraftDefinitions()).toHaveLength(builtinCount + 1)
    expect(getAircraftDefinition('VSN_F104C')?.display_name).toBe('F-104C Starfighter')
    expect(getAircraftDefinition('F-16C_50')?.display_name).not.toBe('Fake')
  })
})
