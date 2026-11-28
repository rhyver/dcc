import { findFlotStations, flotPatrolPosition, theatreHasLandGraph } from '@dcc/campaign'

import { calculateDistance } from '@/logic/utils/calculate-distance'
import type { AirdromeSelection, SpawnContext } from '../common'
import type {
  Campaign,
  Coalition,
  Position,
  FlightTask,
  AtoPackageKind,
  AtoRejectionReason,
  RejectedAtoPackage
} from './types'

export function isTargetAlreadyAssigned(draft: Campaign, coalition: Coalition, targetId: string) {
  return draft.coalitions[coalition].flightGroups.some((group) => group.target?.id === targetId)
}

export function collectExistingPackageTargetIds(draft: Campaign, coalition: Coalition) {
  return new Set(
    draft.coalitions[coalition].flightGroups
      .map((group) => group.target?.id)
      .filter((id): id is string => id != null)
  )
}

export const FLOT_CAP_COVER_METERS = 40_000

export function capPatrolPosition(
  group: Campaign['coalitions']['player']['flightGroups'][number]
): Position {
  const start = group.flightplan.waypoints.find((waypoint) => waypoint.name === 'Racetrack Start')
  const end = group.flightplan.waypoints.find((waypoint) => waypoint.name === 'Racetrack End')
  if (start && end) {
    return {
      x: (start.position.x + end.position.x) / 2,
      y: (start.position.y + end.position.y) / 2
    }
  }
  return group.position
}

export function selectFlotOrbitAssignment(params: {
  draft: Campaign
  coalition: Coalition
  context: SpawnContext
  homeBases: AirdromeSelection[]
  maxDistance: number
  depth: number
  occupiedTask: FlightTask
  coverMeters?: number
}): { homeBase: AirdromeSelection; patrolCenter: Position; stationId: string } | null {
  if (!theatreHasLandGraph(params.context.theatre)) return null

  const enemy = params.draft.coalitions[params.context.enemyCoalition]
  const friendly = params.draft.coalitions[params.coalition]
  const stations = findFlotStations({
    theatre: params.context.theatre,
    friendlyObjectiveIds: friendly.objectiveIds,
    friendlyAirdromeNames: friendly.airdromeNames,
    enemyObjectiveIds: enemy.objectiveIds,
    enemyAirdromeNames: enemy.airdromeNames
  })
  if (stations.length === 0) return null

  const occupied = friendly.flightGroups
    .filter((group) => group.task === params.occupiedTask)
    .map((group) => capPatrolPosition(group))

  const ranked: Array<{
    homeBase: AirdromeSelection
    patrolCenter: Position
    stationId: string
    range: number
  }> = []

  for (const station of stations) {
    const patrolCenter = flotPatrolPosition(station, params.depth)
    if (
      occupied.some(
        (position) =>
          calculateDistance(position, patrolCenter) < (params.coverMeters ?? FLOT_CAP_COVER_METERS)
      )
    ) {
      continue
    }

    let nearest: AirdromeSelection | null = null
    let nearestRange = Number.POSITIVE_INFINITY
    for (const homeBase of params.homeBases) {
      const range = calculateDistance(homeBase.position, patrolCenter)
      if (range > params.maxDistance || range >= nearestRange) continue
      nearest = homeBase
      nearestRange = range
    }
    if (!nearest) continue
    ranked.push({
      homeBase: nearest,
      patrolCenter,
      stationId: station.id,
      range: nearestRange
    })
  }

  ranked.sort((left, right) => left.range - right.range)
  const selected = ranked[0]
  return selected
    ? {
        homeBase: selected.homeBase,
        patrolCenter: selected.patrolCenter,
        stationId: selected.stationId
      }
    : null
}

export function createPlanId(kind: AtoPackageKind, targetId: string) {
  return `planned-${kind}-${targetId}`
}

export function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60 * 1000)
}

export function pushRejection(
  rejected: RejectedAtoPackage[],
  kind: AtoPackageKind,
  reason: AtoRejectionReason,
  targetId?: string,
  detail?: string
) {
  rejected.push({ kind, reason, targetId, detail })
}

export function escortPatrolCenter(home: Position, target: Position): Position {
  return {
    x: home.x + (target.x - home.x) * 0.65,
    y: home.y + (target.y - home.y) * 0.65
  }
}
