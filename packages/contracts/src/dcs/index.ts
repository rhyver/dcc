import { aircraft } from './aircraft'
import { aircraftName, builtinAircraftName } from './aircraft-name'
import { coalition } from './coalition'
import { l10n } from './l10n'
import { loadout } from './loadout'
import * as mission from './mission'
import { options } from './options'
import { warehouses, warehouseState } from './warehouses'

export const dcs = {
  aircraft,
  aircraftName,
  builtinAircraftName,
  loadout,
  ...mission,
  options,
  warehouses,
  warehouseState,
  l10n,
  coalition
}
