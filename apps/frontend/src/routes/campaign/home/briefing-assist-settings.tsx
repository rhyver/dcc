import { useSelector } from '@xstate/store/react'

import { Switch } from '@/components/ui/switch'
import { isFogOfWarEnabled } from '@/logic/systems/intel'
import { activeStore } from '@/stores/active'

type CheatKey =
  | 'unlimitedWeapons'
  | 'unlimitedFuel'
  | 'immortal'
  | 'easyFlight'
  | 'miniHud'
  | 'radioAssist'
  | 'crashRecover'
  | 'unrestrictedSatnav'

type LabelMode = 'none' | 'full' | 'abbreviated' | 'dot'

const cheatToggles: Array<{ key: CheatKey; label: string; hint: string; defaultOn?: boolean }> = [
  {
    key: 'unlimitedWeapons',
    label: 'Unlimited weapons',
    hint: 'Guns and stores refill as they fire'
  },
  {
    key: 'unlimitedFuel',
    label: 'Unlimited fuel',
    hint: 'Tanks stay at the loadout you took off with'
  },
  { key: 'immortal', label: 'Immortal', hint: 'Your aircraft cannot be destroyed' },
  { key: 'easyFlight', label: 'Easy flight', hint: 'Relaxed handling and envelope' },
  { key: 'miniHud', label: 'Mini HUD', hint: 'External-view flight data overlay' },
  { key: 'radioAssist', label: 'Radio assist', hint: 'Launch and threat callouts' },
  {
    key: 'crashRecover',
    label: 'Crash recover',
    hint: 'Respawn after a crash or eject',
    defaultOn: true
  },
  { key: 'unrestrictedSatnav', label: 'Unrestricted SATNAV', hint: 'GPS on every capable airframe' }
]

const labelCycle: LabelMode[] = ['none', 'full', 'abbreviated', 'dot']
const labelCaption: Record<LabelMode, string> = {
  none: 'Off',
  full: 'Full',
  abbreviated: 'Abbrev.',
  dot: 'Dot'
}

export function BriefingAssistSettings() {
  const cheats = useSelector(activeStore, (state) => state.context.campaignParams?.dcsCheats)
  const labels = cheats?.labels ?? 'none'
  const revealEnemy = useSelector(activeStore, (state) => !isFogOfWarEnabled(state.context))
  return (
    <section className="tactical-inset rounded-md p-3" aria-labelledby="briefing-assists-heading">
      <h4
        id="briefing-assists-heading"
        className="retro-font mb-2 text-xs uppercase tracking-wide text-primary"
      >
        Assists &amp; Cheats
      </h4>
      <div className="flex flex-col gap-1">
        {cheatToggles.map((option) => {
          const on = cheats?.[option.key] ?? option.defaultOn ?? false
          return (
            <label
              key={option.key}
              className="flex items-center justify-between gap-3 rounded px-1.5 py-1.5 hover:bg-synthwave-pink/10"
            >
              <span>
                <span className="block text-xs text-synthwave-light">{option.label}</span>
                <span className="block text-[11px] text-secondary">{option.hint}</span>
              </span>
              <Switch
                size="sm"
                checked={on}
                onCheckedChange={(checked) =>
                  activeStore.trigger.setDcsCheat({ key: option.key, value: checked })
                }
              />
            </label>
          )
        })}
        <button
          type="button"
          className="mt-1 flex items-center justify-between rounded px-1.5 py-1.5 text-left hover:bg-synthwave-pink/10 focus-visible:outline-2 focus-visible:outline-synthwave-cyan"
          onClick={() => {
            const index = labelCycle.indexOf(labels)
            const next = labelCycle[(index + 1) % labelCycle.length]!
            activeStore.trigger.setDcsCheat({ key: 'labels', value: next })
          }}
        >
          <span>
            <span className="block text-xs text-synthwave-light">Unit labels</span>
            <span className="block text-[11px] text-secondary">None · Full · Abbrev. · Dot</span>
          </span>
          <span className="retro-font text-[11px] uppercase tracking-wide text-synthwave-cyan">
            {labelCaption[labels]}
          </span>
        </button>
        <label className="mt-1 flex items-center justify-between gap-3 border-t border-synthwave-pink/20 px-1.5 pt-2 pb-1.5 hover:bg-synthwave-pink/10">
          <span>
            <span className="block text-xs text-synthwave-light">Reveal enemy</span>
            <span className="block text-[11px] text-secondary">
              No fog of war: every enemy unit on the map and open to the planners
            </span>
          </span>
          <Switch
            size="sm"
            checked={revealEnemy}
            onCheckedChange={(checked) => activeStore.trigger.setFogOfWar({ fogOfWar: !checked })}
          />
        </label>
      </div>
    </section>
  )
}
