import { schemas } from '@dcc/contracts'
import * as z from 'zod'

import * as builtinAircraft from './aircrafts'

type AircraftDefinition = z.infer<typeof schemas.dcs.aircraft>

const builtinDefinitions: AircraftDefinition[] = Object.values(builtinAircraft)
const builtinNames = new Set<string>(builtinDefinitions.map((definition) => definition.name))

let definitions: AircraftDefinition[] = builtinDefinitions
let definitionsByName = new Map(definitions.map((definition) => [definition.name, definition]))

/**
 * Replace the set of user-imported mod aircraft. Built-in definitions always win, so a user
 * import can never change how a curated aircraft behaves.
 */
export function setUserModAircraft(modDefinitions: readonly AircraftDefinition[]) {
  const mods = modDefinitions
    .filter((definition) => !builtinNames.has(definition.name))
    .map((definition) => ({ ...definition, isMod: true }))
  definitions = [...builtinDefinitions, ...mods]
  definitionsByName = new Map(definitions.map((definition) => [definition.name, definition]))
}

/** Built-in aircraft plus all registered user mod aircraft. */
export function getAircraftDefinitions(): readonly AircraftDefinition[] {
  return definitions
}

export function getAircraftDefinition(name: string): AircraftDefinition | undefined {
  return definitionsByName.get(name)
}

export function isBuiltinAircraft(name: string) {
  return builtinNames.has(name)
}
