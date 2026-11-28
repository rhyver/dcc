import { useState } from 'react'
import { useSelector } from '@xstate/store/react'
import {
  Check,
  ChevronDown,
  Crosshair,
  RadioTower,
  Radar,
  Scale,
  Target,
  Truck
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import {
  MISSION_PRIORITIES,
  NEUTRAL_PRIORITY,
  TARGET_PRIORITIES
} from '@/logic/systems/commander-priorities'
import {
  COMMANDER_FOCUS_PRESETS,
  getCommanderFocus
} from '@/logic/systems/commander-priority-presets'
import { activeStore } from '@/stores/active'

const LEVEL_LABELS = ['Never', 'Minimal', 'Low', 'Normal', 'High', 'Maximum']
const FOCUS_ICONS = [Scale, Radar, Target, Truck]
type Priorities = NonNullable<ReturnType<typeof activeStore.getSnapshot>['context']['priorities']>
const DEFAULT_PRIORITIES: Priorities = { hq: true }

function PriorityRow({
  label,
  hint,
  value,
  onChange
}: {
  label: string
  hint?: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <label className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-x-3 gap-y-2 border-b border-white/5 py-2 last:border-0 sm:grid-cols-[minmax(0,1fr)_minmax(5rem,9rem)_5rem]">
      <span className="col-span-2 min-w-0 text-sm text-secondary sm:col-span-1">
        {label}
        {hint ? <span className="mt-0.5 block text-xs text-white/40">{hint}</span> : null}
      </span>
      <input
        type="range"
        min={0}
        max={5}
        step={1}
        aria-label={`${label} priority`}
        aria-valuetext={LEVEL_LABELS[value]}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-synthwave-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-synthwave-cyan"
      />
      <span
        className={cn(
          'text-right text-xs',
          value === 0
            ? 'text-synthwave-pink-soft'
            : value > 3
              ? 'text-synthwave-cyan'
              : 'text-white/65'
        )}
      >
        {LEVEL_LABELS[value]}
      </span>
    </label>
  )
}

export function PrioritiesDialog() {
  const [open, setOpen] = useState(false)
  const stored = useSelector(activeStore, (state) => state.context.priorities)
  const priorities = stored ?? DEFAULT_PRIORITIES
  const focus = getCommanderFocus(priorities)
  const selectedPreset = COMMANDER_FOCUS_PRESETS.find((preset) => preset.id === focus)
  const focusLabel = focus === 'hq' ? 'HQ decides' : (selectedPreset?.label ?? 'Custom priorities')
  const setPriorities = (next: Priorities) =>
    activeStore.send({ type: 'setPriorities', priorities: next })

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="tactical-button h-10 w-10 p-0 text-secondary"
        aria-label="Commander priorities"
        title={`Commander priorities: ${focusLabel}`}
        onClick={() => setOpen(true)}
      >
        <Crosshair className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="tactical-panel flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 text-synthwave-light backdrop-blur-md sm:max-w-2xl">
          <DialogHeader className="shrink-0 border-b border-synthwave-cyan/15 p-6 pb-4 text-left">
            <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-synthwave-cyan">
              <Crosshair className="h-3.5 w-3.5" /> Commander priorities
            </div>
            <DialogTitle className="retro-font text-xl text-white">
              Choose your mission focus
            </DialogTitle>
            <DialogDescription className="text-sm leading-6 text-white/55">
              Give your air planner a direction. Choose a focus and it will favor those missions.
            </DialogDescription>
          </DialogHeader>

          <div className="synthwave-scrollbar min-h-0 space-y-4 overflow-y-auto p-6 pt-4">
            <button
              type="button"
              aria-pressed={focus === 'hq'}
              onClick={() => setPriorities({ ...priorities, hq: true })}
              className={cn(
                'flex w-full items-center gap-3 rounded-md border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-synthwave-cyan',
                focus === 'hq'
                  ? 'border-synthwave-cyan/60 bg-synthwave-cyan/10'
                  : 'border-white/15 bg-white/[0.025] hover:border-synthwave-cyan/45'
              )}
            >
              <RadioTower className="h-5 w-5 shrink-0 text-synthwave-cyan" />
              <span className="flex-1">
                <span className="block text-sm font-semibold text-white">Let HQ decide</span>
                <span className="mt-1 block text-xs leading-5 text-white/55">
                  Automatically respond to the campaign situation.
                </span>
              </span>
              {focus === 'hq' ? <Check className="h-4 w-4 shrink-0 text-synthwave-cyan" /> : null}
            </button>

            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Mission focus">
              {COMMANDER_FOCUS_PRESETS.map((preset, index) => {
                const Icon = FOCUS_ICONS[index] ?? Crosshair
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={focus === preset.id}
                    onClick={() => setPriorities(structuredClone(preset.priorities))}
                    className={cn(
                      'relative flex items-start gap-3 rounded-md border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-synthwave-cyan',
                      focus === preset.id
                        ? 'border-synthwave-cyan/60 bg-synthwave-cyan/10'
                        : 'border-white/10 bg-white/[0.025] hover:border-synthwave-cyan/45 hover:bg-white/5'
                    )}
                  >
                    <Icon
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-synthwave-cyan/70"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2 text-sm font-semibold text-white">
                        {preset.label}
                        {focus === preset.id ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-synthwave-cyan" />
                        ) : null}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-white/55">
                        {preset.description}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>

            <details className="group rounded-md border border-white/10 bg-black/10">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 text-xs text-white/65 hover:text-white [&::-webkit-details-marker]:hidden">
                Customize individual priorities
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-4 border-t border-white/10 p-4">
                <p className="text-xs leading-5 text-white/45">
                  Optional fine tuning. Changes switch to manual control. Never excludes that
                  mission or target family from automatic planning.
                </p>
                <fieldset>
                  <legend className="mb-1 text-xs uppercase tracking-wide text-synthwave-cyan">
                    Missions
                  </legend>
                  {MISSION_PRIORITIES.map((entry) => (
                    <PriorityRow
                      key={entry.key}
                      label={entry.label}
                      hint={entry.hint}
                      value={priorities.missions?.[entry.key] ?? NEUTRAL_PRIORITY}
                      onChange={(value) =>
                        setPriorities({
                          ...priorities,
                          hq: false,
                          missions: { ...priorities.missions, [entry.key]: value }
                        })
                      }
                    />
                  ))}
                </fieldset>
                <fieldset>
                  <legend className="mb-1 text-xs uppercase tracking-wide text-synthwave-cyan">
                    Targets
                  </legend>
                  {TARGET_PRIORITIES.map((entry) => (
                    <PriorityRow
                      key={entry.key}
                      label={entry.label}
                      value={priorities.targets?.[entry.key] ?? NEUTRAL_PRIORITY}
                      onChange={(value) =>
                        setPriorities({
                          ...priorities,
                          hq: false,
                          targets: { ...priorities.targets, [entry.key]: value }
                        })
                      }
                    />
                  ))}
                </fieldset>
                <Button
                  variant="ghost"
                  size="sm"
                  className="tactical-button text-secondary"
                  onClick={() => setPriorities({ hq: false })}
                >
                  Reset to balanced
                </Button>
              </div>
            </details>
          </div>

          <div className="flex shrink-0 items-center justify-end border-t border-white/10 bg-black/15 px-6 py-4">
            <Button
              className="bg-synthwave-cyan text-synthwave-dark hover:bg-synthwave-cyan/85"
              onClick={() => setOpen(false)}
            >
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
