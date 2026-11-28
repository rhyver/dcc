import { schemas } from '@dcc/contracts'
import type * as z from 'zod'

import { tryDcsPositionToLngLat } from '../dcs-coordinates'
import { calculateDistance } from '../utils/calculate-distance'

type Theatre = z.infer<typeof schemas.theatre>
type Position = { x: number; y: number }

/** How far a depot may be from a town to share that town's landmass. */
const TOWN_SNAP_METERS = 30_000

/** Airfields on islands. The theatre's towns are all on the Iranian coast. */
const PERSIAN_GULF_ISLAND_AIRDROMES = new Set([
  'Abu Musa Island',
  'Kish Intl',
  'Lavan Island',
  'Qeshm Island',
  'Sir Abu Nuayr',
  'Sirri Island',
  'Tunb Island AFB',
  'Tunb Kochak'
])

/** [lng, lat] down the Gulf and the Gulf of Oman: Iran lies north of this line, Arabia south. */
const PERSIAN_GULF_DIVIDE: Array<[number, number]> = [
  [50, 26.7],
  [54, 26.2],
  [55.6, 26.25],
  [56.3, 26.65],
  [56.75, 25.7],
  [57.5, 25],
  [59.5, 24.6]
]

function divideLatitude(lng: number) {
  const points = PERSIAN_GULF_DIVIDE
  if (lng <= points[0]![0]) return points[0]![1]
  for (let index = 1; index < points.length; index += 1) {
    const [toLng, toLat] = points[index]!
    if (lng > toLng) continue
    const [fromLng, fromLat] = points[index - 1]!
    return fromLat + ((lng - fromLng) / (toLng - fromLng)) * (toLat - fromLat)
  }
  return points.at(-1)![1]
}

function isOnCyprus(lng: number, lat: number) {
  return lat > 34.4 && lat < 35.8 && lng > 32 && lng < 34.7
}

/**
 * Land components of a road graph. Only a graph that also authors its sea crossings, like the
 * Falklands, says where water is; elsewhere towns can sit off the graph on the same land.
 */
function roadComponents(theatre: Theatre) {
  const connections = theatre.connections ?? []
  if (!connections.some((connection) => connection.mode === 'sea')) return null
  const parent = new Map(theatre.objectives.map((objective) => [objective.name, objective.name]))
  const find = (name: string): string => {
    let root = name
    while (parent.get(root) !== root && parent.has(root)) root = parent.get(root)!
    return root
  }
  for (const connection of connections) {
    if (connection.mode !== 'road') continue
    parent.set(find(connection.from), find(connection.to))
  }
  return new Map(theatre.objectives.map((objective) => [objective.name, find(objective.name)]))
}

const componentsByTheatre = new WeakMap<Theatre, Map<string, string> | null>()
const shipsByTheatre = new WeakMap<Theatre, Set<string>>()

function isShipObjective(theatre: Theatre, nodeId: string) {
  let ships = shipsByTheatre.get(theatre)
  if (!ships) {
    ships = new Set(
      theatre.objectives
        .filter((objective) => objective.type === 'Ship')
        .map((objective) => objective.name)
    )
    shipsByTheatre.set(theatre, ships)
  }
  return ships.has(nodeId)
}

function nearestTownComponent(
  theatre: Theatre,
  components: Map<string, string>,
  position: Position
) {
  let best: string | undefined
  let bestDistance = TOWN_SNAP_METERS
  for (const objective of theatre.objectives) {
    const distance = calculateDistance(objective.position, position)
    if (distance <= bestDistance) {
      best = components.get(objective.name)
      bestDistance = distance
    }
  }
  return best
}

const landmassByTheatre = new WeakMap<Theatre, Map<string, string>>()

/**
 * The landmass a supply node stands on. Two nodes on different landmasses have water between
 * them, so trucks cannot drive from one to the other. Nodes never move, so each is placed once.
 */
export function supplyNodeLandmass(theatre: Theatre, nodeId: string, position: Position): string {
  let landmasses = landmassByTheatre.get(theatre)
  if (!landmasses) {
    landmasses = new Map()
    landmassByTheatre.set(theatre, landmasses)
  }
  let landmass = landmasses.get(nodeId)
  if (landmass == null) {
    landmass = locateLandmass(theatre, nodeId, position)
    landmasses.set(nodeId, landmass)
  }
  return landmass
}

function locateLandmass(theatre: Theatre, nodeId: string, position: Position): string {
  // A carrier station is open sea.
  if (isShipObjective(theatre, nodeId)) return nodeId
  if (!componentsByTheatre.has(theatre)) componentsByTheatre.set(theatre, roadComponents(theatre))
  const components = componentsByTheatre.get(theatre)
  if (components) {
    return components.get(nodeId) ?? nearestTownComponent(theatre, components, position) ?? nodeId
  }

  if (theatre.name === 'PersianGulf') {
    if (PERSIAN_GULF_ISLAND_AIRDROMES.has(nodeId)) return nodeId
    const lngLat = tryDcsPositionToLngLat(theatre.name, position.x, position.y)
    if (!lngLat) return 'mainland'
    return lngLat.lat > divideLatitude(lngLat.lng) ? 'iran' : 'arabia'
  }

  if (theatre.name === 'Syria') {
    const lngLat = tryDcsPositionToLngLat(theatre.name, position.x, position.y)
    return lngLat && isOnCyprus(lngLat.lng, lngLat.lat) ? 'cyprus' : 'mainland'
  }

  return 'mainland'
}
