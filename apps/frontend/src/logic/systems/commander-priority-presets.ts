import { MISSION_PRIORITIES, NEUTRAL_PRIORITY, TARGET_PRIORITIES } from './commander-priorities'
import type { schemas } from '@dcc/contracts'
import type * as z from 'zod'

type Priorities = NonNullable<z.infer<typeof schemas.campaign.campaign>['priorities']>

export const COMMANDER_FOCUS_PRESETS = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Keep the usual mix of missions.',
    priorities: { hq: false }
  },
  {
    id: 'suppression',
    label: 'Clear air defenses',
    description: 'Focus on enemy radars, SAMs, and suppression missions.',
    priorities: { hq: false, missions: { sead: 5 }, targets: { airDefense: 5 } }
  },
  {
    id: 'frontline',
    label: 'Support the frontline',
    description: 'Favor close air support and attacks on enemy troops.',
    priorities: { hq: false, missions: { interdiction: 5 }, targets: { groundForces: 5 } }
  },
  {
    id: 'logistics',
    label: 'Disrupt enemy supply',
    description: 'Focus on depots, fuel, roads, and command centers.',
    priorities: { hq: false, missions: { interdiction: 5 }, targets: { logistics: 5, command: 4 } }
  }
] satisfies Array<{ id: string; label: string; description: string; priorities: Priorities }>

/** Derive the selection from saved weights, including older saves with explicit neutral values. */
export function getCommanderFocus(priorities: Priorities): string {
  if (priorities.hq) return 'hq'
  return (
    COMMANDER_FOCUS_PRESETS.find((preset) => {
      const weights: Priorities = preset.priorities
      return (
        MISSION_PRIORITIES.every(
          ({ key }) =>
            (priorities.missions?.[key] ?? NEUTRAL_PRIORITY) ===
            (weights.missions?.[key] ?? NEUTRAL_PRIORITY)
        ) &&
        TARGET_PRIORITIES.every(
          ({ key }) =>
            (priorities.targets?.[key] ?? NEUTRAL_PRIORITY) ===
            (weights.targets?.[key] ?? NEUTRAL_PRIORITY)
        )
      )
    })?.id ?? 'custom'
  )
}
