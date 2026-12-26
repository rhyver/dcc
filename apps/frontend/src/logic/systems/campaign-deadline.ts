import { schemas } from '@dcc/contracts'
import { scenarios } from '@dcc/data'
import type * as z from 'zod'

import { logCampaignAction } from '@/logic/simulation-log'

type Campaign = z.infer<typeof schemas.campaign.campaign>

const HOUR_MS = 3_600_000

/**
 * Sets the deadline from the scenario on first use (a campaign saved before deadlines starts its
 * clock now) and ends the war in a stalemate once it passes. Escalation campaigns have no deadline.
 */
export function updateCampaignDeadline(draft: Campaign) {
  if ((draft.status ?? 'active') !== 'active') return
  if (draft.escalation?.enabled) return
  if (!draft.deadline) {
    const days = scenarios.find((entry) => entry.id === draft.scenarioId)?.durationDays
    if (!days) return
    draft.deadline = new Date(draft.time.getTime() + days * 24 * HOUR_MS)
    return
  }
  if (draft.time.getTime() < new Date(draft.deadline).getTime()) return
  draft.timeMultiplier = 0
  draft.status = 'stalemate'
  logCampaignAction(draft, 'player', 'Campaign ended in a stalemate: the deadline passed')
}
