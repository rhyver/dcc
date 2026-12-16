import { config, schemas } from '@dcc/contracts'
import * as z from 'zod'

import { calculateDistance } from '@/logic/utils/calculate-distance'
import { canOperateFromHomeBase, getCoalitionAirdromes, type SpawnContext } from '../common'
import { isAirdromeRecovering } from '../../../airport-capture'
import type {
  Campaign,
  Coalition,
  Position,
  AircraftName,
  AtoPackagePlan,
  RejectedAtoPackage,
  AtoPlannerPolicy
} from './types'
import { hasAircraft, pickAircraft, activeTaskCount } from './availability'
import {
  collectExistingPackageTargetIds,
  createPlanId,
  addMinutes,
  pushRejection
} from './plan-helpers'

const RELOCATE_AIRCRAFT = 4
const RELOCATE_PLAN_MINUTES = 20

export function makeRelocatePlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[]
): AtoPackagePlan | null {
  const owned = getCoalitionAirdromes(draft, context.theatre, coalition)
  const recovering = owned.filter((field) => isAirdromeRecovering(draft, coalition, field.name))
  const open = owned.filter((field) => !isAirdromeRecovering(draft, coalition, field.name))
  if (recovering.length === 0 || open.length === 0) return null

  const busy = collectExistingPackageTargetIds(draft, coalition)
  const source = recovering.find((field) => !busy.has(field.name))
  if (!source) return null

  const aircraftType =
    pickAircraft(draft, coalition, 'CAP', source.name) ??
    pickAircraft(draft, coalition, 'Transport', source.name)
  if (!aircraftType) {
    pushRejection(rejected, 'relocate', 'no aircraft', source.name)
    return null
  }

  // The flight is homed at the destination, so a land-based type must not pick a carrier.
  let destination: (typeof open)[number] | undefined
  let nearest = Number.POSITIVE_INFINITY
  for (const field of open) {
    if (!canOperateFromHomeBase(draft, coalition, field.name, aircraftType)) continue
    const range = calculateDistance(source.position, field.position)
    if (range >= nearest) continue
    destination = field
    nearest = range
  }
  if (!destination) {
    pushRejection(rejected, 'relocate', 'no target', source.name)
    return null
  }

  const tot = addMinutes(draft.time, RELOCATE_PLAN_MINUTES)
  return {
    id: createPlanId('relocate', source.name),
    kind: 'relocate',
    type: 'Relocate Package',
    coalition,
    priority: 100,
    reason: `Squadron leaves ${source.name} for ${destination.name}`,
    targetId: source.name,
    targetObjectiveId: destination.name,
    targetType: 'Airbase',
    tot,
    flights: [
      {
        role: 'relocate',
        task: 'CAP',
        aircraftType,
        aircraftCount: RELOCATE_AIRCRAFT,
        homeBase: source,
        target: {
          id: source.name,
          type: 'Airbase',
          objectiveId: destination.name
        },
        targetPosition: destination.position,
        tot
      }
    ]
  }
}

type SupplyNode = {
  id: string
  type: 'airdrome' | 'objective'
  position: Position
  runwayAngle?: number
  urgency: number
  supply: z.infer<typeof schemas.supply>
}

function getSupplyNodesNeedingResupply(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext
): SupplyNode[] {
  const supplyNodes = draft.coalitions[coalition].supplyNodes
  if (!supplyNodes) return []

  const nodes: SupplyNode[] = []
  for (const objectiveId of draft.coalitions[coalition].objectiveIds) {
    const supply = supplyNodes[objectiveId]
    const objective = context.theatre.objectives.find((entry) => entry.name === objectiveId)
    if (!supply || !objective || supply.status === 'abundant') continue
    nodes.push({
      id: objectiveId,
      type: 'objective',
      position: objective.position,
      urgency: 1 - supply.current / supply.max,
      supply
    })
  }

  for (const airdromeName of draft.coalitions[coalition].airdromeNames) {
    const supply = supplyNodes[airdromeName]
    const airdrome = context.theatre.airdromeDetails[airdromeName]
    if (!supply || !airdrome || supply.status === 'abundant') continue
    nodes.push({
      id: airdromeName,
      type: 'airdrome',
      position: { x: airdrome.x, y: airdrome.y },
      runwayAngle: airdrome.runwayAngle,
      urgency: 1 - supply.current / supply.max,
      supply
    })
  }

  return nodes.sort((a, b) => b.urgency - a.urgency)
}

function findSupplySource(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  destination: Position
): SupplyNode | null {
  const supplyNodes = draft.coalitions[coalition].supplyNodes
  if (!supplyNodes) return null

  let nearest: SupplyNode | null = null
  let nearestDistance = Number.POSITIVE_INFINITY

  for (const airdromeName of draft.coalitions[coalition].airdromeNames) {
    const supply = supplyNodes[airdromeName]
    const airdrome = context.theatre.airdromeDetails[airdromeName]
    if (!supply || !airdrome || supply.current <= supply.max * 0.5) continue

    const position = { x: airdrome.x, y: airdrome.y }
    const distance = calculateDistance(position, destination)
    if (distance < nearestDistance && distance <= config.packages.Transport.maxDistance) {
      nearestDistance = distance
      nearest = {
        id: airdromeName,
        type: 'airdrome',
        position,
        runwayAngle: airdrome.runwayAngle,
        urgency: 0,
        supply
      }
    }
  }

  return nearest
}

export function makeTransportPlan(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  rejected: RejectedAtoPackage[],
  policy: AtoPlannerPolicy
): AtoPackagePlan | null {
  if (!policy.enableTransport) return null
  if (
    activeTaskCount(draft, coalition, 'Transport') >= config.packages.Transport.maxActive[coalition]
  ) {
    pushRejection(rejected, 'transport', 'budget exhausted')
    return null
  }
  if (!hasAircraft(draft, coalition, 'Transport')) {
    pushRejection(rejected, 'transport', 'no aircraft')
    return null
  }

  const targetNode = getSupplyNodesNeedingResupply(draft, coalition, context)[0]
  if (!targetNode) {
    pushRejection(rejected, 'transport', 'no target')
    return null
  }

  const source = findSupplySource(draft, coalition, context, targetNode.position)
  if (!source) {
    pushRejection(rejected, 'transport', 'no source', targetNode.id)
    return null
  }

  const transportAircraft = draft.coalitions[coalition].aircraftTypes.Transport
  const preferredType = targetNode.supply.status === 'critical' ? 'CH-47D' : 'C-130'
  const aircraftType = transportAircraft.includes(preferredType)
    ? (preferredType as AircraftName)
    : pickAircraft(draft, coalition, 'Transport')
  if (!aircraftType) {
    pushRejection(rejected, 'transport', 'no aircraft')
    return null
  }

  const cargoCapacity =
    aircraftType === 'C-130'
      ? config.packages.Transport.c130CargoCapacity
      : config.packages.Transport.ch47CargoCapacity
  const cargoAmount = Math.min(cargoCapacity, targetNode.supply.max - targetNode.supply.current)
  if (cargoAmount <= 0) {
    pushRejection(rejected, 'transport', 'no target', targetNode.id)
    return null
  }

  const transportType =
    targetNode.supply.status === 'critical'
      ? 'emergency'
      : source.type === 'airdrome' && targetNode.type === 'airdrome'
        ? 'strategic'
        : 'tactical'

  return {
    id: createPlanId('transport', targetNode.id),
    kind: 'transport',
    type: 'Transport Package',
    coalition,
    priority: 45 + Math.round(targetNode.urgency * 30),
    reason: 'Supply node needs resupply',
    targetId: targetNode.id,
    targetObjectiveId: targetNode.id,
    targetType: 'supply',
    tot: addMinutes(draft.time, 25),
    flights: [
      {
        role: 'transport',
        task: 'Transport',
        aircraftType,
        homeBase: {
          name: source.id,
          position: source.position,
          runwayAngle: source.runwayAngle
        },
        targetPosition: targetNode.position,
        transport: {
          sourceNode: source.id,
          destinationNode: targetNode.id,
          destinationPosition: targetNode.position,
          cargoAmount,
          transportType
        }
      }
    ]
  }
}
