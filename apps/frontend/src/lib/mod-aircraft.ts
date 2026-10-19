import { setUserModAircraft } from '@dcc/data'

import { coreClient, type CoreOutputs } from './orpc'

export type ModAircraftEntry = CoreOutputs['modAircraft']['list'][number]

const STARTUP_TIMEOUT_MS = 5000

export function applyModAircraft(entries: readonly ModAircraftEntry[]) {
  setUserModAircraft(entries.map((entry) => entry.definition))
}

/** Register user mod aircraft before the app renders, so campaign logic can resolve them. */
export async function loadModAircraft() {
  try {
    const entries = await Promise.race([
      coreClient.modAircraft.list(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timed out loading mod aircraft')), STARTUP_TIMEOUT_MS)
      )
    ])
    applyModAircraft(entries)
  } catch (error) {
    console.error('Failed to load mod aircraft', error)
  }
}
