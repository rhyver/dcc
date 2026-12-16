import { config } from '@dcc/contracts'

import { getClosestThreateningSam } from '@/logic/utils/threat-analyzer'
import { calculateDistance } from '@/logic/utils/calculate-distance'
import { logSpawnAction } from '@/logic/simulation-log'
import {
  canOperateFromHomeBase,
  getCoalitionAirdromes,
  resolveSpawnContext,
  type SpawnContext
} from '../common'
import type {
  Campaign,
  Coalition,
  FlightTask,
  MissionPackage,
  PackageMemberRole,
  FlightPlanDescriptor,
  AtoPackagePlan
} from './types'
import { pickAircraft } from './availability'
import { escortPatrolCenter } from './plan-helpers'
import { createMissionPackage, commitFlight } from './commit'

export type SupportRequest = 'escort' | 'sead' | 'sweep'

const SUPPORT_TASKS: Record<
  SupportRequest,
  { task: FlightTask; role: PackageMemberRole; label: string }
> = {
  escort: { task: 'CAP', role: 'cap', label: 'escort' },
  sead: { task: 'SEAD', role: 'sead', label: 'SEAD' },
  sweep: { task: 'Fighter Sweep', role: 'sweep', label: 'sweep' }
}

const PACKAGE_TYPE_BY_TASK: Partial<Record<FlightTask, MissionPackage['type']>> = {
  CAS: 'CAS Package',
  DEAD: 'DEAD Package',
  'Antiship Strike': 'Antiship Package',
  'Pinpoint Strike': 'Strike Package',
  'Strategic Strike': 'Strike Package',
  'Runway Attack': 'OCA Package'
}

/** Support flights must not be asked to take off in the past. */
const SUPPORT_MIN_LEAD_MS = 5 * 60_000

/**
 * Falcon BMS "add flight to package": the player asks for an AI escort, SEAD or sweep to go with
 * a flight they fly. The support comes out of the coalition's squadrons like any ATO flight and
 * joins the flight's package (one is made if the flight had none).
 */
export function requestPackageSupport(
  draft: Campaign,
  coalition: Coalition,
  flightGroupId: string,
  request: SupportRequest,
  spawnContext?: SpawnContext
): { ok: true; callsign: string } | { ok: false; reason: string } {
  const context = spawnContext ?? resolveSpawnContext(draft, coalition)
  if (!context) return { ok: false, reason: 'no theatre' }
  const side = draft.coalitions[coalition]
  const group = side.flightGroups.find((entry) => entry.id === flightGroupId)
  if (!group) return { ok: false, reason: 'flight not found' }
  const support = SUPPORT_TASKS[request]

  const existingPackage = group.packageId
    ? side.packages.find((entry) => entry.id === group.packageId)
    : undefined
  if (existingPackage?.members.some((member) => member.role === support.role)) {
    return { ok: false, reason: `the package already has ${support.label}` }
  }

  const airdromes = getCoalitionAirdromes(draft, context.theatre, coalition)
  const homeBase =
    airdromes.find((base) => base.name === group.homeBase) ??
    [...airdromes].sort(
      (a, b) =>
        calculateDistance(a.position, group.position) -
        calculateDistance(b.position, group.position)
    )[0]
  if (!homeBase) return { ok: false, reason: 'no friendly airfield' }

  // The far end of the route is the target area.
  const targetPosition =
    [...group.flightplan.waypoints]
      .map((waypoint) => waypoint.position)
      .sort(
        (a, b) => calculateDistance(b, homeBase.position) - calculateDistance(a, homeBase.position)
      )[0] ?? group.position
  const tot =
    group.tot ??
    existingPackage?.tot ??
    new Date(new Date(group.flightplan.startTime).getTime() + 30 * 60_000)
  const lead = (ms: number) =>
    new Date(Math.max(tot.getTime() - ms, draft.time.getTime() + SUPPORT_MIN_LEAD_MS))

  // The fallback ignores turnaround at the home base, but never puts a land-only type on a carrier.
  const fallbackType = pickAircraft(draft, coalition, support.task)
  const aircraftType =
    pickAircraft(draft, coalition, support.task, homeBase.name) ??
    (fallbackType && canOperateFromHomeBase(draft, coalition, homeBase.name, fallbackType)
      ? fallbackType
      : null)
  if (!aircraftType) return { ok: false, reason: `no aircraft ready for ${support.label}` }

  let flight: FlightPlanDescriptor
  if (request === 'sead') {
    const threat = getClosestThreateningSam(
      targetPosition,
      draft.coalitions[context.enemyCoalition].samGroups,
      context.theatre,
      draft,
      context.enemyCoalition
    )
    if (!threat) return { ok: false, reason: 'no SAM threatens the target' }
    flight = {
      role: 'sead',
      task: 'SEAD',
      aircraftType,
      homeBase,
      target: {
        id: threat.samGroup.id,
        type: threat.samGroup.type,
        objectiveId: threat.samGroup.objectiveId
      },
      targetPosition: threat.position,
      tot: lead(config.packages.SEAD.leadTime)
    }
  } else {
    const patrolCenter =
      request === 'escort'
        ? escortPatrolCenter(homeBase.position, targetPosition)
        : {
            x: homeBase.position.x + (targetPosition.x - homeBase.position.x) * 0.9,
            y: homeBase.position.y + (targetPosition.y - homeBase.position.y) * 0.9
          }
    flight = {
      role: support.role,
      task: support.task,
      aircraftType,
      homeBase,
      targetPosition: patrolCenter,
      patrolCenter,
      tot: lead(request === 'escort' ? config.packages.CAP.escortLeadTime : 10 * 60_000)
    }
  }

  const packageId = existingPackage?.id ?? `player-package-${group.id}`
  const plan: AtoPackagePlan = {
    id: packageId,
    kind: request === 'sead' ? 'dead' : request === 'sweep' ? 'sweep' : 'cap',
    type: existingPackage?.type ?? PACKAGE_TYPE_BY_TASK[group.task] ?? 'CAP Package',
    coalition,
    priority: existingPackage?.priority ?? 80,
    reason: `Support requested for ${group.callsign}`,
    targetId: group.target?.id ?? group.id,
    targetObjectiveId: existingPackage?.targetObjectiveId ?? group.target?.objectiveId ?? group.id,
    targetType: existingPackage?.targetType ?? group.target?.type ?? 'airspace',
    tot,
    flights: [flight]
  }
  const supportId = commitFlight(draft, coalition, plan, flight)
  if (!supportId) return { ok: false, reason: `could not launch the ${support.label}` }
  const member = {
    flightGroupId: supportId,
    role: flight.role,
    totOffset: (flight.tot ?? tot).getTime() - tot.getTime()
  }
  if (existingPackage) {
    existingPackage.members.push(member)
  } else {
    createMissionPackage(draft, coalition, plan, [
      { flightGroupId: group.id, role: 'primary', totOffset: 0 },
      member
    ])
    group.packageId = packageId
  }
  const callsign =
    side.flightGroups.find((entry) => entry.id === supportId)?.callsign ?? support.label
  logSpawnAction(
    draft,
    coalition,
    `${callsign} (${aircraftType}) assigned as ${support.label} for ${group.callsign}`
  )
  return { ok: true, callsign }
}
