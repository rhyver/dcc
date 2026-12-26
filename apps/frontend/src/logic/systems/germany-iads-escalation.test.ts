import { describe, expect, test } from 'vitest'
import { campaignIadsEra, findGermanyIadsSite, getGermanyIadsSites } from '@dcc/data'

describe('Germany IADS escalation ladder', () => {
  test('Korea fields S-60 AAA on the SA-2 and Hawk hills', () => {
    const sites = getGermanyIadsSites('Korea')
    const sa2 = sites.find((site) => site.id === 'SAM-SA2-6')
    const hawk = sites.find((site) => site.id === 'BSAM-HAWK-19')
    const patriot = sites.find((site) => site.id === 'BSAM-PATRIOT-14')

    expect(sa2?.kind).toBe('aaa')
    expect(sa2?.units.some((unit) => unit.type === 'S-60_Type59_Artillery')).toBe(true)
    expect(sa2?.units.some((unit) => unit.type === 'S_75M_Volhov')).toBe(false)
    expect(hawk?.kind).toBe('aaa')
    expect(hawk?.units.some((unit) => unit.type === 'S-60_Type59_Artillery')).toBe(true)
    expect(patriot).toBeUndefined()
  })

  test('Vietnam restores Hawk and SA-2 batteries and period search radars', () => {
    const sites = getGermanyIadsSites('Vietnam')
    const sa2 = sites.find((site) => site.id === 'SAM-SA2-6')
    const hawk = sites.find((site) => site.id === 'BSAM-HAWK-19')
    const ewr = sites.find((site) => site.id === 'EWR-17')
    const patriot = sites.find((site) => site.id === 'BSAM-PATRIOT-14')

    expect(sa2?.kind).toBe('sam')
    expect(sa2?.units.some((unit) => unit.type === 'S_75M_Volhov')).toBe(true)
    expect(hawk?.campaignType).toBe('Hawk')
    expect(ewr?.units[0]?.type).toBe('p-19 s-125 sr')
    expect(patriot).toBeUndefined()
  })

  test('Modern puts S-300 on the SA-2 hills and keeps the SA-6 belt', () => {
    const sites = getGermanyIadsSites('Modern')
    const sa2 = sites.find((site) => site.id === 'SAM-SA2-6')
    expect(sa2?.campaignType).toBe('SA-10-300')
    expect(sa2?.units.some((unit) => unit.type.startsWith('S-300PS'))).toBe(true)
    expect(sa2?.units.some((unit) => unit.type === 'S_75M_Volhov')).toBe(false)
    expect(sites.find((site) => site.id === 'SAM-SA6-4')?.campaignType).toBe('SA-6')
    expect(sites.find((site) => site.id === 'SAM-SA3-16')).toBeDefined()
    expect(sites.find((site) => site.id === 'BSAM-PATRIOT-14')?.kind).toBe('sam')
  })

  test.each(['Vietnam', 'Late CW', 'Modern'])(
    '%s fields no more SAM sites and radars a side than the other campaigns',
    (era) => {
      const sites = getGermanyIadsSites(era)
      for (const coalition of ['player', 'opponent'] as const) {
        const own = sites.filter((site) => site.coalition === coalition)
        const sams = own.filter((site) => site.kind === 'sam').length
        expect(sams).toBeGreaterThanOrEqual(4)
        expect(sams).toBeLessThanOrEqual(12)
        expect(own.filter((site) => site.kind === 'ewr').length).toBeLessThanOrEqual(3)
      }
    }
  )

  test('a site that is no longer fielded still resolves for saves that target it', () => {
    expect(getGermanyIadsSites('Late CW').some((site) => site.id === 'SAM-SA2-1')).toBe(false)
    expect(findGermanyIadsSite('SAM-SA2-1')).toBeDefined()
  })

  test('does not stack cloned airbase aircraft on the same parking spot', () => {
    const vietnam = getGermanyIadsSites('Vietnam')
    const lateCw = getGermanyIadsSites('Late CW')

    expect(vietnam.some((site) => site.units[0]?.type === 'Mi-8MT')).toBe(true)
    expect(getGermanyIadsSites('Korea').some((site) => site.units[0]?.type === 'Mi-8MT')).toBe(
      false
    )

    for (const sites of [vietnam, lateCw, getGermanyIadsSites('Modern')]) {
      const parking = sites
        .filter((site) => site.kind === 'airbase')
        .map((site) => {
          const unit = site.units[0]
          return `${unit?.type}:${Math.round((unit?.x ?? site.x) * 1000)}:${Math.round((unit?.y ?? site.y) * 1000)}`
        })
      expect(parking).toHaveLength(new Set(parking).size)
    }

    expect(lateCw.find((site) => site.id === 'Static Mi-8MTV2-1')).toBeDefined()
    expect(lateCw.find((site) => site.id === 'Static Mi-8MTV2-1-1')).toBeUndefined()
  })

  test('IADS follows Escalation stage even if campaign.era is Late CW', () => {
    const era = campaignIadsEra({
      era: 'Late CW',
      escalation: { enabled: true, stage: 'Korea' }
    })
    expect(era).toBe('Korea')
    expect(getGermanyIadsSites(era).find((site) => site.id === 'BSAM-PATRIOT-14')).toBeUndefined()
  })
})
