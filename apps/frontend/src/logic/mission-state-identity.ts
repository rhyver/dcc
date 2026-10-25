import type { schemas } from '@dcc/contracts'
import type * as z from 'zod'

type Campaign = z.infer<typeof schemas.campaign.campaign>
type MissionState = z.infer<typeof schemas.missionState>

export function missionStateImportKey(state: MissionState) {
  return state.sortieId ?? JSON.stringify([state.missionId, state.time])
}

export function isCurrentMissionState(campaign: Campaign, state: MissionState) {
  return (
    state.missionId === campaign.id &&
    (!campaign.activeSortieId || state.sortieId === campaign.activeSortieId)
  )
}

export function canImportMissionState(campaign: Campaign, state: MissionState) {
  return (
    isCurrentMissionState(campaign, state) &&
    campaign.lastMissionImportKey !== missionStateImportKey(state)
  )
}
