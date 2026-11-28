import { config } from '@dcc/contracts'
import { isLowCeiling } from '@dcc/data'

import { ensureVirtualSupply, getFlightLogisticsCost, getNodeSupply } from '../../../update-supply'
import { isLogisticsStructure } from '../../../logistics-interdiction'
import { priorityScore } from '../../../commander-priorities'
import type {
  Campaign,
  Coalition,
  OperationProfile,
  AtoPackageKind,
  FlightPlanDescriptor,
  AtoPackagePlan,
  RejectedAtoPackage,
  AtoPlannerPolicy
} from './types'
import {
  scaledMaxActive,
  activeTaskCount,
  activeAircraftCount,
  getFlightAircraftCount,
  getPlanAircraftCount
} from './availability'
import { pushRejection } from './plan-helpers'

type LogisticsBudget = {
  supply: number
  fuel: number
  munitions: number
  repair: number
}

function getFlightLogisticsBudget(flight: FlightPlanDescriptor): LogisticsBudget {
  const aircraftCount = getFlightAircraftCount(flight)
  return getFlightLogisticsCost(flight.task, aircraftCount)
}

function getAirbaseLogisticsBudget(
  draft: Campaign,
  coalition: Coalition,
  airbaseName: string,
  remainingByAirbase: Map<string, LogisticsBudget>
): LogisticsBudget | null {
  const cached = remainingByAirbase.get(airbaseName)
  if (cached) return cached

  const supply = getNodeSupply(draft, coalition, airbaseName)
  if (!supply) return null

  ensureVirtualSupply(supply, draft.coalitions[coalition].airdromeNames.includes(airbaseName))
  const budget = {
    supply: supply.current,
    fuel: supply.fuel?.current ?? 0,
    munitions: supply.munitions?.current ?? 0,
    repair: supply.repair?.current ?? 0
  }
  remainingByAirbase.set(airbaseName, budget)
  return budget
}

function reservePlanLogistics(
  draft: Campaign,
  coalition: Coalition,
  plan: AtoPackagePlan,
  remainingByAirbase: Map<string, LogisticsBudget>
): boolean {
  const reservations: Array<{ budget: LogisticsBudget; cost: LogisticsBudget }> = []

  for (const flight of plan.flights) {
    const budget = getAirbaseLogisticsBudget(
      draft,
      coalition,
      flight.homeBase.name,
      remainingByAirbase
    )
    if (!budget) continue

    const cost = getFlightLogisticsBudget(flight)
    if (
      budget.supply < cost.supply ||
      budget.fuel < cost.fuel ||
      budget.munitions < cost.munitions ||
      budget.repair < cost.repair
    ) {
      return false
    }
    reservations.push({ budget, cost })
  }

  for (const reservation of reservations) {
    reservation.budget.supply -= reservation.cost.supply
    reservation.budget.fuel -= reservation.cost.fuel
    reservation.budget.munitions -= reservation.cost.munitions
    reservation.budget.repair -= reservation.cost.repair
  }

  return true
}

export function applyVariantDefaults(
  plan: AtoPackagePlan,
  profile: OperationProfile
): AtoPackagePlan {
  if (plan.variantId) return plan

  if (plan.kind === 'cap') {
    if (profile.archetype === 'defense-crisis') {
      return {
        ...plan,
        variantId: 'point-defense-cap',
        variantLabel: 'Point Defense CAP',
        reason: 'Protect vulnerable friendly airspace'
      }
    }
    if (profile.archetype === 'air-superiority') {
      return {
        ...plan,
        variantId: 'forward-sweep',
        variantLabel: 'Forward Sweep',
        reason: 'Contest forward enemy airspace'
      }
    }
    return {
      ...plan,
      variantId: 'barrier-cap',
      variantLabel: 'Barrier CAP',
      reason: plan.reason
    }
  }

  if (plan.kind === 'strike' || plan.kind === 'strategicStrike') {
    if (isLogisticsStructure(plan.targetType) || profile.archetype === 'attrition') {
      return {
        ...plan,
        variantId: 'logistics-strike',
        variantLabel: 'Logistics Strike',
        reason: 'Attack enemy logistics and repair capacity'
      }
    }
    if (plan.kind === 'strategicStrike' || profile.archetype === 'air-superiority') {
      return {
        ...plan,
        variantId: 'deep-interdiction',
        variantLabel: 'Deep Interdiction',
        reason: plan.reason
      }
    }
    return {
      ...plan,
      variantId: 'frontline-raid',
      variantLabel: 'Frontline Raid',
      reason: plan.reason
    }
  }

  if (plan.kind === 'dead') {
    return {
      ...plan,
      variantId: 'standalone-dead',
      variantLabel: 'Standalone DEAD',
      reason: plan.reason
    }
  }

  return plan
}

const LOW_CEILING_KINDS = new Set<AtoPackageKind>([
  'cas',
  'strike',
  'strategicStrike',
  'oca',
  'dead'
])

export function scoreCandidate(
  draft: Campaign,
  coalition: Coalition,
  plan: AtoPackagePlan,
  profile: OperationProfile
) {
  let score = plan.priority + priorityScore(draft, coalition, plan)

  // Under a low cloud deck visual and laser attacks need to dive under it: hold them back.
  if (isLowCeiling(draft.weather) && LOW_CEILING_KINDS.has(plan.kind)) {
    score -= draft.weather?.pattern === 'rain' ? 30 : 20
  }

  if (profile.archetype === 'defense-crisis') {
    if (
      plan.variantId === 'defensive-cas' ||
      plan.variantId === 'troops-in-contact' ||
      plan.variantId === 'on-call-cas'
    )
      score += 18
    if (plan.kind === 'intercept') score += 22
    if (plan.variantId === 'point-defense-cap') score += 8
    if (plan.variantId === 'havcap') score += 8
    if (plan.variantId === 'ambush-cap') score += 12
    if (plan.variantId === 'deep-interdiction' || plan.kind === 'strategicStrike') score -= 20
  }
  if (profile.archetype === 'breakthrough') {
    if (plan.kind === 'cas' || plan.variantId === 'frontline-raid') score += 10
    if (plan.variantId === 'bai') score += 6
    if (plan.kind === 'oca') score += 12
    if (plan.kind === 'sweep') score += 10
    if (plan.kind === 'dead') score += 5
  }
  if (profile.archetype === 'attrition') {
    if (plan.variantId === 'logistics-strike' || plan.kind === 'dead') score += 12
    if (plan.variantId === 'road-cut') score += 10
    if (plan.variantId === 'bai' || plan.variantId === 'armed-recon') score += 5
  }
  if (profile.archetype === 'air-superiority') {
    if (plan.kind === 'cap' || plan.kind === 'dead' || plan.kind === 'oca') score += 14
    if (plan.kind === 'awacs') score += 16
    if (plan.kind === 'intercept') score += 8
    if (plan.kind === 'sweep') score += 14
    if (plan.kind === 'cas') score -= 6
  }
  if (profile.archetype === 'defense-crisis' && plan.kind === 'awacs') score += 6
  if (profile.tempo === 'cautious') score -= plan.flights.length * 3
  if (profile.tempo === 'surge') score += 4

  return score + Math.random() * 4
}

export function admitCandidates(
  draft: Campaign,
  coalition: Coalition,
  candidates: AtoPackagePlan[],
  rejected: RejectedAtoPackage[],
  policy: AtoPlannerPolicy
) {
  const admitted: AtoPackagePlan[] = []
  const activePackages = draft.coalitions[coalition].packages.filter(
    (pkg) => pkg.status === 'active'
  )
  let packageBudget = Math.max(0, policy.maxActivePackages - activePackages.length)
  let aircraftBudget = Math.max(0, policy.maxActiveAircraft - activeAircraftCount(draft, coalition))
  const admittedTargets = new Set<string>()
  const remainingLogisticsByAirbase = new Map<string, LogisticsBudget>()
  let capPairsLeft = Math.max(
    0,
    scaledMaxActive(draft, config.packages.CAP.maxActive[coalition]) -
      activeTaskCount(draft, coalition, 'CAP')
  )

  for (const candidate of candidates) {
    if (admitted.length >= policy.maxNewPackagesPerLogicTick || packageBudget <= 0) {
      pushRejection(rejected, candidate.kind, 'budget exhausted', candidate.targetId)
      continue
    }
    if (admittedTargets.has(candidate.targetId)) {
      pushRejection(rejected, candidate.kind, 'duplicate target', candidate.targetId)
      continue
    }

    const capPairs =
      candidate.kind === 'cap'
        ? candidate.flights.filter((flight) => flight.task === 'CAP').length
        : 0
    if (capPairs > capPairsLeft) {
      pushRejection(rejected, candidate.kind, 'budget exhausted', candidate.targetId)
      continue
    }

    const aircraftCount = getPlanAircraftCount(candidate)
    if (aircraftCount > aircraftBudget) {
      pushRejection(rejected, candidate.kind, 'budget exhausted', candidate.targetId)
      continue
    }
    if (
      candidate.kind !== 'relocate' &&
      !reservePlanLogistics(draft, coalition, candidate, remainingLogisticsByAirbase)
    ) {
      pushRejection(rejected, candidate.kind, 'supply blocked', candidate.targetId)
      continue
    }

    admitted.push(candidate)
    admittedTargets.add(candidate.targetId)
    aircraftBudget -= aircraftCount
    packageBudget -= 1
    capPairsLeft -= capPairs
  }

  return admitted
}

export function dropDeadCoveredByStrike(plans: AtoPackagePlan[]) {
  const covered = new Set<string>()
  for (const plan of plans) {
    if (plan.kind !== 'strike' && plan.kind !== 'strategicStrike' && plan.kind !== 'oca') continue
    for (const flight of plan.flights) {
      if ((flight.task === 'SEAD' || flight.task === 'DEAD') && flight.target?.id) {
        covered.add(flight.target.id)
      }
    }
  }

  return plans.filter((plan) => plan.kind !== 'dead' || !covered.has(plan.targetId))
}
