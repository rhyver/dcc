import { describe, expect, test } from 'vitest'

import {
  groupModAircraftLoadouts,
  modAircraftLoadoutKey,
  setModAircraftLoadoutRole
} from './mod-aircraft-loadouts'

const loadout = {
  name: 'A-Darter x2',
  displayName: 'A-Darter x2',
  pylons: [{ num: 2, CLSID: '{A-DARTER}' }]
}

describe('mod aircraft loadout roles', () => {
  test('groups repeated assignments and keeps different payloads with the same name separate', () => {
    const cap = { ...loadout, task: 'CAP' as const }
    const groups = groupModAircraftLoadouts([
      cap,
      { ...cap, task: 'default' },
      { ...cap, task: 'Escort' },
      { ...cap, pylons: [{ num: 3, CLSID: '{A-DARTER}' }] }
    ])

    expect(groups.size).toBe(2)
    expect(groups.get(modAircraftLoadoutKey(cap))?.roles).toEqual(
      new Set(['CAP', 'default', 'Escort'])
    )
  })

  test('adds and removes roles without changing the order of other assignments', () => {
    const primary = { ...loadout, task: 'CAP' as const }
    const secondary = { ...primary, name: 'A-Darter x4' }
    const original = [primary, secondary, { ...secondary, task: 'Escort' as const }]
    const key = modAircraftLoadoutKey(primary)

    const updated = setModAircraftLoadoutRole(original, key, 'Escort', true)
    expect(updated).toEqual([{ ...primary, task: 'Escort' }, ...original])
    expect(setModAircraftLoadoutRole(updated, key, 'Escort', true)).toBe(updated)
    expect(setModAircraftLoadoutRole(updated, key, 'Escort', false)).toEqual(original)
  })
})
