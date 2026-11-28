import { describe, expect, test } from 'vitest'
import { COMMANDER_FOCUS_PRESETS, getCommanderFocus } from './commander-priority-presets'
import { isPlanSuppressed, priorityScore } from './commander-priorities'

describe('commander focus presets', () => {
  test('HQ takes precedence over retained manual weights', () => {
    expect(getCommanderFocus({ hq: true, missions: { dca: 5 } })).toBe('hq')
  })

  test('recognizes existing saves with explicit normal values', () => {
    expect(getCommanderFocus({ hq: false, missions: { oca: 3 }, targets: { logistics: 3 } })).toBe(
      'balanced'
    )
  })

  test('preserves unmatched saved priorities as custom', () => {
    const saved = { hq: false, missions: { strategic: 0, oca: 5 } }
    const original = structuredClone(saved)
    expect(getCommanderFocus(saved)).toBe('custom')
    expect(saved).toEqual(original)
  })

  test.each(COMMANDER_FOCUS_PRESETS)(
    '$label remains selected after saving and reloading',
    (preset) => {
      expect(getCommanderFocus(structuredClone(preset.priorities))).toBe(preset.id)
    }
  )

  test.each([
    ['suppression', 'dead', 'SAM'],
    ['frontline', 'cas', 'Ground Group'],
    ['logistics', 'strike', 'Ammo Depot']
  ])(
    '%s gives the intended missions a planner boost without disabling others',
    (id, kind, targetType) => {
      const campaign = {
        priorities: COMMANDER_FOCUS_PRESETS.find((preset) => preset.id === id)!.priorities
      }
      expect(priorityScore(campaign, 'player', { kind, targetType })).toBeGreaterThan(0)
      for (const plan of [
        { kind: 'intercept', targetType: 'raid' },
        { kind: 'dead', targetType: 'SAM' },
        { kind: 'strike', targetType: 'Ammo Depot' },
        { kind: 'strategicStrike', targetType: 'Factory' }
      ])
        expect(isPlanSuppressed(campaign, 'player', plan)).toBe(false)
      expect(priorityScore(campaign, 'opponent', { kind, targetType })).toBe(0)
    }
  )
})
