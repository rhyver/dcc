import { schemas } from '@dcc/contracts'
import { AlertTriangle, Check, ChevronDown, Plane, RefreshCw, Trash2 } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useMemo, useState } from 'react'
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
import {
  groupModAircraftLoadouts,
  modAircraftLoadoutKey,
  setModAircraftLoadoutRole
} from '@/lib/mod-aircraft-loadouts'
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
  /** Scan DCS again and return what it now has for this aircraft. */
  onReloadLoadouts: () => Promise<ReloadedAircraft>
}

export type ReloadedAircraft = {
  draft: AircraftDefinition
  warnings: string[]
  payloadCount: number
}

type ReloadStatus =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'done'; payloadCount: number }
  | { state: 'error'; message: string }

const inputClassName =
  'h-9 w-full rounded-md border border-synthwave-purple/45 bg-synthwave-dark/80 px-3 text-sm text-white outline-none transition focus:border-synthwave-cyan focus:ring-2 focus:ring-synthwave-cyan/15'

const labelClassName = 'text-[0.65rem] uppercase tracking-[0.18em] text-synthwave-cyan/75'
const loadoutRoles = ['default', ...schemas.task.options] as const

function roleLabel(task: Loadout['task']) {
  return task === 'default' ? 'Default' : task
}

const performanceFields = [
  { key: 'max_speed', label: 'Max speed (km/h)' },
  { key: 'cruiseSpeed', label: 'Cruise speed (m/s)' },
  { key: 'max_height', label: 'Ceiling (m)' },
  { key: 'cruiseAltitude', label: 'Cruise altitude (m)' },
  { key: 'max_fuel', label: 'Internal fuel (kg)' },
  { key: 'chaff', label: 'Chaff' },
  { key: 'flare', label: 'Flares' }
] as const

/** Supply a fallback when no loadout is assigned to Default. */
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
  warnings: initialWarnings = [],
  saving,
  error,
  onCancel,
  onSave,
  onReloadLoadouts
}: ModAircraftEditorProps) {
  const [definition, setDefinition] = useState(initialDefinition)
  const [warnings, setWarnings] = useState(initialWarnings)
  const [reloadStatus, setReloadStatus] = useState<ReloadStatus>({ state: 'idle' })
  const loadoutGroups = useMemo(
    () => Array.from(groupModAircraftLoadouts(definition.loadouts)),
    [definition.loadouts]
  )

  const update = <K extends keyof AircraftDefinition>(key: K, value: AircraftDefinition[K]) =>
    setDefinition((current) => ({ ...current, [key]: value }))

  const toggleTask = (task: Task) =>
    update(
      'availableTasks',
      definition.availableTasks.includes(task)
        ? definition.availableTasks.filter((entry) => entry !== task)
        : [...definition.availableTasks, task]
    )

  const updateLoadoutRole = (key: string, task: Loadout['task'], checked: boolean) =>
    setDefinition((current) => ({
      ...current,
      loadouts: setModAircraftLoadoutRole(current.loadouts, key, task, checked)
    }))

  const removeLoadout = (key: string) =>
    setDefinition((current) => ({
      ...current,
      loadouts: current.loadouts.filter((loadout) => modAircraftLoadoutKey(loadout) !== key)
    }))

  // Same merge as Re-import on the list: loadouts come from DCS, everything else edited here stays.
  const reloadLoadouts = async () => {
    setReloadStatus({ state: 'loading' })
    try {
      const reloaded = await onReloadLoadouts()
      setDefinition((current) => ({
        ...current,
        loadouts: reloaded.draft.loadouts,
        requiredModule: reloaded.draft.requiredModule ?? current.requiredModule,
        availableTasks: [...new Set([...current.availableTasks, ...reloaded.draft.availableTasks])]
      }))
      if (mode === 'add') setWarnings(reloaded.warnings)
      setReloadStatus({ state: 'done', payloadCount: reloaded.payloadCount })
    } catch (reloadError) {
      setReloadStatus({
        state: 'error',
        message:
          reloadError instanceof Error && reloadError.message
            ? reloadError.message
            : 'Reading the loadouts from DCS failed.'
      })
    }
  }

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
                <div className="mb-1 flex items-center justify-between gap-3">
                  <div className={labelClassName}>Loadouts</div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={reloadStatus.state === 'loading'}
                    onClick={() => void reloadLoadouts()}
                    title="Read this aircraft's loadouts from DCS again"
                    className="border-synthwave-cyan/50 bg-transparent text-synthwave-cyan hover:bg-synthwave-cyan/10 hover:text-white"
                  >
                    <RefreshCw className={cn(reloadStatus.state === 'loading' && 'animate-spin')} />
                    {reloadStatus.state === 'loading' ? 'Reading DCS...' : 'Reload from DCS'}
                  </Button>
                </div>
                {reloadStatus.state === 'done' ? (
                  <p
                    className={cn(
                      'mb-2 text-xs',
                      reloadStatus.payloadCount > 0 ? 'text-synthwave-cyan' : 'text-amber-200'
                    )}
                  >
                    {reloadStatus.payloadCount > 0
                      ? `Found ${reloadStatus.payloadCount} loadout${reloadStatus.payloadCount === 1 ? '' : 's'} in DCS.`
                      : 'Still no loadouts in DCS for this aircraft. Check that you saved the payload in the Mission Editor.'}
                  </p>
                ) : reloadStatus.state === 'error' ? (
                  <p className="mb-2 text-xs text-red-300">{reloadStatus.message}</p>
                ) : null}
                <p className="mb-2 text-[0.7rem] text-synthwave-light/45">
                  Assign one or more roles to each loadout. DCC uses the first matching loadout,
                  then falls back to Default.
                </p>
                <AddLoadoutSteps definition={definition} />
                {definition.loadouts.length === 0 ? (
                  <div className="rounded border border-dashed border-synthwave-purple/40 p-4 text-center text-xs text-synthwave-light/45">
                    No loadouts. The aircraft will fly with an empty default loadout.
                  </div>
                ) : (
                  <div className="grid gap-1.5">
                    {loadoutGroups.map(([key, { loadout, roles }]) => (
                      <div
                        key={key}
                        className="flex items-center gap-2 rounded border border-synthwave-purple/30 bg-synthwave-dark/45 px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm text-white">{loadout.displayName}</div>
                          <div className="text-[0.6rem] text-synthwave-light/40">
                            {loadout.pylons.length} stations loaded
                          </div>
                        </div>
                        <LoadoutRoleMenu
                          name={loadout.displayName}
                          roles={roles}
                          onRoleChange={(task, checked) => updateLoadoutRole(key, task, checked)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${loadout.displayName}`}
                          onClick={() => removeLoadout(key)}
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

/** DCC can't build loadouts itself; it reads the ones saved in the DCS Mission Editor. */
function AddLoadoutSteps({ definition }: { definition: AircraftDefinition }) {
  const hasLoadouts = definition.loadouts.some((loadout) => loadout.pylons.length > 0)
  return (
    <details
      open={!hasLoadouts}
      className="mb-3 rounded border border-synthwave-cyan/30 bg-synthwave-cyan/5 p-3"
    >
      <summary className="cursor-pointer text-xs uppercase tracking-[0.18em] text-synthwave-cyan/75">
        How to add a loadout
      </summary>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs text-synthwave-light/70">
        <li>
          Start DCS and open the <span className="text-white">Mission Editor</span>. Create a new
          mission on any map and place a {definition.display_name || definition.name} group.
        </li>
        <li>
          Set the group&apos;s <span className="text-white">Task</span> to the role the loadout is
          for, for example CAP or CAS. DCS saves the loadout under that task. You can change the
          role here in DCC later.
        </li>
        <li>
          Open the group&apos;s <span className="text-white">Payload</span> tab, pick the weapons,
          give the payload a name and save it. DCS writes it to{' '}
          <span className="break-all font-mono text-synthwave-light/55">
            Saved Games\DCS\MissionEditor\UnitPayloads\{definition.name}.lua
          </span>
          . Repeat for each role. You don&apos;t need to save the mission.
        </li>
        <li>
          Back in DCC, click <span className="text-white">Reload from DCS</span> above.
        </li>
      </ol>
    </details>
  )
}

function LoadoutRoleMenu({
  name,
  roles,
  onRoleChange
}: {
  name: string
  roles: ReadonlySet<Loadout['task']>
  onRoleChange: (task: Loadout['task'], checked: boolean) => void
}) {
  const summary = loadoutRoles
    .filter((role) => roles.has(role))
    .map(roleLabel)
    .join(', ')

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={`Roles for ${name}: ${summary}`}
          title={summary}
          className="w-44 max-w-[48%] justify-between border-synthwave-purple/45 bg-synthwave-dark/80 text-left text-xs text-white hover:border-synthwave-cyan/55 hover:bg-synthwave-dark focus-visible:ring-synthwave-cyan/20 data-[state=open]:border-synthwave-cyan/55"
        >
          <span className="truncate">{summary}</span>
          <ChevronDown className="size-3.5 text-synthwave-light/60" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="synthwave-scrollbar z-[60] max-h-[min(19rem,var(--radix-dropdown-menu-content-available-height))] w-52 max-w-[var(--radix-dropdown-menu-content-available-width)] overflow-y-auto rounded-md border border-synthwave-purple/60 bg-synthwave-panel p-1 text-synthwave-light shadow-xl"
        >
          {loadoutRoles.map((task) => (
            <DropdownMenu.CheckboxItem
              key={task}
              checked={roles.has(task)}
              disabled={roles.size === 1 && roles.has(task)}
              onCheckedChange={(checked) => onRoleChange(task, checked)}
              onSelect={(event) => event.preventDefault()}
              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs outline-none data-[disabled]:cursor-default data-[highlighted]:bg-synthwave-cyan/15 data-[highlighted]:text-white"
            >
              <span className="flex size-4 shrink-0 items-center justify-center rounded-sm border border-synthwave-cyan/35 text-synthwave-cyan">
                <DropdownMenu.ItemIndicator>
                  <Check className="size-3" />
                </DropdownMenu.ItemIndicator>
              </span>
              {roleLabel(task)}
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
