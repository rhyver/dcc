import { schemas } from '@dcc/contracts'
import { setUserModAircraft } from '@dcc/data'
import * as z from 'zod'

import { NotFoundError, parseJson, readFile, writeFile } from '../utils'

type ModAircraft = z.infer<typeof schemas.modAircraft>

const storeFile = z.object({
  version: z.literal(1),
  aircraft: z.array(z.unknown())
})

/** Read stored mod aircraft. Entries that no longer validate are skipped instead of failing all. */
export async function readModAircraftStore(filePath: string): Promise<ModAircraft[]> {
  const file = await readFile(filePath)
  if (file.isErr()) {
    if (!(file.error instanceof NotFoundError)) {
      console.error('Failed to read mod aircraft store', file.error)
    }
    return []
  }

  const json = parseJson(file.value)
  const parsed = json.isOk() ? storeFile.safeParse(json.value) : undefined
  if (!parsed?.success) {
    console.error('Mod aircraft store is invalid; ignoring it', filePath)
    return []
  }

  return parsed.data.aircraft.flatMap((entry) => {
    const aircraft = schemas.modAircraft.safeParse(entry)
    if (!aircraft.success) {
      console.error('Skipping invalid mod aircraft entry', aircraft.error.message)
      return []
    }
    return [aircraft.data]
  })
}

export function writeModAircraftStore(filePath: string, aircraft: ModAircraft[]) {
  return writeFile(filePath, { version: 1, aircraft })
}

export function registerModAircraft(aircraft: ModAircraft[]) {
  setUserModAircraft(aircraft.map((entry) => entry.definition))
}
