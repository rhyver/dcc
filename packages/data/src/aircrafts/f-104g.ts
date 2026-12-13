import { schemas } from '@dcc/contracts'
import * as z from 'zod'

// Loadouts taken from the reference F-104.miz mission (CAP, Strike and CAS groups).
// Pylons: 1/7 wingtips, 2/6 outboard wing, 3/5 inboard wing, 4 centerline.
const aircraftDefinition: z.infer<typeof schemas.dcs.aircraft> = {
  chaff: 0,
  display_name: 'F-104G Starfighter',
  flare: 0,
  ammo_type: 2,
  gun: 100,
  max_fuel: 2709,
  max_height: 15240,
  max_speed: 2137,
  name: 'F-104G',
  availableTasks: ['CAP', 'Pinpoint Strike', 'CAS'],
  controllable: true,
  isHelicopter: false,
  cruiseAltitude: 6096,
  cruiseSpeed: 240,
  era: 'Vietnam',
  carrierCapable: false,
  // The mission editor defaults the type to VHF AM (124 / 127.5 MHz).
  allowedFrequency: [118, 140],
  loadouts: [
    {
      task: 'default',
      name: 'default',
      displayName: 'Tip tanks, AIM-9J*4',
      pylons: [
        { CLSID: 'LEFT_TIP_TANK_F104', num: 1 },
        { CLSID: '{AIM-9J}', num: 2 },
        { CLSID: '{AIM-9J}', num: 3 },
        { CLSID: '{AIM-9J}', num: 5 },
        { CLSID: '{AIM-9J}', num: 6 },
        { CLSID: 'RIGHT_TIP_TANK_F104', num: 7 }
      ]
    },
    {
      task: 'CAP',
      name: 'CAP',
      displayName: 'Tip tanks, AIM-9J*4',
      pylons: [
        { CLSID: 'LEFT_TIP_TANK_F104', num: 1 },
        { CLSID: '{AIM-9J}', num: 2 },
        { CLSID: '{AIM-9J}', num: 3 },
        { CLSID: '{AIM-9J}', num: 5 },
        { CLSID: '{AIM-9J}', num: 6 },
        { CLSID: 'RIGHT_TIP_TANK_F104', num: 7 }
      ]
    },
    {
      task: 'Pinpoint Strike',
      name: 'Pinpoint Strike',
      displayName: 'Tip tanks, Mk-82*2, Mk-83, AIM-9J*2',
      pylons: [
        { CLSID: 'LEFT_TIP_TANK_F104', num: 1 },
        { CLSID: '{BCE4E030-38E9-423E-98ED-24BE3DA87C32}', num: 2 },
        { CLSID: '{AIM-9J}', num: 3 },
        { CLSID: '{7A44FF09-527C-4B7E-B42B-3F111CFE50FB}', num: 4 },
        { CLSID: '{AIM-9J}', num: 5 },
        { CLSID: '{BCE4E030-38E9-423E-98ED-24BE3DA87C32}', num: 6 },
        { CLSID: 'RIGHT_TIP_TANK_F104', num: 7 }
      ]
    },
    {
      task: 'CAS',
      name: 'CAS',
      displayName: 'Tip tanks, LAU-3 WP*2, Mk-20, AIM-9J*2',
      pylons: [
        { CLSID: 'LEFT_TIP_TANK_F104', num: 1 },
        { CLSID: '{LAU3_FFAR_WP156}', num: 2 },
        { CLSID: '{AIM-9J}', num: 3 },
        { CLSID: '{ADD3FAE1-EBF6-4EF9-8EFC-B36B5DDF1E6B}', num: 4 },
        { CLSID: '{AIM-9J}', num: 5 },
        { CLSID: '{LAU3_FFAR_WP156}', num: 6 },
        { CLSID: 'RIGHT_TIP_TANK_F104', num: 7 }
      ]
    }
  ]
}

export default aircraftDefinition
