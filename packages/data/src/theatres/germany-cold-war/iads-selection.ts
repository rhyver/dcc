import type { GermanyIadsSite } from './iads'

/**
 * The Sentry import holds the full historical laydown: about 80 SAM sites a side. Other campaigns
 * field at most a dozen, so Fulda Gap uses this subset, which covers the contested towns, the main
 * airfields, and both goals (Leipzig and Frankfurt).
 *
 * SA-2, SA-3, and Hawk sites stay in every era from Vietnam on. Keep enough of them that the
 * network still works when the later systems are out of period.
 */
const FIELDED_SITE_IDS: ReadonlySet<string> = new Set([
  // Warsaw Pact SAMs
  'SAM-SA2-6', // Berlin south-east
  'SAM-SA2-20', // Wismar
  'SAM-SA2-24', // Harz
  'SAM-SA2-28', // Gotha
  'SAM-SA3-4', // Laage
  'SAM-SA3-13', // Kothen
  'SAM-SA3-16', // Leipzig
  'SAM-SA3-26', // Berlin north-west
  'SAM-SA5-3', // Burg
  'SAM-SA6-3', // Naumburg
  'SAM-SA6-4', // Erfurt
  'SAM-SA8-3', // Naumburg
  // Warsaw Pact radars and guns
  'EWR-9', // Grevesmuhlen
  'EWR-17', // Weimar
  'EWR-28', // Berlin
  'AAA-2', // Laage
  'AAA-5', // Brandenburg
  'AAA-6', // Potsdam
  'AAA-8', // Eisenach
  'AAA-10', // Naumburg
  'AAA-16', // Bitterfeld
  'AAA-17', // Leipzig
  'AAA-20', // Burg
  // NATO SAMs
  'BSAM-HAWK-8', // Fritzlar
  'BSAM-HAWK-19', // Fulda
  'BSAM-HAWK-24', // Wiesbaden
  'BSAM-HAWK-28', // Hannover
  'BSAM-HAWK-33', // Hamburg
  'BSAM-HAWK-46', // Kiel
  'BSAM-PATRIOT-10', // Hannover
  'BSAM-PATRIOT-14', // Schwalmstadt
  'BSAM-PATRIOT-23', // Bitburg
  'BSAM-ROLAND-2', // Sembach
  'BSAM-ROLAND-6', // Frankfurt
  'BSAM-SHORAD-1', // Ramstein
  // NATO radars
  'BEWR-17', // Kiel
  'BEWR-19', // Fritzlar
  'BEWR-23' // Hahn
])

/** Trucks and close-in guns stand beside the battery or radar they serve. */
const SUPPORT_RADIUS_METERS = 1_500

export function selectFieldedGermanyIadsSites(sites: readonly GermanyIadsSite[]) {
  const defended = sites.filter(
    (site) => (site.kind === 'sam' || site.kind === 'ewr') && FIELDED_SITE_IDS.has(site.id)
  )
  return sites.filter((site) => {
    if (site.kind === 'hq' || site.kind === 'airbase') return true
    if (site.kind !== 'support') return FIELDED_SITE_IDS.has(site.id)
    return defended.some(
      (other) =>
        other.coalition === site.coalition &&
        Math.hypot(other.x - site.x, other.y - site.y) <= SUPPORT_RADIUS_METERS
    )
  })
}
