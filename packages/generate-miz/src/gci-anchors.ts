import type { schemas } from '@dcc/contracts'
import {
  campaignHasFulcrumClient,
  campaignIadsEra,
  GCI_PICTURE_RADAR_TYPES,
  GCI_RADAR_LINK_METERS,
  getGermanyIadsSites,
  isGermanyIadsTheatre,
  livingGermanyIadsSite,
  planCampaignGciStations
} from '@dcc/data'
import type * as z from 'zod'
type Campaign = z.infer<typeof schemas.campaign.campaign>
type Theatre = z.infer<typeof schemas.theatre>
const usefulGciRadar = (type: string) => GCI_PICTURE_RADAR_TYPES.has(type)
export function gciPictureAnchors(campaign: Campaign, theatre: Theatre) {
  const sites = new Set<string>()
  const ewrs = new Set<string>()
  if (campaign.campaignParams?.worldMode !== 'bubble') return { sites, ewrs }
  if (campaign.campaignParams?.gci === false) return { sites, ewrs }

  const planned = planCampaignGciStations(campaign, theatre)
  const stations = [
    ...(campaignHasFulcrumClient(campaign) ? planned.player : []),
    ...planned.opponent
  ]
  const germanySites = isGermanyIadsTheatre(theatre.name)
    ? getGermanyIadsSites(campaignIadsEra(campaign)).filter(
        (site) => site.kind === 'ewr' && livingGermanyIadsSite(site, campaign.germanyIadsDeadUnits)
      )
    : []

  for (const station of stations) {
    let bestSite: { id: string; distance: number } | undefined
    for (const site of germanySites) {
      if (site.coalition !== station.coalition) continue
      if (!site.units.some((unit) => usefulGciRadar(unit.type))) continue
      const distance = Math.hypot(site.x - station.position.x, site.y - station.position.y)
      if (distance > GCI_RADAR_LINK_METERS) continue
      if (!bestSite || distance < bestSite.distance) bestSite = { id: site.id, distance }
    }
    if (bestSite) {
      sites.add(bestSite.id)
      continue
    }

    let bestEwr: { id: string; distance: number } | undefined
    for (const ewr of campaign.coalitions[station.coalition].ewrGroups ?? []) {
      if (ewr.destroyed || !usefulGciRadar(ewr.type)) continue
      const distance = Math.hypot(
        ewr.position.x - station.position.x,
        ewr.position.y - station.position.y
      )
      if (distance > GCI_RADAR_LINK_METERS) continue
      if (!bestEwr || distance < bestEwr.distance) bestEwr = { id: ewr.id, distance }
    }
    if (bestEwr) ewrs.add(bestEwr.id)
  }

  return { sites, ewrs }
}
