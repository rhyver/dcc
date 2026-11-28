import { schemas } from '@dcc/contracts'
import * as z from 'zod'

import * as builtinAircraft from './aircrafts'

type AircraftDefinition = z.infer<typeof schemas.dcs.aircraft>
type Campaign = z.infer<typeof schemas.campaign.campaign>

const builtinDefinitions: AircraftDefinition[] = Object.values(builtinAircraft)
const builtinNames = new Set<string>(builtinDefinitions.map((definition) => definition.name))

let userMods: AircraftDefinition[] = []
let campaignMods: AircraftDefinition[] = []
let definitions: AircraftDefinition[] = builtinDefinitions
let definitionsByName = new Map(definitions.map((definition) => [definition.name, definition]))

function asMods(modDefinitions: readonly AircraftDefinition[]) {
  return modDefinitions
    .filter((definition) => !builtinNames.has(definition.name))
    .map((definition) => ({ ...definition, isMod: true }))
}

function rebuild() {
  const userNames = new Set(userMods.map((definition) => definition.name))
  definitions = [
    ...builtinDefinitions,
    ...userMods,
    ...campaignMods.filter((definition) => !userNames.has(definition.name))
  ]
  definitionsByName = new Map(definitions.map((definition) => [definition.name, definition]))
}

/**
 * Replace the set of user-imported mod aircraft. Built-in definitions always win, so a user
 * import can never change how a curated aircraft behaves.
 */
export function setUserModAircraft(modDefinitions: readonly AircraftDefinition[]) {
  userMods = asMods(modDefinitions)
  rebuild()
}

/**
 * Register the mod aircraft copies stored in the active campaign. They are only used for
 * aircraft that are no longer imported, so a current import always wins.
 */
export function setCampaignModAircraft(modDefinitions: readonly AircraftDefinition[] | undefined) {
  campaignMods = asMods(modDefinitions ?? [])
  rebuild()
}

/** Built-in aircraft plus all registered user and campaign mod aircraft. */
export function getAircraftDefinitions(): readonly AircraftDefinition[] {
  return definitions
}

export function getAircraftDefinition(name: string): AircraftDefinition | undefined {
  return definitionsByName.get(name)
}

export function isBuiltinAircraft(name: string) {
  return builtinNames.has(name)
}

/**
 * Mod aircraft definitions a campaign depends on: every non-built-in aircraft in the coalition
 * rosters or flight groups. Current definitions are preferred over the campaign's old copies.
 */
export function collectCampaignModAircraft(campaign: Campaign): AircraftDefinition[] {
  const names = new Set<string>()
  for (const coalition of Object.values(campaign.coalitions)) {
    for (const aircraftNames of Object.values(coalition.aircraftTypes)) {
      for (const name of aircraftNames ?? []) names.add(name)
    }
    for (const group of coalition.flightGroups) {
      for (const aircraft of group.aircrafts) names.add(aircraft.aircraftName)
    }
  }

  const previous = new Map(campaign.modAircraft?.map((definition) => [definition.name, definition]))
  return [...names]
    .filter((name) => !builtinNames.has(name))
    .sort()
    .flatMap((name) => {
      const definition = getAircraftDefinition(name) ?? previous.get(name)
      return definition ? [definition] : []
    })
}
