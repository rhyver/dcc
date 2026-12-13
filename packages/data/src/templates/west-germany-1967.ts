import { schemas } from '@dcc/contracts'
import * as z from 'zod'

/** Bundeswehr in the late 1960s: Leopard 1 and M113, Hawk batteries, no Gepard or Roland yet. */
export const WestGermany1967Template: z.infer<typeof schemas.template> = {
  name: 'West Germany - 1967',
  countryName: 'Germany',
  era: 'Vietnam',
  groundUnitTypes: {
    SAM: ['Hawk'],
    Vehicle: ['Leopard1A3', 'M-113'],
    Infantry: ['Soldier M4'],
    'Shorad Vehicle': ['Vulcan'],
    'Shorad Infantry': ['M45_Quadmount'],
    EWS: ['FPS-117']
  }
}
