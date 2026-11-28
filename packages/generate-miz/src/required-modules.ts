import { schemas } from '@dcc/contracts'
import { getAircraftDefinition } from '@dcc/data'
import * as z from 'zod'

type Mission = z.infer<typeof schemas.dcs.mission>

/**
 * List the DCS plugins of every mod aircraft in the mission, so DCS names the missing mod
 * when loading instead of silently dropping its units.
 */
export function addRequiredModules(mission: Mission) {
  const modules = new Set<string>()
  for (const side of Object.values(mission.coalition)) {
    for (const country of side?.country ?? []) {
      for (const category of [country.plane, country.helicopter]) {
        for (const group of category?.group ?? []) {
          for (const unit of group.units) {
            const requiredModule = getAircraftDefinition(unit.type)?.requiredModule
            if (requiredModule) modules.add(requiredModule)
          }
        }
      }
    }
  }

  if (modules.size === 0) return
  mission.requiredModules = {
    ...mission.requiredModules,
    ...Object.fromEntries([...modules].sort().map((module) => [module, module]))
  }
}
