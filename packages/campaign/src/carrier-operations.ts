import { schemas } from '@dcc/contracts'
import * as z from 'zod'

type Aircraft = z.infer<typeof schemas.dcs.aircraft>
type Campaign = z.infer<typeof schemas.campaign.campaign>
type Coalition = z.infer<typeof schemas.coalition>
type NavalGroup = z.infer<typeof schemas.navalGroup>
export type CarrierType = z.infer<typeof schemas.carrierType>

export const HMS_INVINCIBLE_UNIT_TYPE = 'hms_invincible'
export const LHA_TARAWA_UNIT_TYPE = 'LHA_Tarawa'
export const HARRIER_CARRIER_UNIT_TYPES = new Set([HMS_INVINCIBLE_UNIT_TYPE, LHA_TARAWA_UNIT_TYPE])
export const DEFAULT_SUPERCARRIER_UNIT_TYPE = 'CVN_71'
export const SUPERCARRIER_UNIT_TYPES = new Set(['CVN_71', 'CVN_72', 'CVN_73', 'CVN_75'])
const STANDARD_CARRIER_UNIT_TYPE = 'Stennis'
export const CATAPULT_CARRIER_UNIT_TYPES = new Set([
  ...SUPERCARRIER_UNIT_TYPES,
  STANDARD_CARRIER_UNIT_TYPE
])
const navalGroupsSchema = schemas.navalGroup.array()

export function createCampaignNavalGroups(
  scenarioGroups: NavalGroup[] | undefined,
  carrierType: CarrierType = 'supercarrier'
) {
  const groups = navalGroupsSchema.parse(scenarioGroups ?? [])
  if (carrierType === 'standard') {
    const replaceSupercarrier = (type: string) =>
      SUPERCARRIER_UNIT_TYPES.has(type) ? STANDARD_CARRIER_UNIT_TYPE : type

    for (const group of groups) {
      if (group.role !== 'carrier') continue
      group.unitTypes = group.unitTypes.map(replaceSupercarrier)
      for (const unit of group.units ?? []) {
        unit.type = replaceSupercarrier(unit.type)
      }
    }
  }
  return groups
}

export function requiresCatapultCarrier(
  aircraft: Pick<Aircraft, 'carrierCapable' | 'isHelicopter' | 'name'>
) {
  return aircraft.carrierCapable && !aircraft.isHelicopter && aircraft.name !== 'AV8BNA'
}

export function ensureCatapultCarrierForAircraft(
  campaign: Campaign,
  coalition: Coalition,
  aircraft: Pick<Aircraft, 'carrierCapable' | 'isHelicopter' | 'name'>
) {
  if (!requiresCatapultCarrier(aircraft)) return false

  const carrierGroup = (campaign.coalitions[coalition].navalGroups ?? []).find(
    (group) =>
      group.role === 'carrier' &&
      group.state !== 'sunk' &&
      group.unitTypes.some((unitType) => HARRIER_CARRIER_UNIT_TYPES.has(unitType))
  )
  return carrierGroup ? ensureCatapultCarrierInGroup(carrierGroup) : false
}

export function ensureCatapultCarrierInGroup(carrierGroup: NavalGroup) {
  if (carrierGroup.state === 'sunk') return false

  const existingUnit = carrierGroup.units?.find((unit) =>
    CATAPULT_CARRIER_UNIT_TYPES.has(unit.type)
  )
  const listedType = carrierGroup.unitTypes.find((type) => CATAPULT_CARRIER_UNIT_TYPES.has(type))
  const unitType = existingUnit?.type ?? listedType ?? DEFAULT_SUPERCARRIER_UNIT_TYPE
  let changed = false
  if (!listedType) {
    carrierGroup.unitTypes.push(unitType)
    changed = true
  }
  if (carrierGroup.units && !existingUnit) {
    carrierGroup.units.push({
      id: `${carrierGroup.id}-supercarrier`,
      type: unitType,
      damage: 0,
      ammunition: 1,
      fuel: 1,
      state: 'operational'
    })
    changed = true
  }

  return changed
}

/**
 * Ensures flights from Harrier carrier groups have a catapult deck when required.
 */
export function ensureCatapultCarriersForFlightGroups(
  campaign: Campaign,
  findAircraft: (
    aircraftName: string
  ) => Pick<Aircraft, 'carrierCapable' | 'isHelicopter' | 'name'> | undefined
) {
  let changed = false
  for (const coalition of ['player', 'opponent'] as const) {
    const { flightGroups, navalGroups } = campaign.coalitions[coalition]
    for (const flightGroup of flightGroups) {
      const homeCarrier = navalGroups?.find(
        (group) =>
          group.id === flightGroup.homeBase &&
          group.role === 'carrier' &&
          group.unitTypes.some((unitType) => HARRIER_CARRIER_UNIT_TYPES.has(unitType))
      )
      if (!homeCarrier) continue

      for (const aircraft of flightGroup.aircrafts) {
        const definition = findAircraft(aircraft.aircraftName)
        if (
          definition &&
          requiresCatapultCarrier(definition) &&
          ensureCatapultCarrierInGroup(homeCarrier)
        ) {
          changed = true
        }
      }
    }
  }
  return changed
}
