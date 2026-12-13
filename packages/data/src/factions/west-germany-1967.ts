import { schemas } from '@dcc/contracts'
import * as z from 'zod'

/** Luftwaffe in the late 1960s: F-104G Starfighters, the last Sabres, Hueys and transports. */
export const WestGermany1967: z.infer<typeof schemas.faction> = {
  id: 'west-germany-1967',
  countryName: 'Germany',
  name: 'West Germany 1967',
  year: 1967,
  playable: true,
  aircraftTypes: {
    DEAD: [],
    AWACS: [],
    CAP: ['F-104G', 'F-86F Sabre'],
    Escort: ['F-86F Sabre'],
    'Pinpoint Strike': ['F-104G'],
    'Strategic Strike': [],
    CAS: ['F-104G', 'F-86F Sabre'],
    CSAR: ['UH-1H'],
    CASEVAC: ['UH-1H'],
    'Troop Extraction': ['UH-1H'],
    'Air Assault': ['UH-1H'],
    SEAD: [],
    'Antiship Strike': [],
    'Fighter Sweep': [],
    'Ground Attack': ['F-86F Sabre'],
    'Runway Attack': [],
    Transport: ['C-130'],
    Refueling: [],
    RescueHelo: ['UH-1H'],
    AFAC: [],
    Intercept: [],
    Training: [],
    ECM: []
  },
  color: 'blue',
  templateName: 'West Germany - 1967'
}
