import { schemas } from '@dcc/contracts'
import { AlertTriangle, Plane, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type * as z from 'zod'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

type AircraftDefinition = z.infer<typeof schemas.dcs.aircraft>
type Loadout = AircraftDefinition['loadouts'][number]
type Task = z.infer<typeof schemas.task>

type ModAircraftEditorProps = {
  mode: 'add' | 'edit'
  definition: AircraftDefinition
  warnings?: string[]
  saving: boolean
  error?: string | null
  onCancel: () => void
  onSave: (definition: AircraftDefinition) => void
}

const inputClassName =
  'h-9 w-full rounded-md border border-synthwave-purple/45 bg-synthwave-dark/80 px-3 text-sm text-white outline-none transition focus:border-synthwave-cyan focus:ring-2 focus:ring-synthwave-cyan/15'

const labelClassName = 'text-[0.65rem] uppercase tracking-[0.18em] text-synthwave-cyan/75'

const performanceFields = [
  { key: 'max_speed', label: 'Max speed (km/h)' },
  { key: 'cruiseSpeed', label: 'Cruise speed (m/s)' },
  { key: 'max_height', label: 'Ceiling (m)' },
  { key: 'cruiseAltitude', label: 'Cruise altitude (m)' },
  { key: 'max_fuel', label: 'Internal fuel (kg)' },
  { key: 'chaff', label: 'Chaff' },
  { key: 'flare', label: 'Flares' }
] as const

/** Keep a single default loadout first; DCC falls back to it for tasks without a loadout. */
function normalizeLoadouts(loadouts: Loadout[]) {
  if (loadouts.some((loadout) => loadout.task === 'default')) return loadouts
  return [
    { task: 'default' as const, name: 'default', displayName: 'Default', pylons: [] },
    ...loadouts
  ]
}

export function ModAircraftEditor({
  mode,
  definition: initialDefinition,
  warnings = [],
  saving,
  error,
  onCancel,
  onSave
}: ModAircraftEditorProps) {
  const [definition, setDefinition] = useState(initialDefinition)

  const update = <K extends keyof AircraftDefinition>(key: K, value: AircraftDefinition[K]) =>
    setDefinition((current) => ({ ...current, [key]: value }))

  const toggleTask = (task: Task) =>
    update(
      'availableTasks',
      definition.availableTasks.includes(task)
        ? definition.availableTasks.filter((entry) => entry !== task)
        : [...definition.availableTasks, task]
    )

  const updateLoadout = (index: number, task: Loadout['task']) =>
    update(
      'loadouts',
      definition.loadouts.map((loadout, position) =>
        position === index ? { ...loadout, task } : loadout
      )
    )

  const removeLoadout = (index: number) =>
    update(
      'loadouts',
      definition.loadouts.filter((_, position) => position !== index)
    )

  const canSave =
    definition.display_name.trim().length > 0 && definition.availableTasks.length > 0 && !saving

  const save = () =>
    onSave({
      ...definition,
      display_name: definition.display_name.trim(),
      loadouts: normalizeLoadouts(definition.loadouts)
    })

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="top-[calc(50%+1.25rem)] flex h-[min(860px,calc(100vh-5rem))] max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden border-synthwave-pink/45 bg-[#090011] p-0 text-synthwave-light shadow-[0_0_80px_rgba(255,0,170,0.22)] sm:max-w-[calc(100vw-3rem)] xl:max-w-5xl">
        <DialogHeader className="shrink-0 border-b border-synthwave-purple/30 bg-synthwave-purple/8 px-6 py-5 pr-14">
          <div className="mb-1 flex items-center gap-2 text-[0.65rem] uppercase tracking-[0.22em] text-synthwave-pink">
            <Plane className="h-3.5 w-3.5" />
            {mode === 'add' ? 'Add mod aircraft' : 'Edit mod aircraft'}
          </div>
          <DialogTitle className="retro-font text-2xl tracking-wide text-white">
            {definition.display_name || definition.name}
          </DialogTitle>
          <DialogDescription className="font-mono text-xs text-synthwave-light/45">
            DCS type: {definition.name}
          </DialogDescription>
        </DialogHeader>

        <div className="synthwave-scrollbar min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {warnings.length > 0 ? (
            <div className="mb-5 space-y-1 rounded-md border border-amber-400/40 bg-amber-400/8 p-3 text-xs text-amber-200">
              {warnings.map((warning) => (
                <div key={warning} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {warning}
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
            <section className="grid content-start gap-4">
              <label className="grid gap-1.5">
                <span className={labelClassName}>Name in DCC</span>
                <input
                  value={definition.display_name}
                  onChange={(event) => update('display_name', event.target.value)}
                  className={inputClassName}
                />
              </label>

              <label className="grid gap-1.5">
                <span className={labelClassName}>Era</span>
                <select
                  value={definition.era}
                  onChange={(event) =>
                    update('era', event.target.value as AircraftDefinition['era'])
                  }
                  className={inputClassName}
                >
                  {schemas.era.options.map((era) => (
                    <option key={era} value={era}>
                      {era}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-2">
                {(
                  [
                    ['controllable', 'Player can fly it (has a cockpit)'],
                    ['isHelicopter', 'Helicopter'],
                    ['carrierCapable', 'Can operate from carriers']
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-3 rounded border border-synthwave-purple/35 bg-synthwave-dark/50 p-2.5 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={definition[key] === true}
                      onChange={(event) => update(key, event.target.checked)}
                      className="h-4 w-4 accent-cyan-400"
                    />
                    {label}
                  </label>
                ))}
              </div>

              <details className="rounded border border-synthwave-purple/35 bg-synthwave-dark/40 p-3">
                <summary className="cursor-pointer text-xs uppercase tracking-[0.18em] text-synthwave-cyan/75">
                  Performance values
                </summary>
                <p className="mt-2 text-[0.7rem] text-synthwave-light/45">
                  Read from the mod where possible. AI flight planning uses these values.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {performanceFields.map((field) => (
                    <label key={field.key} className="grid gap-1">
                      <span className="text-[0.62rem] text-synthwave-light/55">{field.label}</span>
                      <input
                        type="number"
                        min={0}
                        value={definition[field.key]}
                        onChange={(event) => {
                          const value = Number(event.target.value)
                          if (Number.isFinite(value) && value >= 0) update(field.key, value)
                        }}
                        className={inputClassName}
                      />
                    </label>
                  ))}
                </div>
              </details>
            </section>

            <section className="grid content-start gap-5">
              <div>
                <div className={cn(labelClassName, 'mb-2')}>Mission roles</div>
                <div className="flex flex-wrap gap-1.5">
                  {schemas.task.options.map((task) => {
                    const selected = definition.availableTasks.includes(task)
                    return (
                      <button
                        key={task}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleTask(task)}
                        className={cn(
                          'rounded border px-2 py-1 text-[0.65rem] uppercase tracking-wide transition',
                          selected
                            ? 'border-synthwave-pink/70 bg-synthwave-pink/12 text-synthwave-pink'
                            : 'border-synthwave-purple/35 text-synthwave-light/45 hover:border-synthwave-cyan/65'
                        )}
                      >
                        {task}
                      </button>
                    )
                  })}
                </div>
                {definition.availableTasks.length === 0 ? (
                  <p className="mt-2 text-xs text-amber-200">Select at least one role.</p>
                ) : null}
              </div>

              <div>
                <div className={cn(labelClassName, 'mb-1')}>Loadouts</div>
                <p className="mb-2 text-[0.7rem] text-synthwave-light/45">
                  DCC uses the first loadout listed for a role, and the default loadout for roles
                  without one. To add loadouts, build them in the DCS Mission Editor and use
                  Re-import.
                </p>
                {definition.loadouts.length === 0 ? (
                  <div className="rounded border border-dashed border-synthwave-purple/40 p-4 text-center text-xs text-synthwave-light/45">
                    No loadouts. The aircraft will fly with an empty default loadout.
                  </div>
                ) : (
                  <div className="grid gap-1.5">
                    {definition.loadouts.map((loadout, index) => (
                      <div
                        key={`${loadout.task}-${loadout.name}-${index}`}
                        className="flex items-center gap-2 rounded border border-synthwave-purple/30 bg-synthwave-dark/45 px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm text-white">{loadout.displayName}</div>
                          <div className="text-[0.6rem] text-synthwave-light/40">
                            {loadout.pylons.length} stations loaded
                          </div>
                        </div>
                        <select
                          aria-label={`Role for ${loadout.displayName}`}
                          value={loadout.task}
                          onChange={(event) =>
                            updateLoadout(index, event.target.value as Loadout['task'])
                          }
                          className={cn(inputClassName, 'h-8 w-44 text-xs')}
                        >
                          <option value="default">Default</option>
                          {schemas.task.options.map((task) => (
                            <option key={task} value={task}>
                              {task}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${loadout.displayName}`}
                          onClick={() => removeLoadout(index)}
                          className="text-synthwave-light/50 hover:text-synthwave-pink"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>

        <DialogFooter className="shrink-0 items-center border-t border-synthwave-purple/30 bg-black/25 px-6 py-4">
          {error ? <span className="mr-auto text-xs text-red-300">{error}</span> : null}
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className="border-synthwave-purple/55 bg-transparent text-synthwave-light hover:border-synthwave-cyan hover:bg-synthwave-cyan/8 hover:text-white"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={save}
            disabled={!canSave}
            className="bg-synthwave-pink text-white hover:bg-synthwave-pink/85"
          >
            {mode === 'add' ? 'Add aircraft' : 'Save changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
