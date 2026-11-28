import type { schemas } from '@dcc/contracts'
import { getAircraftProfile } from '@dcc/data'
import type * as z from 'zod'

/** Conservative gameplay thresholds, not manufacturer-certified aircraft limits. */
export function createCareerTelemetryConfig(campaign: z.infer<typeof schemas.campaign.campaign>) {
  return (campaign.career?.sortie?.members ?? []).map((member) => {
    const airframe = campaign.career?.airframes.find((entry) => entry.id === member.airframeId)
    const role = getAircraftProfile(airframe?.aircraftName ?? '')?.role
    return {
      name: member.unitName,
      positiveGLimit: role === 'helicopter' ? 2.5 : role === 'attack' ? 4 : 6,
      negativeGLimit: role === 'helicopter' ? -0.5 : role === 'attack' ? -1 : -2,
      hardLandingSinkRate: role === 'helicopter' ? 2 : 3
    }
  })
}
