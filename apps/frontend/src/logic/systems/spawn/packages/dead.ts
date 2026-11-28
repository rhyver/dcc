import { schemas, config } from '@dcc/contracts'
import { getAircraftDefinitions } from '@dcc/data'
import * as z from 'zod'
import { DeadFlightGroup } from '../../../entities/dead-flight-group'
import { FlightGroupFactory } from '../../../entities/flight-group-factory'
import { getIadsEmitterTargets } from '@/logic/iads-emitter-targets'
import {
  getCoalitionAirdromes,
  pickRandomAircraftType,
  resolveSpawnContext,
  selectHomeBaseAndTarget
} from './common'
import { getNodeSupply } from '../../update-supply'
import { debugLog } from '@/lib/debug'

/**
 * Get sortie rate multiplier based on airbase supply status
 */
function getAirbaseSpawnModifier(
  draft: z.infer<typeof schemas.campaign.campaign>,
  coalition: z.infer<typeof schemas.coalition>,
  airbaseName: string
): number {
  const supply = getNodeSupply(draft, coalition, airbaseName)
  if (!supply) return 1.0

  switch (supply.status) {
    case 'abundant':
    case 'adequate':
    case 'low':
      return 1.0
    case 'critical':
      return 0.5 // Half sortie rate
    case 'depleted':
      return 0 // No sorties
  }
}

function getAvailableDeadAircraftTypes(
  draft: z.infer<typeof schemas.campaign.campaign>,
  coalition: z.infer<typeof schemas.coalition>
) {
  const configuredDeadAircraftTypes = draft.coalitions[coalition].aircraftTypes['DEAD']
  if (configuredDeadAircraftTypes && configuredDeadAircraftTypes.length > 0) {
    return configuredDeadAircraftTypes
  }

  const aircraftDefinitions = getAircraftDefinitions()
  const coalitionAircraftTypes = new Set(
    Object.values(draft.coalitions[coalition].aircraftTypes).flat()
  )

  return [...coalitionAircraftTypes].filter((aircraftType) =>
    aircraftDefinitions.some(
      (aircraft) => aircraft.name === aircraftType && aircraft.availableTasks.includes('DEAD')
    )
  )
}

export function spawnDead(
  draft: z.infer<typeof schemas.campaign.campaign>,
  coalition: z.infer<typeof schemas.coalition>
) {
  const flightGroups = FlightGroupFactory.getCoalitionFlightGroups(draft, coalition)

  const deadGroups = flightGroups.filter((group) => group.task === 'DEAD')

  debugLog(`${coalition}: DEAD groups`, deadGroups.length)

  if (deadGroups.length >= config.packages.DEAD.maxActive[coalition]) {
    return
  }

  // Get targeted SAM IDs to avoid double-targeting
  const targetedEmitterIds = new Set(
    deadGroups.map((g) => g.target?.id).filter((id): id is string => !!id)
  )

  const context = resolveSpawnContext(draft, coalition)
  if (!context) {
    return
  }
  const { theatre, enemyCoalition } = context

  // Get available aircraft types for DEAD missions
  const availableAircraftTypes = getAvailableDeadAircraftTypes(draft, coalition)
  if (!availableAircraftTypes || availableAircraftTypes.length === 0) {
    debugLog('No aircraft types available for DEAD')
    return
  }

  // Find enemy radar emitters that are not destroyed and not already targeted.
  const emitterTargets = getIadsEmitterTargets(draft, enemyCoalition, theatre, 'DEAD').filter(
    (emitter) => !targetedEmitterIds.has(emitter.target.id)
  )

  if (emitterTargets.length === 0) {
    debugLog('No valid emitter targets for DEAD')
    return
  }

  const homeBases = getCoalitionAirdromes(draft, theatre, coalition)
  const selectedAssignment = selectHomeBaseAndTarget({
    homeBases,
    targets: emitterTargets,
    maxDistance: config.packages.DEAD.maxDistance,
    preference: 'nearest'
  })

  // If no suitable pair found, return
  if (!selectedAssignment) {
    debugLog('No suitable home base and emitter target pair found within range')
    return
  }

  // Check airbase supply status
  const spawnModifier = getAirbaseSpawnModifier(draft, coalition, selectedAssignment.homeBase.name)
  if (Math.random() > spawnModifier) {
    debugLog(`Skipping DEAD spawn due to supply status at ${selectedAssignment.homeBase.name}`)
    return
  }

  // Select a random aircraft type
  const selectedAircraftType = pickRandomAircraftType(availableAircraftTypes)
  if (!selectedAircraftType) {
    debugLog('No valid aircraft type selected')
    return
  }
  const aircraftType = selectedAircraftType

  // Spawn DEAD flight
  DeadFlightGroup.spawn(draft, coalition, {
    homeBase: selectedAssignment.homeBase.name,
    homeBasePosition: selectedAssignment.homeBase.position,
    target: selectedAssignment.target,
    targetPosition: selectedAssignment.targetPosition,
    runwayAngle: selectedAssignment.homeBase.runwayAngle,
    aircraftType
  })
}
