import { describe, expect, test } from 'vitest'

import { tryDcsPositionToLngLat, tryLngLatToDcsPosition } from './dcs-coordinates'

describe('tryDcsPositionToLngLat', () => {
  test.each([
    [-356584.8125, 618472.4375, 41.601731, 41.612203],
    [251346.78125, 341832.1875, 47.249909, 38.833317]
  ])('matches DCS Caucasus beacon at %i, %i in both directions', (x, z, lat, lng) => {
    const coordinate = tryDcsPositionToLngLat('Caucasus', x, z)
    expect(coordinate?.lat).toBeCloseTo(lat, 5)
    expect(coordinate?.lng).toBeCloseTo(lng, 5)
    const position = tryLngLatToDcsPosition('Caucasus', lng, lat)!
    expect(Math.hypot(position.x - x, position.y - z)).toBeLessThan(1)
  })

  test('converts positions inside the theatre coordinate grid', () => {
    expect(tryDcsPositionToLngLat('SouthAtlantic', 87_610, 184_267)).toEqual({
      lat: expect.any(Number),
      lng: expect.any(Number)
    })
  })

  test('returns undefined for positions outside the theatre coordinate grid', () => {
    expect(tryDcsPositionToLngLat('SouthAtlantic', 87_402, 206_382)).toBeUndefined()
  })

  // Reference coordinates from PROJ with the projection DCS uses.
  test.each([
    ['Ramstein', -498_857.6875, -933_510.6875, 49.437282, 7.615644],
    ['Leipzig Mockau', -332_672.875, -561_152.8125, 51.39656, 12.417527],
    ['Kiel', 18_619.0859375, -668_838.1875, 54.379097, 10.135983]
  ])('places %s exactly on the Cold War Germany map', (_name, x, z, lat, lng) => {
    for (const theatre of ['Cold War Germany', 'GermanyCW']) {
      const coordinate = tryDcsPositionToLngLat(theatre, x, z)
      expect(coordinate?.lat).toBeCloseTo(lat, 5)
      expect(coordinate?.lng).toBeCloseTo(lng, 5)
    }
  })
})

describe('tryLngLatToDcsPosition', () => {
  test.each([
    ['Ramstein', -498_857.6875, -933_510.6875],
    ['Leipzig Mockau', -332_672.875, -561_152.8125],
    ['Kiel', 18_619.0859375, -668_838.1875]
  ])('round-trips Cold War Germany map points near %s', (_name, x, y) => {
    const lngLat = tryDcsPositionToLngLat('Cold War Germany', x, y)
    expect(lngLat).toBeDefined()
    const back = tryLngLatToDcsPosition('Cold War Germany', lngLat!.lng, lngLat!.lat)
    expect(back?.x).toBeCloseTo(x, 0)
    expect(back?.y).toBeCloseTo(y, 0)
  })

  test('round-trips library theatres', () => {
    const lngLat = tryDcsPositionToLngLat('Caucasus', -281_000, 647_000)
    expect(lngLat).toBeDefined()
    const back = tryLngLatToDcsPosition('Caucasus', lngLat!.lng, lngLat!.lat)
    expect(Math.abs((back?.x ?? 0) - -281_000)).toBeLessThan(50)
    expect(Math.abs((back?.y ?? 0) - 647_000)).toBeLessThan(50)
  })
})

describe('tryLngLatToDcsPosition', () => {
  test('round-trips library theatres', () => {
    const lngLat = tryDcsPositionToLngLat('Caucasus', -281_000, 647_000)
    expect(lngLat).toBeDefined()
    const back = tryLngLatToDcsPosition('Caucasus', lngLat!.lng, lngLat!.lat)
    expect(Math.abs((back?.x ?? 0) - -281_000)).toBeLessThan(50)
    expect(Math.abs((back?.y ?? 0) - 647_000)).toBeLessThan(50)
  })

  test('returns undefined for non-finite input', () => {
    expect(tryLngLatToDcsPosition('Caucasus', Number.NaN, 42)).toBeUndefined()
  })
})
