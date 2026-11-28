import { schemas } from '@dcc/contracts'
import { describe, expect, test } from 'vitest'
import { applyAircraftWear } from './aircraft-wear'

const zeroUsage = {
  flightSeconds: 0,
  takeoffs: 0,
  landings: 0,
  weaponsReleased: 0,
  gunRoundsFired: 0,
  peakG: 1,
  minG: 1,
  overstressGSeconds: 0,
  hardLandings: 0,
  maxLandingSinkRate: 0
}
function aircraft() {
  return schemas.campaign.careerAirframe.parse({
    id: 'a',
    tailNumber: '01',
    aircraftName: 'F-16C_50',
    condition: 'new',
    integrity: 1,
    location: 'Home',
    status: 'ready',
    acquiredAt: new Date()
  })
}

describe('aircraft operational wear', () => {
  test('a normal undamaged sortie costs condition and retains usage through save/load', () => {
    const airframe = aircraft()
    applyAircraftWear(airframe, { ...zeroUsage, flightSeconds: 3600, takeoffs: 1, landings: 1 })
    expect(airframe.integrity).toBeCloseTo(0.997)
    expect(schemas.campaign.careerAirframe.parse(airframe).usage?.flightSeconds).toBe(3600)
    expect(airframe.lastSortieWear?.flight).toBeGreaterThan(0)
  })
  test('firing more rounds or releasing more weapons increases wear', () => {
    const quiet = aircraft(),
      firing = aircraft()
    applyAircraftWear(quiet, zeroUsage)
    applyAircraftWear(firing, { ...zeroUsage, weaponsReleased: 4, gunRoundsFired: 500 })
    expect(firing.integrity).toBeLessThan(quiet.integrity)
    expect(firing.lastSortieWear?.weapons).toBeGreaterThan(0)
  })
  test('overstress and hard landings add wear beyond routine flight', () => {
    const airframe = aircraft()
    applyAircraftWear(airframe, {
      ...zeroUsage,
      overstressGSeconds: 10,
      hardLandings: 1,
      maxLandingSinkRate: 4
    })
    expect(airframe.lastSortieWear?.overstress).toBeGreaterThan(0)
    expect(airframe.lastSortieWear?.landing).toBeGreaterThan(0)
    expect(airframe.integrity).toBeCloseTo(0.993)
  })
  test('usage accumulates while peak loads retain the extrema', () => {
    const airframe = aircraft()
    applyAircraftWear(airframe, { ...zeroUsage, flightSeconds: 100, peakG: 8, minG: -2 })
    applyAircraftWear(airframe, { ...zeroUsage, flightSeconds: 200, peakG: 3, minG: 0 })
    expect(airframe.usage).toMatchObject({ flightSeconds: 300, peakG: 8, minG: -2 })
  })
  test('legacy mission files do not invent wear and aircraft condition cannot go negative', () => {
    const airframe = aircraft()
    applyAircraftWear(airframe, undefined)
    expect(airframe.usage).toBeUndefined()
    expect(airframe.integrity).toBe(1)
    applyAircraftWear(airframe, { ...zeroUsage, hardLandings: 1000 })
    expect(airframe.integrity).toBe(0)
  })
  test('mission schema preserves telemetry and accepts old and empty Lua records', () => {
    expect(
      schemas.missionState.parse({ missionId: 'm', aircraftUsage: { Own: zeroUsage } })
        .aircraftUsage?.Own
    ).toEqual(zeroUsage)
    expect(schemas.missionState.parse({ missionId: 'm', aircraftUsage: [] }).aircraftUsage).toEqual(
      {}
    )
    expect(schemas.missionState.parse({ missionId: 'm' }).aircraftUsage).toBeUndefined()
  })
})
