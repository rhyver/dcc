import * as z from 'zod'

import { dcs } from '../dcs'

export const modAircraftSource = z.object({
  /** Folder name below Saved Games/<DCS>/Mods/aircraft */
  modFolder: z.string(),
  modPath: z.string(),
  /** First argument of declare_plugin() in the mod's entry.lua, used for requiredModules */
  pluginId: z.string().optional(),
  modDisplayName: z.string().optional()
})

export const modAircraft = z.object({
  definition: dcs.aircraft,
  source: modAircraftSource.optional(),
  importedAt: z.string()
})

export const modAircraftCandidate = z.object({
  name: z.string(),
  displayName: z.string(),
  source: modAircraftSource,
  status: z.enum(['new', 'imported', 'builtin']),
  draft: dcs.aircraft,
  payloadCount: z.number(),
  warnings: z.array(z.string())
})

export const modAircraftScanResult = z.object({
  searchedFolders: z.array(z.string()),
  candidates: z.array(modAircraftCandidate)
})
