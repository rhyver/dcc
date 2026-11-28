import type { schemas } from '@dcc/contracts'
import type * as z from 'zod'

type Airframe = z.infer<typeof schemas.campaign.careerAirframe>
type Usage = NonNullable<Airframe['usage']>

/** Game balance rates in integrity fractions, separate from DCS combat damage. */
export const AIRCRAFT_WEAR_RATES = {
  perFlightHour: 0.0025,
  perCycle: 0.00025,
  perWeaponReleased: 0.00002,
  perGunRound: 0.0000002,
  perOverstressGSecond: 0.0002,
  perHardLanding: 0.005
}

/** Called once when a career sortie is settled, never during live state-file polling. */
export function applyAircraftWear(airframe: Airframe, usage: Usage | undefined) {
  if (!usage) return undefined // Old mission files do not invent usage or charge wear.
  const rates = AIRCRAFT_WEAR_RATES
  const wear = {
    flight: (usage.flightSeconds / 3600) * rates.perFlightHour,
    cycles: (usage.takeoffs + usage.landings) * rates.perCycle,
    weapons:
      usage.weaponsReleased * rates.perWeaponReleased + usage.gunRoundsFired * rates.perGunRound,
    overstress: usage.overstressGSeconds * rates.perOverstressGSecond,
    landing: usage.hardLandings * rates.perHardLanding
  }
  airframe.integrity = Math.max(
    0,
    airframe.integrity - Object.values(wear).reduce((sum, value) => sum + value, 0)
  )
  airframe.lastSortieWear = wear
  const previous = airframe.usage
  airframe.usage = previous
    ? {
        flightSeconds: previous.flightSeconds + usage.flightSeconds,
        takeoffs: previous.takeoffs + usage.takeoffs,
        landings: previous.landings + usage.landings,
        weaponsReleased: previous.weaponsReleased + usage.weaponsReleased,
        gunRoundsFired: previous.gunRoundsFired + usage.gunRoundsFired,
        peakG: Math.max(previous.peakG, usage.peakG),
        minG: Math.min(previous.minG, usage.minG),
        overstressGSeconds: previous.overstressGSeconds + usage.overstressGSeconds,
        hardLandings: previous.hardLandings + usage.hardLandings,
        maxLandingSinkRate: Math.max(previous.maxLandingSinkRate, usage.maxLandingSinkRate)
      }
    : { ...usage }
  return wear
}
