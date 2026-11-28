import { config } from '@dcc/contracts'

import { CapFlightGroup } from '../../../../entities/cap-flight-group'
import { DeadFlightGroup } from '../../../../entities/dead-flight-group'
import { SeadFlightGroup } from '../../../../entities/sead-flight-group'
import { StrikeFlightGroup } from '../../../../entities/strike-flight-group'
import { TransportFlightGroup } from '../../../../entities/transport-flight-group'
import {
  buildAttackMissionWaypoints,
  buildStrikeMissionWaypoints,
  buildAwacsMissionWaypoints,
  buildCasMissionWaypoints,
  buildFighterSweepMissionWaypoints,
  buildInterceptMissionWaypoints,
  spawnPlannedFlightGroup
} from '../../../../entities/flight-group-spawn'
import { getNodeSupply, spendFlightLogistics } from '../../../update-supply'
import type {
  Campaign,
  Coalition,
  MissionPackage,
  FlightPlanDescriptor,
  AtoPackagePlan
} from './types'
import { getFlightAircraftCount } from './availability'
import { addMinutes } from './plan-helpers'

export function createMissionPackage(
  draft: Campaign,
  coalition: Coalition,
  plan: AtoPackagePlan,
  members: MissionPackage['members']
) {
  draft.coalitions[coalition].packages.push({
    id: plan.id,
    type: plan.type,
    targetObjectiveId: plan.targetObjectiveId,
    members,
    tot: plan.tot,
    originalTot: plan.tot,
    status: 'active',
    priority: plan.priority,
    reason: plan.reason,
    targetType: plan.targetType,
    variantId: plan.variantId,
    variantLabel: plan.variantLabel
  })
}

export function commitFlight(
  draft: Campaign,
  coalition: Coalition,
  plan: AtoPackagePlan,
  flight: FlightPlanDescriptor
) {
  const spendHomeBaseLogistics = () => {
    const supply = getNodeSupply(draft, coalition, flight.homeBase.name)
    spendFlightLogistics(supply, flight.task, getFlightAircraftCount(flight))
  }

  if (plan.kind === 'relocate' && flight.target) {
    const destination = flight.target.objectiveId
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: 'CAP',
      aircraftType: flight.aircraftType,
      aircraftCount: getFlightAircraftCount(flight),
      homeBase: destination,
      homeBasePosition: flight.homeBase.position,
      destination: flight.targetPosition,
      missionWaypoints: [
        {
          name: 'Departure',
          position: flight.homeBase.position,
          altitude: 3000,
          speed: 200,
          type: 'Nav'
        },
        {
          name: destination,
          position: flight.targetPosition,
          altitude: 0,
          speed: 150,
          type: 'Landing'
        }
      ],
      startTime: flight.tot ?? plan.tot,
      runwayAngle: flight.homeBase.runwayAngle,
      packageId: plan.id,
      tot: flight.tot ?? plan.tot,
      target: flight.target
    }).flightGroupId
    return flightGroupId
  }

  if (flight.task === 'CAP' && flight.patrolCenter) {
    const flightGroupId = CapFlightGroup.spawn(draft, coalition, {
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      patrolCenter: flight.patrolCenter,
      runwayAngle: flight.homeBase.runwayAngle,
      aircraftType: flight.aircraftType,
      packageId: plan.id,
      startTime: flight.tot,
      patrolAltitude: flight.patrolAltitude,
      patrolDurationMs: flight.patrolDurationMs,
      target: flight.target
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'ECM' && flight.patrolCenter) {
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: 'ECM',
      aircraftType: flight.aircraftType,
      aircraftCount: config.packages.ECM.aircraftsPerGroup,
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destination: flight.patrolCenter,
      missionWaypoints: buildAwacsMissionWaypoints(flight.homeBase.position, flight.patrolCenter),
      startTime: flight.tot ?? addMinutes(draft.time, 20),
      runwayAngle: flight.homeBase.runwayAngle,
      packageId: plan.id,
      tot: flight.tot ?? plan.tot
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'AWACS' && flight.patrolCenter) {
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: 'AWACS',
      aircraftType: flight.aircraftType,
      aircraftCount: config.packages.AWACS.aircraftsPerGroup,
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destination: flight.patrolCenter,
      missionWaypoints: buildAwacsMissionWaypoints(flight.homeBase.position, flight.patrolCenter),
      startTime: flight.tot ?? addMinutes(draft.time, 15),
      runwayAngle: flight.homeBase.runwayAngle,
      packageId: plan.id,
      tot: flight.tot ?? plan.tot
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'Intercept' && flight.target) {
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: 'Intercept',
      aircraftType: flight.aircraftType,
      aircraftCount: config.packages.Intercept.aircraftsPerGroup,
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destination: flight.targetPosition,
      missionWaypoints: buildInterceptMissionWaypoints(
        flight.homeBase.position,
        flight.targetPosition
      ),
      startTime: flight.tot ?? addMinutes(draft.time, 8),
      runwayAngle: flight.homeBase.runwayAngle,
      target: {
        id: flight.target.id,
        type: flight.target.type,
        objectiveId: flight.target.objectiveId
      },
      packageId: plan.id,
      tot: flight.tot ?? plan.tot
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'Fighter Sweep' && flight.patrolCenter) {
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: 'Fighter Sweep',
      aircraftType: flight.aircraftType,
      aircraftCount: config.packages['Fighter Sweep'].aircraftsPerGroup,
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destination: flight.patrolCenter,
      missionWaypoints: buildFighterSweepMissionWaypoints(
        flight.homeBase.position,
        flight.patrolCenter
      ),
      startTime: flight.tot ?? addMinutes(draft.time, 25),
      runwayAngle: flight.homeBase.runwayAngle,
      packageId: plan.id,
      tot: flight.tot ?? plan.tot
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'Antiship Strike' && flight.target) {
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: flight.task,
      aircraftType: flight.aircraftType,
      aircraftCount: config.packages['Antiship Strike'].aircraftsPerGroup,
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destination: flight.targetPosition,
      missionWaypoints: buildStrikeMissionWaypoints(
        flight.homeBase.position,
        flight.targetPosition,
        flight.targetPosition
      ),
      startTime: flight.tot ?? addMinutes(draft.time, 10),
      runwayAngle: flight.homeBase.runwayAngle,
      target: flight.target,
      packageId: plan.id,
      tot: plan.tot
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if ((flight.task === 'Pinpoint Strike' || flight.task === 'Strategic Strike') && flight.target) {
    const flightGroupId = StrikeFlightGroup.spawn(draft, coalition, {
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      target: flight.target,
      targetPosition: flight.targetPosition,
      runwayAngle: flight.homeBase.runwayAngle,
      aircraftType: flight.aircraftType,
      packageId: plan.id,
      exactTarget: draft.campaignParams?.exactTarget === true,
      task: flight.task
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'Runway Attack' && flight.target) {
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: 'Runway Attack',
      aircraftType: flight.aircraftType,
      aircraftCount: config.packages['Runway Attack'].aircraftsPerGroup,
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destination: flight.targetPosition,
      missionWaypoints: buildAttackMissionWaypoints(
        flight.homeBase.position,
        flight.targetPosition
      ),
      startTime: flight.tot ?? addMinutes(draft.time, 35),
      runwayAngle: flight.homeBase.runwayAngle,
      target: {
        id: flight.target.id,
        type: flight.target.type,
        objectiveId: flight.target.objectiveId
      },
      packageId: plan.id,
      tot: flight.tot ?? plan.tot
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'SEAD' && flight.target) {
    const flightGroupId = SeadFlightGroup.spawn(draft, coalition, {
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      target: flight.target,
      targetPosition: flight.targetPosition,
      runwayAngle: flight.homeBase.runwayAngle,
      aircraftType: flight.aircraftType,
      tot: flight.tot ?? new Date(plan.tot.getTime() - config.packages.SEAD.leadTime),
      packageId: plan.id
    })
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'DEAD' && flight.target) {
    const flightGroupId = DeadFlightGroup.spawn(draft, coalition, {
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      target: flight.target,
      targetPosition: flight.targetPosition,
      runwayAngle: flight.homeBase.runwayAngle,
      aircraftType: flight.aircraftType,
      tot: flight.tot ?? plan.tot,
      packageId: plan.id
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'CAS' && flight.target) {
    const flightGroupId = spawnPlannedFlightGroup({
      draft,
      coalition,
      task: 'CAS',
      aircraftType: flight.aircraftType,
      aircraftCount: config.packages.CAS.aircraftsPerGroup,
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destination: flight.targetPosition,
      missionWaypoints: buildCasMissionWaypoints(flight.homeBase.position, flight.targetPosition),
      startTime: addMinutes(draft.time, 30),
      runwayAngle: flight.homeBase.runwayAngle,
      target: flight.target,
      packageId: plan.id
    }).flightGroupId
    spendHomeBaseLogistics()
    return flightGroupId
  }

  if (flight.task === 'Transport' && flight.transport) {
    const { flightGroupId } = TransportFlightGroup.spawn(draft, coalition, {
      homeBase: flight.homeBase.name,
      homeBasePosition: flight.homeBase.position,
      destinationPosition: flight.transport.destinationPosition,
      sourceNode: flight.transport.sourceNode,
      destinationNode: flight.transport.destinationNode,
      runwayAngle: flight.homeBase.runwayAngle,
      aircraftType: flight.aircraftType,
      cargoAmount: flight.transport.cargoAmount,
      transportType: flight.transport.transportType
    })

    const spawnedGroup = draft.coalitions[coalition].flightGroups.find(
      (group) => group.id === flightGroupId
    )
    if (spawnedGroup) {
      spawnedGroup.packageId = plan.id
    }

    spendHomeBaseLogistics()
    return flightGroupId
  }

  return null
}

export function commitAtoPackages(
  draft: Campaign,
  coalition: Coalition,
  plans: AtoPackagePlan[]
): void {
  for (const plan of plans) {
    const members: MissionPackage['members'] = []

    for (const flight of plan.flights) {
      const flightGroupId = commitFlight(draft, coalition, plan, flight)
      if (!flightGroupId) continue
      const totOffset = flight.tot
        ? flight.tot.getTime() - plan.tot.getTime()
        : flight.task === 'SEAD'
          ? -config.packages.SEAD.leadTime
          : 0
      members.push({
        flightGroupId,
        role: flight.role,
        totOffset
      })
    }

    if (members.length > 0) {
      createMissionPackage(draft, coalition, plan, members)
      if (plan.battleLock) {
        const groundBattleLocks = (draft.groundBattleLocks ??= [])
        groundBattleLocks.push({
          ...plan.battleLock,
          id: crypto.randomUUID(),
          packageId: plan.id
        })
      }
    }

    if (plan.kind === 'strategicStrike') {
      draft.coalitions[coalition].strategicStrikeCooldownUntil = undefined
    }
  }
}
