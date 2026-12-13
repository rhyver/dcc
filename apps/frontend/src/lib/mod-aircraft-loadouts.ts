import type { schemas } from '@dcc/contracts'
import type * as z from 'zod'

type Loadout = z.infer<typeof schemas.dcs.aircraft>['loadouts'][number]

export function modAircraftLoadoutKey({ name, displayName, pylons }: Loadout) {
  return JSON.stringify([name, displayName, pylons.map(({ num, CLSID }) => [num, CLSID])])
}

export function groupModAircraftLoadouts(loadouts: Loadout[]) {
  const groups = new Map<string, { loadout: Loadout; roles: Set<Loadout['task']> }>()
  for (const loadout of loadouts) {
    const key = modAircraftLoadoutKey(loadout)
    const group = groups.get(key)
    if (group) {
      group.roles.add(loadout.task)
    } else {
      groups.set(key, { loadout, roles: new Set([loadout.task]) })
    }
  }
  return groups
}

export function setModAircraftLoadoutRole(
  loadouts: Loadout[],
  key: string,
  task: Loadout['task'],
  checked: boolean
) {
  const matches = (loadout: Loadout) => modAircraftLoadoutKey(loadout) === key
  if (!checked) return loadouts.filter((loadout) => loadout.task !== task || !matches(loadout))
  if (loadouts.some((loadout) => loadout.task === task && matches(loadout))) return loadouts

  const index = loadouts.findIndex(matches)
  const loadout = loadouts[index]
  if (!loadout) return loadouts

  // Insert at the displayed loadout's position without reordering existing role assignments.
  return [...loadouts.slice(0, index), { ...loadout, task }, ...loadouts.slice(index)]
}
