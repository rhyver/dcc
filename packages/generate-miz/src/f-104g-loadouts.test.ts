import { aircrafts } from '@dcc/data'
import { describe, expect, test } from 'vitest'

// Pylons as defined in the reference F-104.miz mission.
const missionLoadouts = [
  [
    'CAP',
    [
      [1, 'LEFT_TIP_TANK_F104'],
      [2, '{AIM-9J}'],
      [3, '{AIM-9J}'],
      [5, '{AIM-9J}'],
      [6, '{AIM-9J}'],
      [7, 'RIGHT_TIP_TANK_F104']
    ]
  ],
  [
    'Pinpoint Strike',
    [
      [1, 'LEFT_TIP_TANK_F104'],
      [2, '{BCE4E030-38E9-423E-98ED-24BE3DA87C32}'],
      [3, '{AIM-9J}'],
      [4, '{7A44FF09-527C-4B7E-B42B-3F111CFE50FB}'],
      [5, '{AIM-9J}'],
      [6, '{BCE4E030-38E9-423E-98ED-24BE3DA87C32}'],
      [7, 'RIGHT_TIP_TANK_F104']
    ]
  ],
  [
    'CAS',
    [
      [1, 'LEFT_TIP_TANK_F104'],
      [2, '{LAU3_FFAR_WP156}'],
      [3, '{AIM-9J}'],
      [4, '{ADD3FAE1-EBF6-4EF9-8EFC-B36B5DDF1E6B}'],
      [5, '{AIM-9J}'],
      [6, '{LAU3_FFAR_WP156}'],
      [7, 'RIGHT_TIP_TANK_F104']
    ]
  ]
] as const

describe('mission-derived F-104G loadouts', () => {
  test('offers exactly the three mission tasks', () => {
    expect(aircrafts.f_104g.availableTasks).toEqual(['CAP', 'Pinpoint Strike', 'CAS'])
  })

  test.each(missionLoadouts)('has the %s loadout', (task, pylons) => {
    expect(aircrafts.f_104g.loadouts.find((loadout) => loadout.task === task)?.pylons).toEqual(
      pylons.map(([num, CLSID]) => ({ CLSID, num }))
    )
  })
})
