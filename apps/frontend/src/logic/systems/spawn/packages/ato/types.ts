import { schemas } from '@dcc/contracts'
import * as z from 'zod'

import type { AirdromeSelection } from '../common'

export type Campaign = z.infer<typeof schemas.campaign.campaign>
export type Coalition = z.infer<typeof schemas.coalition>
export type Position = z.infer<typeof schemas.position>
export type AircraftName = z.infer<typeof schemas.dcs.aircraftName>
export type FlightTask = z.infer<typeof schemas.flightGroup>['task']
export type MissionPackage = z.infer<typeof schemas.missionPackage>
export type PackageMemberRole = z.infer<typeof schemas.packageMemberRole>
export type OperationProfile = NonNullable<Campaign['operationProfile']>
type GroundBattleLock = NonNullable<Campaign['groundBattleLocks']>[number]
export type CasVariantId =
  | 'defensive-cas'
  | 'troops-in-contact'
  | 'on-call-cas'
  | 'armed-recon'
  | 'bai'
type CapVariantId = 'point-defense-cap' | 'barrier-cap' | 'forward-sweep' | 'havcap' | 'ambush-cap'
type StrikeVariantId = 'frontline-raid' | 'logistics-strike' | 'deep-interdiction' | 'road-cut'
type DeadVariantId = 'escort-dead' | 'standalone-dead'
type AtoVariantId = CasVariantId | CapVariantId | StrikeVariantId | DeadVariantId

export type AtoPackageKind =
  | 'antiship'
  | 'cap'
  | 'strike'
  | 'strategicStrike'
  | 'dead'
  | 'cas'
  | 'transport'
  | 'oca'
  | 'awacs'
  | 'intercept'
  | 'sweep'
  | 'relocate'
  | 'ecm'

export type AtoRejectionReason =
  | 'budget exhausted'
  | 'cooldown active'
  | 'duplicate target'
  | 'no aircraft'
  | 'no source'
  | 'no target'
  | 'out of range'
  | 'supply blocked'
  | 'threat too high'
  /** Strategic targets wait for the doctrine's later phase. */
  | 'strategic shift'
  /** The player set this mission or target family to "never". */
  | 'commander priority'

export type FlightPlanDescriptor = {
  role: PackageMemberRole
  task: FlightTask
  aircraftType: AircraftName
  homeBase: AirdromeSelection
  targetPosition: Position
  target?: NonNullable<z.infer<typeof schemas.flightGroup>['target']> & {
    position?: Position
    buildings?: z.infer<typeof schemas.structureBuilding>[]
  }
  patrolCenter?: Position
  patrolAltitude?: number
  patrolDurationMs?: number
  tot?: Date
  /** Ferry size. The task default is used when this is absent. */
  aircraftCount?: number
  transport?: {
    sourceNode: string
    destinationNode: string
    destinationPosition: Position
    cargoAmount: number
    transportType: 'strategic' | 'tactical' | 'emergency'
  }
}

export type AtoPackagePlan = {
  id: string
  kind: AtoPackageKind
  type: MissionPackage['type']
  coalition: Coalition
  priority: number
  reason: string
  targetId: string
  targetObjectiveId: string
  targetType: string
  variantId?: AtoVariantId
  variantLabel?: string
  battleLock?: Omit<GroundBattleLock, 'id' | 'packageId'>
  tot: Date
  flights: FlightPlanDescriptor[]
}

export type RejectedAtoPackage = {
  kind: AtoPackageKind
  reason: AtoRejectionReason
  targetId?: string
  detail?: string
}

export type AtoPlannerPolicy = {
  maxNewPackagesPerLogicTick: number
  maxActivePackages: number
  maxActiveAircraft: number
  packageLookaheadMs: number
  enableTransport: boolean
}

export type AtoPlannerResult = {
  admitted: AtoPackagePlan[]
  candidates: AtoPackagePlan[]
  rejected: RejectedAtoPackage[]
}

export const defaultAtoPlannerPolicy: AtoPlannerPolicy = {
  maxNewPackagesPerLogicTick: 2,
  maxActivePackages: 8,
  maxActiveAircraft: 28,
  packageLookaheadMs: 90 * 60 * 1000,
  enableTransport: false
}
