import { describe, expect, test } from 'vitest'
import { theatres } from '@dcc/data'

import { supplyNodeLandmass } from './landmass'

type Theatre = (typeof theatres)[number]

function nodePosition(theatre: Theatre, id: string) {
  const objective = theatre.objectives.find((entry) => entry.name === id)
  if (objective) return objective.position
  const airdrome = theatre.airdromeDetails[id]
  return airdrome ? { x: airdrome.x, y: airdrome.y } : undefined
}

const generated = ['Caucasus', 'PersianGulf', 'Syria']

describe.each(theatres.map((theatre) => [theatre.name, theatre] as const))(
  '%s road graph',
  (name, theatre) => {
    test('links only towns and airfields of the theatre', () => {
      for (const connection of theatre.connections ?? []) {
        expect(nodePosition(theatre, connection.from), connection.from).toBeDefined()
        expect(nodePosition(theatre, connection.to), connection.to).toBeDefined()
      }
    })

    test('never drives across water', () => {
      for (const connection of theatre.connections ?? []) {
        if (connection.mode === 'sea') continue
        const from = supplyNodeLandmass(
          theatre,
          connection.from,
          nodePosition(theatre, connection.from)!
        )
        const to = supplyNodeLandmass(theatre, connection.to, nodePosition(theatre, connection.to)!)
        expect(to, `${connection.from} - ${connection.to}`).toBe(from)
      }
    })

    test.runIf(generated.includes(name))('joins every landmass into one network', () => {
      const parent = new Map<string, string>()
      const find = (id: string): string => {
        if (!parent.has(id)) parent.set(id, id)
        let root = id
        while (parent.get(root) !== root) root = parent.get(root)!
        return root
      }
      for (const connection of theatre.connections ?? []) {
        parent.set(find(connection.from), find(connection.to))
      }
      const networksByLandmass = new Map<string, Set<string>>()
      for (const id of parent.keys()) {
        const landmass = supplyNodeLandmass(theatre, id, nodePosition(theatre, id)!)
        networksByLandmass.set(
          landmass,
          (networksByLandmass.get(landmass) ?? new Set()).add(find(id))
        )
      }
      for (const [landmass, networks] of networksByLandmass) {
        expect(networks.size, landmass).toBe(1)
      }
    })
  }
)
