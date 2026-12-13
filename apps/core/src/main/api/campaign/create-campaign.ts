import path from 'path'

import { campaignsDir, stateFile } from '../../app-data'
import { detectInstalledMods } from '../../dcs-mods'
import { ensureDirectory, parseJson, readFile, writeFile } from '../../utils'
import { ensureModAircraftLoaded } from '../mod-aircraft'
import { pub } from '../orpc'
import { buildCampaign, CampaignBuildError } from './build-campaign'

async function readAppSettings(): Promise<{
  dcsInstallPath?: string
  missionExportPath?: string
}> {
  const file = await readFile(stateFile)
  if (file.isOk()) {
    const parsed = parseJson(file.value)
    if (parsed.isOk() && parsed.value && typeof parsed.value === 'object') {
      const settings = (parsed.value as { settings?: Record<string, unknown> }).settings
      if (settings && typeof settings === 'object') {
        return {
          dcsInstallPath:
            typeof settings.dcsInstallPath === 'string' ? settings.dcsInstallPath : undefined,
          missionExportPath:
            typeof settings.missionExportPath === 'string' ? settings.missionExportPath : undefined
        }
      }
    }
  }
  return {}
}

async function setActiveCampaignId(id: string) {
  // Read existing state to preserve settings (e.g., missionExportPath)
  let existingState: Record<string, unknown> = {}
  const file = await readFile(stateFile)
  if (file.isOk()) {
    const parsed = parseJson(file.value)
    if (parsed.isOk()) {
      existingState = parsed.value as Record<string, unknown>
    }
  }
  await writeFile(stateFile, { ...existingState, activeCampaignId: id })
}

export const createCampaign = pub.campaign.createCampaign.handler(async ({ errors, input }) => {
  await ensureModAircraftLoaded()
  const appSettings = await readAppSettings()
  const installedMods = detectInstalledMods({
    dcsInstallPath: appSettings.dcsInstallPath,
    missionExportPath: appSettings.missionExportPath
  })

  let defaultState: ReturnType<typeof buildCampaign>
  try {
    defaultState = buildCampaign(input, { installedMods })
  } catch (error) {
    if (error instanceof CampaignBuildError) throw errors.NOT_FOUND({ data: error.data })
    throw error
  }

  // Ensure campaigns directory exists
  const dirResult = await ensureDirectory(campaignsDir)
  if (dirResult.isErr()) {
    throw errors.FAILED_TO_WRITE_FILE({
      data: { path: campaignsDir, message: dirResult.error.message }
    })
  }

  // Save campaign to campaigns directory
  const campaignPath = path.join(campaignsDir, `${defaultState.id}.json`)
  const writeFileResult = await writeFile(campaignPath, defaultState)
  if (writeFileResult.isErr()) {
    throw errors.FAILED_TO_WRITE_FILE({
      data: { path: campaignPath, message: writeFileResult.error.message }
    })
  }

  // Set as active campaign
  await setActiveCampaignId(defaultState.id)

  return defaultState
})
