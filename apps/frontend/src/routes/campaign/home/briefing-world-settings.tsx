import { useSelector } from '@xstate/store/react'

import { Switch } from '@/components/ui/switch'
import { activeStore } from '@/stores/active'

const modes = [
  {
    id: 'corridor',
    label: 'Corridor',
    hint: 'Ground and SAM along your route are placed in the mission and stay there'
  },
  {
    id: 'bubble',
    label: 'Live bubble (experimental)',
    hint: 'Ground, SAM and AI flights appear around you, each at its own range, and leave when you move away. Your own flight stays in the mission'
  }
] as const

export function BriefingWorldSettings() {
  const worldMode = useSelector(
    activeStore,
    (state) => state.context.campaignParams?.worldMode ?? 'corridor'
  )
  const supplyMode = useSelector(
    activeStore,
    (state) => state.context.campaignParams?.supplyMode ?? 'virtual'
  )

  return (
    <section className="tactical-inset rounded-md p-3" aria-labelledby="briefing-world-heading">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h4
          id="briefing-world-heading"
          className="retro-font text-xs uppercase tracking-wide text-primary"
        >
          World Mode
        </h4>
        <span className="text-[10px] uppercase tracking-wide text-secondary">Next mission</span>
      </div>
      <div className="flex flex-col gap-1" role="group" aria-label="World mode">
        {modes.map((mode) => {
          const selected = worldMode === mode.id
          return (
            <button
              key={mode.id}
              type="button"
              aria-pressed={selected}
              className={`rounded px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-synthwave-cyan ${
                selected ? 'bg-synthwave-cyan/15' : 'hover:bg-synthwave-cyan/10'
              }`}
              onClick={() => activeStore.trigger.setWorldMode({ worldMode: mode.id })}
            >
              <span className="block text-xs text-synthwave-light">{mode.label}</span>
              <span className="block text-[11px] text-secondary">{mode.hint}</span>
            </button>
          )
        })}
      </div>
      <label className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 px-2 pt-3 text-xs">
        <span>
          Physical supply convoys
          <span className="block text-[11px] text-secondary">
            Cargo reaches objectives when trucks arrive. Turn off for continuous supply.
          </span>
        </span>
        <Switch
          size="sm"
          checked={supplyMode === 'convoy'}
          onCheckedChange={(checked) =>
            activeStore.trigger.setSupplyMode({ supplyMode: checked ? 'convoy' : 'virtual' })
          }
        />
      </label>
    </section>
  )
}
