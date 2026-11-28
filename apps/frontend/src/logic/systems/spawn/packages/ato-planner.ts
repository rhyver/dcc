import { coalitionOperationProfile } from '@dcc/data'

import type { SpawnContext } from './common'
import { isPlanSuppressed } from '../../commander-priorities'
import { makeAntiShipPlan } from './antiship'
import {
  type Campaign,
  type Coalition,
  type OperationProfile,
  type AtoPackagePlan,
  type RejectedAtoPackage,
  type AtoPlannerPolicy,
  type AtoPlannerResult,
  defaultAtoPlannerPolicy
} from './ato/types'
import { pushRejection } from './ato/plan-helpers'
import {
  makeCapPlan,
  makeHavcapPlan,
  makeAmbushPlan,
  makeInterceptPlan,
  makeSweepPlan
} from './ato/counter-air-plans'
import { makeAwacsPlan, makeEcmPlan } from './ato/orbit-plans'
import { makeStrikePlan, makeDeadPlan, makeOcaPlan, makeRoadCutPlan } from './ato/strike-plans'
import { makeCasPlans } from './ato/cas-plans'
import { makeRelocatePlan, makeTransportPlan } from './ato/transport-plans'
import {
  applyVariantDefaults,
  scoreCandidate,
  admitCandidates,
  dropDeadCoveredByStrike
} from './ato/admission'

export { defaultAtoPlannerPolicy } from './ato/types'
export type {
  AtoPackageKind,
  AtoRejectionReason,
  AtoPackagePlan,
  RejectedAtoPackage,
  AtoPlannerPolicy,
  AtoPlannerResult
} from './ato/types'
export { commitAtoPackages } from './ato/commit'
export { requestPackageSupport } from './ato/package-support'
export type { SupportRequest } from './ato/package-support'

function getDefaultOperationProfile(draft: Campaign, coalition: Coalition): OperationProfile {
  return coalitionOperationProfile(draft, coalition)
}

export function planAtoPackages(
  draft: Campaign,
  coalition: Coalition,
  context: SpawnContext,
  policy: AtoPlannerPolicy = defaultAtoPlannerPolicy
): AtoPlannerResult {
  const rejected: RejectedAtoPackage[] = []
  const profile = getDefaultOperationProfile(draft, coalition)
  const candidates = dropDeadCoveredByStrike(
    [
      makeCapPlan(draft, coalition, context, rejected),
      makeAntiShipPlan(draft, coalition, context, rejected),
      makeHavcapPlan(draft, coalition, context, rejected),
      makeAmbushPlan(draft, coalition, context, rejected),
      makeInterceptPlan(draft, coalition, context, rejected),
      makeRelocatePlan(draft, coalition, context, rejected),
      makeSweepPlan(draft, coalition, context, rejected),
      makeAwacsPlan(draft, coalition, context, rejected),
      makeEcmPlan(draft, coalition, context, rejected),
      makeStrikePlan(draft, coalition, context, 'Pinpoint Strike', rejected),
      makeRoadCutPlan(draft, coalition, context, rejected),
      makeStrikePlan(draft, coalition, context, 'Strategic Strike', rejected),
      makeDeadPlan(draft, coalition, context, rejected),
      makeOcaPlan(draft, coalition, context, rejected),
      ...makeCasPlans(draft, coalition, context, rejected),
      makeTransportPlan(draft, coalition, context, rejected, policy)
    ].filter((plan): plan is AtoPackagePlan => {
      if (plan == null) return false
      if (!isPlanSuppressed(draft, coalition, plan)) return true
      pushRejection(rejected, plan.kind, 'commander priority', plan.targetId)
      return false
    })
  )
    .map((plan) => applyVariantDefaults(plan, profile))
    .sort(
      (a, b) =>
        scoreCandidate(draft, coalition, b, profile) - scoreCandidate(draft, coalition, a, profile)
    )

  return {
    candidates,
    admitted: admitCandidates(draft, coalition, candidates, rejected, policy),
    rejected
  }
}
