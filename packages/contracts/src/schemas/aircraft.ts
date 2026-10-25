import * as z from 'zod'

import { dcs } from '../dcs'
import { radioPlan } from './radio-plan'

export const aircraft = z.object({
  id: z.string(),
  unitName: z.string(),
  aircraftName: dcs.aircraftName,
  client: z.boolean().optional(),
  addedForClient: z.boolean().optional(),
  skill: z.enum(['Average', 'Good', 'High', 'Excellent']).optional(),
  pylons: z.array(z.object({ num: z.number().int(), CLSID: z.string() })).optional(),
  failures: z
    .array(z.object({ id: z.string(), label: z.string(), afterMinutes: z.number().int().min(0) }))
    .optional(),
  careerAirframeId: z.string().optional(),
  radioPlan: radioPlan.optional()
})
