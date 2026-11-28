import { schemas } from '@dcc/contracts'
import { isBuiltinAircraft } from '@dcc/data'
import { app } from 'electron'
import path from 'path'
import * as z from 'zod'

import { appDataRoot } from '../../app-data'
import { scanInstalledModAircraft } from '../../mod-aircraft/scan'
import {
  readModAircraftStore,
  registerModAircraft,
  writeModAircraftStore
} from '../../mod-aircraft/store'
import { ensureDirectory } from '../../utils'
import { pub } from '../orpc'

type ModAircraft = z.infer<typeof schemas.modAircraft>

const modAircraftFile = path.join(appDataRoot, 'mod-aircraft.json')

let loaded: Promise<ModAircraft[]> | undefined

/** Load stored mod aircraft into the shared registry once; mission generation awaits this. */
export function ensureModAircraftLoaded() {
  loaded ??= readModAircraftStore(modAircraftFile).then((aircraft) => {
    registerModAircraft(aircraft)
    return aircraft
  })
  return loaded
}

function getSavedGamesRoot() {
  return path.join(app.getPath('home'), 'Saved Games')
}

async function persist(
  aircraft: ModAircraft[],
  fail: (data: { path: string; message: string }) => Error
) {
  const directory = await ensureDirectory(appDataRoot)
  if (directory.isErr()) throw fail({ path: appDataRoot, message: directory.error.message })

  const sorted = [...aircraft].sort((left, right) =>
    left.definition.display_name.localeCompare(right.definition.display_name)
  )
  const written = await writeModAircraftStore(modAircraftFile, sorted)
  if (written.isErr()) throw fail({ path: modAircraftFile, message: written.error.message })

  registerModAircraft(sorted)
  loaded = Promise.resolve(sorted)
  return sorted
}

const list = pub.modAircraft.list.handler(async () => ensureModAircraftLoaded())

const scan = pub.modAircraft.scan.handler(async () => {
  const imported = new Set((await ensureModAircraftLoaded()).map((entry) => entry.definition.name))
  const result = await scanInstalledModAircraft(getSavedGamesRoot())

  return {
    searchedFolders: result.searchedFolders,
    candidates: result.aircraft.map((aircraft) => ({
      name: aircraft.name,
      displayName: aircraft.draft.display_name,
      source: aircraft.source,
      status: isBuiltinAircraft(aircraft.name)
        ? ('builtin' as const)
        : imported.has(aircraft.name)
          ? ('imported' as const)
          : ('new' as const),
      draft: aircraft.draft,
      payloadCount: aircraft.payloadCount,
      warnings: aircraft.warnings
    }))
  }
})

const save = pub.modAircraft.save.handler(async ({ input, errors }) => {
  if (isBuiltinAircraft(input.definition.name)) {
    throw errors.FAILED_TO_WRITE_FILE({
      data: {
        path: modAircraftFile,
        message: `${input.definition.name} is already supported by DCC and cannot be replaced.`
      }
    })
  }

  const current = await ensureModAircraftLoaded()
  const existing = current.find((entry) => entry.definition.name === input.definition.name)
  const entry: ModAircraft = {
    definition: { ...input.definition, isMod: true },
    source: input.source ?? existing?.source,
    importedAt: existing?.importedAt ?? new Date().toISOString()
  }

  return persist([...current.filter((aircraft) => aircraft !== existing), entry], (data) =>
    errors.FAILED_TO_WRITE_FILE({ data })
  )
})

const remove = pub.modAircraft.delete.handler(async ({ input, errors }) => {
  const current = await ensureModAircraftLoaded()
  return persist(
    current.filter((entry) => entry.definition.name !== input.name),
    (data) => errors.FAILED_TO_WRITE_FILE({ data })
  )
})

const reimport = pub.modAircraft.reimport.handler(async ({ input, errors }) => {
  const current = await ensureModAircraftLoaded()
  const existing = current.find((entry) => entry.definition.name === input.name)
  if (!existing) {
    throw errors.NOT_FOUND({ data: { message: 'Mod aircraft not imported', path: input.name } })
  }

  const scanned = (await scanInstalledModAircraft(getSavedGamesRoot())).aircraft.find(
    (aircraft) => aircraft.name === input.name
  )
  if (!scanned) {
    throw errors.NOT_FOUND({
      data: { message: 'The mod for this aircraft is no longer installed in DCS', path: input.name }
    })
  }

  // Loadouts come from DCS again; everything the user edited in DCC is kept.
  const updated: ModAircraft = {
    ...existing,
    source: scanned.source,
    definition: {
      ...existing.definition,
      loadouts: scanned.draft.loadouts,
      requiredModule: scanned.draft.requiredModule ?? existing.definition.requiredModule,
      availableTasks: [
        ...new Set([...existing.definition.availableTasks, ...scanned.draft.availableTasks])
      ]
    }
  }

  return persist(
    current.map((entry) => (entry === existing ? updated : entry)),
    (data) => errors.FAILED_TO_WRITE_FILE({ data })
  )
})

export const modAircraft = {
  list,
  scan,
  save,
  delete: remove,
  reimport
}
