import { getAircraftDefinition, getAircraftDefinitions, type AircraftRole } from '@dcc/data'
import { schemas } from '@dcc/contracts'
import type * as z from 'zod'

type FlightTask = z.infer<typeof schemas.flightGroup>['task']

export const AIRCRAFT_ROLE_LABELS: Record<AircraftRole, string> = {
  airSuperiority: 'Air superiority',
  multirole: 'Multirole',
  attack: 'Attack',
  helicopter: 'Helicopter'
}

export function getAircraftDisplayName(name: string): string {
  return getAircraftDefinition(name)?.display_name ?? name
}

export function getTaskAircraftTypeOptions(
  task: FlightTask,
  availableAircraftTypes?: readonly string[]
): string[] {
  const availableAircraft = availableAircraftTypes ? new Set(availableAircraftTypes) : undefined

  return getAircraftDefinitions()
    .filter(
      (aircraft) =>
        aircraft.controllable &&
        schemas.aircraftSupportsTask(aircraft.availableTasks, task) &&
        (!availableAircraft || availableAircraft.has(aircraft.name))
    )
    .sort((a, b) => a.display_name.localeCompare(b.display_name))
    .map((aircraft) => aircraft.name)
}
