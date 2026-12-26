import { schemas } from '@dcc/contracts'
import { produce } from 'immer'
import { describe, expect, test } from 'vitest'
import type * as z from 'zod'

import { updateCampaignDeadline } from './campaign-deadline'

type Campaign = z.infer<typeof schemas.campaign.campaign>

const at = new Date('1985-06-15T12:00:00Z')

function campaign(overrides: Partial<Campaign> = {}): Campaign {
  return { time: at, logs: [], scenarioId: 'fulda-gap', ...overrides } as unknown as Campaign
}

describe('deadline', () => {
  test('Fulda gets thirty days, then the war ends in a stalemate', () => {
    let next = produce(campaign(), (draft) => updateCampaignDeadline(draft))
    expect(next.deadline?.getTime()).toBe(at.getTime() + 30 * 24 * 3_600_000)

    next = produce(next, (draft) => {
      draft.time = new Date(at.getTime() + 31 * 24 * 3_600_000)
      updateCampaignDeadline(draft)
    })
    expect(next.status).toBe('stalemate')
  })

  test('escalation campaigns run on their eras, without a deadline', () => {
    const next = produce(
      campaign({ escalation: { enabled: true } } as Partial<Campaign>),
      (draft) => updateCampaignDeadline(draft)
    )
    expect(next.deadline).toBeUndefined()
  })
})
