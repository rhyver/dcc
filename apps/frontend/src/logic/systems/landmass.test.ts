import { describe, expect, test } from 'vitest'
import { theatres } from '@dcc/data'

import { supplyNodeLandmass } from './landmass'

function theatre(name: string) {
  return theatres.find((entry) => entry.name === name)!
}

function town(theatreName: string, name: string) {
  const entry = theatre(theatreName)
  return supplyNodeLandmass(entry, name, entry.objectives.find((o) => o.name === name)!.position)
}

function airfield(theatreName: string, name: string) {
  const entry = theatre(theatreName)
  const airdrome = entry.airdromeDetails[name]!
  return supplyNodeLandmass(entry, name, { x: airdrome.x, y: airdrome.y })
}

describe('supplyNodeLandmass', () => {
  test('splits the Falklands along the sea crossings of the road graph', () => {
    expect(town('SouthAtlantic', 'Goose Green')).toBe(town('SouthAtlantic', 'Port Stanley'))
    expect(airfield('SouthAtlantic', 'Stanley Airport')).toBe(town('SouthAtlantic', 'Port Stanley'))
    expect(town('SouthAtlantic', 'Fox Bay')).toBe(town('SouthAtlantic', 'Port Howard'))
    expect(town('SouthAtlantic', 'Fox Bay')).not.toBe(town('SouthAtlantic', 'Port Stanley'))
    expect(town('SouthAtlantic', 'Pebble Island')).not.toBe(town('SouthAtlantic', 'Fox Bay'))
    expect(airfield('SouthAtlantic', 'Rio Grande')).not.toBe(town('SouthAtlantic', 'Port Stanley'))
  })

  test('separates the Gulf shores and its islands', () => {
    expect(town('PersianGulf', 'Bandar-e-Jask')).toBe('iran')
    expect(airfield('PersianGulf', 'Bandar Abbas Intl')).toBe('iran')
    expect(airfield('PersianGulf', 'Sharjah Intl')).toBe('arabia')
    expect(airfield('PersianGulf', 'Khasab')).toBe('arabia')
    expect(airfield('PersianGulf', 'Qeshm Island')).not.toBe('iran')
  })

  test('puts Cyprus apart from the Levant', () => {
    expect(airfield('Syria', 'Larnaca')).toBe('cyprus')
    expect(airfield('Syria', 'Damascus')).toBe('mainland')
    expect(airfield('Syria', 'Incirlik')).toBe('mainland')
  })

  test('treats a carrier station as sea', () => {
    expect(town('Caucasus', 'Alpha')).not.toBe(airfield('Caucasus', 'Batumi'))
  })

  test('keeps Germany on one landmass despite towns off its road graph', () => {
    expect(airfield('Cold War Germany', 'Ramstein')).toBe(airfield('Cold War Germany', 'Laage'))
    expect(town('Cold War Germany', 'Kiel')).toBe(town('Cold War Germany', 'Fulda'))
  })
})
