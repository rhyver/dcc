import { schemas } from '@dcc/contracts'
import { AlertTriangle, ArrowLeft, Bot, Gamepad2, Plus, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import type * as z from 'zod'

import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { applyModAircraft, type ModAircraftEntry } from '@/lib/mod-aircraft'
import { groupModAircraftLoadouts } from '@/lib/mod-aircraft-loadouts'
import { coreClient, type CoreOutputs } from '@/lib/orpc'
import { cn } from '@/lib/utils'

import { ModAircraftEditor } from './mod-aircraft-editor'

type AircraftDefinition = z.infer<typeof schemas.dcs.aircraft>
type ScanResult = CoreOutputs['modAircraft']['scan']
type Candidate = ScanResult['candidates'][number]

type EditorState = { mode: 'add'; candidate: Candidate } | { mode: 'edit'; entry: ModAircraftEntry }

function getErrorMessage(error: unknown, fallback: string) {
  if (error != null && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: { message?: unknown } }).data
    if (typeof data?.message === 'string') return data.message
  }
  return fallback
}

function AircraftBadges({ definition }: { definition: AircraftDefinition }) {
  const equippedLoadouts = definition.loadouts.filter((loadout) => loadout.pylons.length > 0)
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      <span className="inline-flex items-center gap-1 rounded bg-synthwave-purple/18 px-1.5 py-0.5 text-[0.58rem] text-synthwave-light/55">
        {definition.controllable ? (
          <Gamepad2 className="h-2.5 w-2.5" />
        ) : (
          <Bot className="h-2.5 w-2.5" />
        )}
        {definition.controllable ? 'PLAYER' : 'AI'}
      </span>
      <span className="rounded bg-synthwave-purple/18 px-1.5 py-0.5 text-[0.58rem] text-synthwave-light/55">
        {definition.isHelicopter ? 'HELICOPTER' : 'FIXED WING'}
      </span>
      <span className="rounded bg-synthwave-purple/18 px-1.5 py-0.5 text-[0.58rem] text-synthwave-light/55">
        {definition.availableTasks.length} ROLES
      </span>
      <span className="rounded bg-synthwave-purple/18 px-1.5 py-0.5 text-[0.58rem] text-synthwave-light/55">
        {groupModAircraftLoadouts(equippedLoadouts).size} LOADOUTS
      </span>
    </div>
  )
}

export function ModAircraft() {
  const navigate = useNavigate()
  const [entries, setEntries] = useState<ModAircraftEntry[]>([])
  const [scan, setScan] = useState<ScanResult | null>(null)
  const [scanning, setScanning] = useState(true)
  const [busyName, setBusyName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const updateEntries = (next: ModAircraftEntry[]) => {
    setEntries(next)
    applyModAircraft(next)
  }

  const scanInstalledMods = useCallback(
    () =>
      coreClient.modAircraft
        .scan()
        .then(setScan)
        .catch((scanError) =>
          setError(getErrorMessage(scanError, 'Scanning the DCS mods folder failed.'))
        )
        .finally(() => setScanning(false)),
    []
  )

  const runScan = () => {
    setScanning(true)
    setError(null)
    void scanInstalledMods()
  }

  useEffect(() => {
    let cancelled = false
    coreClient.modAircraft
      .list()
      .then((list) => {
        if (!cancelled) setEntries(list)
      })
      .catch((listError) => setError(getErrorMessage(listError, 'Loading mod aircraft failed.')))
    void scanInstalledMods()
    return () => {
      cancelled = true
    }
  }, [scanInstalledMods])

  const importedNames = new Set(entries.map((entry) => entry.definition.name))

  const save = async (definition: AircraftDefinition) => {
    if (!editor) return
    setSaving(true)
    setEditorError(null)
    try {
      const source = editor.mode === 'add' ? editor.candidate.source : editor.entry.source
      updateEntries(await coreClient.modAircraft.save({ definition, source }))
      setEditor(null)
    } catch (saveError) {
      setEditorError(getErrorMessage(saveError, 'Saving the aircraft failed.'))
    } finally {
      setSaving(false)
    }
  }

  const reimport = async (name: string) => {
    setBusyName(name)
    setError(null)
    try {
      updateEntries(await coreClient.modAircraft.reimport({ name }))
    } catch (reimportError) {
      setError(getErrorMessage(reimportError, 'Re-importing loadouts failed.'))
    } finally {
      setBusyName(null)
    }
  }

  /** Used by the editor dialog; nothing is saved until the user clicks Save there. */
  const reloadLoadouts = async (name: string) => {
    let result: ScanResult
    try {
      result = await coreClient.modAircraft.scan()
    } catch (scanError) {
      throw new Error(getErrorMessage(scanError, 'Scanning the DCS mods folder failed.'))
    }
    setScan(result)
    const candidate = result.candidates.find((entry) => entry.name === name)
    if (!candidate) throw new Error('The mod for this aircraft is no longer installed in DCS.')
    return candidate
  }

  const remove = async (entry: ModAircraftEntry) => {
    const confirmed = window.confirm(
      `Remove ${entry.definition.display_name} from DCC? Factions and campaigns that use it will no longer be able to plan flights for it.`
    )
    if (!confirmed) return
    setBusyName(entry.definition.name)
    setError(null)
    try {
      updateEntries(await coreClient.modAircraft.delete({ name: entry.definition.name }))
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Removing the aircraft failed.'))
    } finally {
      setBusyName(null)
    }
  }

  const installedNames = new Set(scan?.candidates.map((candidate) => candidate.name))

  return (
    <div className="relative h-full w-full overflow-hidden bg-synthwave-dark text-white">
      <div className="absolute bottom-0 left-0 right-0 h-[40vh] bg-linear-to-t from-synthwave-pink via-synthwave-purple to-transparent opacity-30" />
      <div
        className="absolute inset-0 z-0 bg-cover bg-center opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--synthwave-pink) 1px, transparent 1px), linear-gradient(to bottom, var(--synthwave-pink) 1px, transparent 1px)',
          backgroundSize: '40px 40px'
        }}
      />

      <div className="relative z-10 flex h-full w-full items-start justify-center p-4 sm:p-6">
        <div className="flex h-full w-full max-w-4xl flex-col rounded-lg border border-synthwave-pink/30 bg-black/50 p-8 backdrop-blur-sm">
          <div className="mb-2 flex shrink-0 items-center justify-between">
            <h2 className="retro-font text-3xl text-synthwave-cyan">MOD AIRCRAFT</h2>
            <Button
              variant="ghost"
              onClick={() => navigate('/settings')}
              className="text-synthwave-pink hover:text-white"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Settings
            </Button>
          </div>
          <p className="mb-6 shrink-0 text-sm text-gray-400">
            Use aircraft from community mods installed in DCS. DCC reads the aircraft and its
            loadouts from the mod, including loadouts you saved in the DCS Mission Editor. Added
            aircraft can be selected when creating or customizing a faction.
          </p>

          {error ? (
            <div className="mb-4 flex shrink-0 gap-2 rounded border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          ) : null}

          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-8 pr-4">
              <section>
                <h3 className="mb-3 text-sm font-medium uppercase tracking-[0.18em] text-gray-300">
                  Added to DCC
                </h3>
                {entries.length === 0 ? (
                  <div className="rounded border border-dashed border-gray-700 p-5 text-center text-sm text-gray-500">
                    No mod aircraft added yet. Pick one from the installed mods below.
                  </div>
                ) : (
                  <div className="grid gap-2">
                    {entries.map((entry) => {
                      const missing = scan != null && !installedNames.has(entry.definition.name)
                      const busy = busyName === entry.definition.name
                      return (
                        <div
                          key={entry.definition.name}
                          className="flex items-center gap-3 rounded border border-synthwave-purple/30 bg-synthwave-dark/55 p-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium text-white">
                                {entry.definition.display_name}
                              </span>
                              <span className="truncate font-mono text-[0.6rem] text-synthwave-light/35">
                                {entry.definition.name}
                              </span>
                            </div>
                            <AircraftBadges definition={entry.definition} />
                            {missing ? (
                              <div className="mt-1.5 flex items-center gap-1 text-[0.7rem] text-amber-200">
                                <AlertTriangle className="h-3 w-3" />
                                Mod not found in your DCS Saved Games folder. Missions using it will
                                not load in DCS until the mod is installed.
                              </div>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                setEditorError(null)
                                setEditor({ mode: 'edit', entry })
                              }}
                              className="border-synthwave-purple/55 bg-transparent text-synthwave-light hover:border-synthwave-cyan hover:text-white"
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || missing}
                              title="Read the loadouts from DCS again"
                              onClick={() => void reimport(entry.definition.name)}
                              className="border-synthwave-purple/55 bg-transparent text-synthwave-light hover:border-synthwave-cyan hover:text-white"
                            >
                              <RefreshCw className={cn(busy && 'animate-spin')} />
                              Re-import
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => void remove(entry)}
                              className="text-synthwave-light/60 hover:text-synthwave-pink"
                            >
                              Remove
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              <section>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-medium uppercase tracking-[0.18em] text-gray-300">
                    Installed in DCS
                  </h3>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={scanning}
                    onClick={runScan}
                    className="border-synthwave-cyan/50 bg-transparent text-synthwave-cyan hover:bg-synthwave-cyan/10 hover:text-white"
                  >
                    {scanning ? <RefreshCw className="animate-spin" /> : <Search />}
                    {scanning ? 'Scanning...' : 'Scan again'}
                  </Button>
                </div>

                {scan == null ? (
                  <div className="text-sm text-gray-500">Scanning your DCS mods folder...</div>
                ) : scan.candidates.length === 0 ? (
                  <div className="rounded border border-dashed border-gray-700 p-5 text-sm text-gray-500">
                    No aircraft mods found. DCC looks in{' '}
                    <span className="font-mono text-gray-400">Saved Games\DCS*\Mods\aircraft</span>.
                    Install the mod in DCS first, then scan again.
                  </div>
                ) : (
                  <div className="grid gap-2">
                    {scan.candidates.map((candidate) => {
                      const status = importedNames.has(candidate.name)
                        ? 'imported'
                        : candidate.status
                      return (
                        <div
                          key={candidate.name}
                          className="flex items-center gap-3 rounded border border-gray-800 bg-gray-900/70 p-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm text-white">
                                {candidate.displayName}
                              </span>
                              <span className="truncate font-mono text-[0.6rem] text-gray-500">
                                {candidate.name}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[0.7rem] text-gray-500">
                              Mod: {candidate.source.modDisplayName ?? candidate.source.modFolder}
                              {' · '}
                              {candidate.payloadCount === 0
                                ? 'no loadouts found'
                                : `${candidate.payloadCount} loadouts found`}
                            </div>
                          </div>
                          {status === 'new' ? (
                            <Button
                              size="sm"
                              onClick={() => {
                                setEditorError(null)
                                setEditor({ mode: 'add', candidate })
                              }}
                              className="bg-synthwave-pink text-white hover:bg-synthwave-pink/85"
                            >
                              <Plus />
                              Add
                            </Button>
                          ) : (
                            <span className="shrink-0 rounded border border-gray-700 px-2 py-1 text-[0.65rem] uppercase tracking-wider text-gray-400">
                              {status === 'imported' ? 'Added' : 'Built into DCC'}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            </div>
          </ScrollArea>
        </div>
      </div>

      {editor ? (
        <ModAircraftEditor
          key={editor.mode === 'add' ? editor.candidate.name : editor.entry.definition.name}
          mode={editor.mode}
          definition={editor.mode === 'add' ? editor.candidate.draft : editor.entry.definition}
          warnings={editor.mode === 'add' ? editor.candidate.warnings : []}
          saving={saving}
          error={editorError}
          onCancel={() => setEditor(null)}
          onSave={(definition) => void save(definition)}
          onReloadLoadouts={() =>
            reloadLoadouts(
              editor.mode === 'add' ? editor.candidate.name : editor.entry.definition.name
            )
          }
        />
      ) : null}
    </div>
  )
}
