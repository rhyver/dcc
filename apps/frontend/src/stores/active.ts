import { schemas } from '@dcc/contracts'
import {
  ensurePersistentGciEwrs,
  ensurePersistentIadsEwrs,
  ensureSupercarrierForAircraft,
  ensureSupercarriersForFlightGroups,
  migrateFalklandsSanCarlosFarp,
  migrateLegacyFalklandsNavalStarts
} from '@dcc/campaign'
import { getAircraftDefinitions, scenarios, setCampaignModAircraft, theatres } from '@dcc/data'
import { createStore } from '@xstate/store'
import { produce } from 'immer'
import * as z from 'zod'

import {
  createManualFlightGroup,
  type ManualFlightTarget
} from '@/logic/systems/spawn/manual-flight-group'
import { hasFlightGroupTakenOff } from '@/logic/entities/flight-status'
import {
  applyFlightGroupClientCount,
  removeUnusedClientAircraft
} from '@/logic/systems/client-slots'
import { rehomeCasForAircraftChange } from '@/logic/systems/rehome-farp-cas'

const initialState: z.infer<typeof schemas.campaign.campaign> = {
  time: new Date(),
  timeMultiplier: 1,
  status: 'active',
  goal: {
    coalition: 'player',
    objectiveIds: ['Enguri Dam']
  },
  name: 'Active Campaign',
  createdAt: new Date(),
  updatedAt: new Date(),
  id: crypto.randomUUID(),
  version: '0.0.1',
  campaignParams: {
    hotStart: false,
    aiWingmanSpawn: 'landOnly',
    culling: true,
    ewr: true,
    gci: true,
    iads: true,
    exactTarget: true,
    casJtac: true,
    navigationVectors: true,
    navigationTargetTacan: false
  },
  logs: [],
  scenarioId: 'red-bullet',
  coalitions: {
    player: {
      id: 'usa-2004',
      groundUnitTypes: {
        SAM: [],
        Vehicle: [],
        Infantry: [],
        'Shorad Vehicle': [],
        'Shorad Infantry': [],
        EWS: []
      },
      airdromeNames: [],
      objectiveIds: [],
      aircraftTypes: {
        DEAD: [],
        AWACS: [],
        CAP: [],
        Escort: [],
        'Pinpoint Strike': [],
        'Strategic Strike': [],
        CAS: [],
        CSAR: [],
        CASEVAC: [],
        'Troop Extraction': [],
        'Air Assault': [],
        SEAD: [],
        Intercept: [],
        'Fighter Sweep': [],
        'Ground Attack': [],
        'Runway Attack': [],
        Transport: [],
        Refueling: [],
        RescueHelo: [],
        AFAC: [],
        'Antiship Strike': []
      },
      structures: [],
      samGroups: [],
      flightGroups: [],
      groundGroups: [],
      packages: [],
      downedPilots: [],
      supplyNodes: {}
    },
    opponent: {
      id: 'russia-1996',
      groundUnitTypes: {
        SAM: [],
        Vehicle: [],
        Infantry: [],
        'Shorad Vehicle': [],
        'Shorad Infantry': [],
        EWS: []
      },
      airdromeNames: [],
      objectiveIds: [],
      aircraftTypes: {
        DEAD: [],
        AWACS: [],
        CAP: [],
        Escort: [],
        'Pinpoint Strike': [],
        'Strategic Strike': [],
        CAS: [],
        CSAR: [],
        CASEVAC: [],
        'Troop Extraction': [],
        'Air Assault': [],
        SEAD: [],
        Intercept: [],
        'Fighter Sweep': [],
        'Ground Attack': [],
        'Runway Attack': [],
        Transport: [],
        Refueling: [],
        RescueHelo: [],
        AFAC: [],
        'Antiship Strike': []
      },
      structures: [],
      samGroups: [],
      flightGroups: [],
      groundGroups: [],
      packages: [],
      downedPilots: [],
      supplyNodes: {}
    }
  }
}

type Campaign = z.infer<typeof schemas.campaign.campaign>
type CoalitionData = Campaign['coalitions']['player']
type FlightGroup = CoalitionData['flightGroups'][number]
type MissionPackage = CoalitionData['packages'][number]
type AircraftName = z.infer<typeof schemas.dcs.aircraftName>

function isAircraftTaskCompatible(
  aircraftType: AircraftName,
  task: FlightGroup['task'],
  options: { includeAiOnly?: boolean } = {}
) {
  return getAircraftDefinitions().some(
    (aircraft) =>
      aircraft.name === aircraftType &&
      (options.includeAiOnly === true || aircraft.controllable) &&
      aircraft.availableTasks.includes(task)
  )
}

function getTaskCompatibleAircraftTypes(
  aircraftTypes: CoalitionData['aircraftTypes'],
  task: FlightGroup['task']
) {
  return [
    ...new Set(
      Object.values(aircraftTypes)
        .flat()
        .filter((aircraftType): aircraftType is AircraftName => {
          const parsedAircraftType = schemas.dcs.aircraftName.safeParse(aircraftType)
          return (
            parsedAircraftType.success &&
            isAircraftTaskCompatible(parsedAircraftType.data, task, { includeAiOnly: true })
          )
        })
    )
  ]
}

function repairMissingDeadAircraftTypes(campaign: Campaign): Campaign {
  return produce(campaign, (draft) => {
    for (const coalition of [draft.coalitions.player, draft.coalitions.opponent]) {
      if ((coalition.aircraftTypes.DEAD ?? []).length > 0) continue

      const deadAircraftTypes = getTaskCompatibleAircraftTypes(coalition.aircraftTypes, 'DEAD')
      if (deadAircraftTypes.length > 0) {
        coalition.aircraftTypes.DEAD = deadAircraftTypes
      }
    }
  })
}

function hasLiveGroundUnits(group: Campaign['coalitions']['player']['groundGroups'][number]) {
  return group.units.reduce((sum, unit) => sum + Math.max(0, unit.count), 0) > 0
}

function addMs(date: Date | string, ms: number) {
  return new Date(new Date(date).getTime() + ms)
}

function ensureOriginalFlightGroupTiming(group: FlightGroup) {
  group.flightplan.originalStartTime ??= group.flightplan.startTime
  if (group.tot && !group.originalTot) {
    group.originalTot = group.tot
  }
}

function ensureOriginalPackageTiming(missionPackage: MissionPackage | undefined) {
  if (missionPackage && !missionPackage.originalTot) {
    missionPackage.originalTot = missionPackage.tot
  }
}

function shiftFlightGroupTiming(group: FlightGroup, deltaMs: number) {
  group.flightplan.startTime = addMs(group.flightplan.startTime, deltaMs)
  if (group.tot) {
    group.tot = addMs(group.tot, deltaMs)
  }
}

function restoreFlightGroupTiming(group: FlightGroup) {
  if (group.flightplan.originalStartTime) {
    group.flightplan.startTime = group.flightplan.originalStartTime
    group.flightplan.originalStartTime = undefined
  }

  if (group.originalTot) {
    group.tot = group.originalTot
    group.originalTot = undefined
  }
}

function restorePackageTiming(missionPackage: MissionPackage) {
  if (missionPackage.originalTot) {
    missionPackage.tot = missionPackage.originalTot
    missionPackage.originalTot = undefined
  }
}

function getFlightGroupPackageMembers(coalition: CoalitionData, group: FlightGroup) {
  if (!group.packageId) {
    return [group]
  }

  const packageMembers = coalition.flightGroups.filter(
    (candidate) => candidate.packageId === group.packageId
  )
  return packageMembers.length > 0 ? packageMembers : [group]
}

export function isEditableWaypoint(waypoint: z.infer<typeof schemas.waypoint>) {
  return waypoint.type !== 'TakeOff' && waypoint.type !== 'Landing'
}

export function isFlightRouteEditable(group: FlightGroup, campaignTime: Date) {
  return !hasFlightGroupTakenOff(group, campaignTime)
}

function editableFlightGroup(draft: Campaign, flightGroupId: string) {
  const group = draft.coalitions.player.flightGroups.find((entry) => entry.id === flightGroupId)
  if (!group || !isFlightRouteEditable(group, draft.time)) return undefined
  return group
}

function syncPackageTimingForClientGroups(draft: Campaign) {
  const coalitions = [draft.coalitions.player, draft.coalitions.opponent]
  const allFlightGroups = coalitions.flatMap((coalition) => coalition.flightGroups)
  const groupsWithClients = allFlightGroups.filter((group) =>
    group.aircrafts.some((aircraft) => aircraft.client)
  )

  if (groupsWithClients.length === 0) {
    for (const coalition of coalitions) {
      for (const group of coalition.flightGroups) {
        restoreFlightGroupTiming(group)
      }
      for (const missionPackage of coalition.packages) {
        restorePackageTiming(missionPackage)
      }
    }
    return
  }

  const clientPackageIds = new Set(
    groupsWithClients.map((group) => group.packageId).filter((id): id is string => id != null)
  )

  for (const coalition of coalitions) {
    for (const group of coalition.flightGroups) {
      if (
        !group.aircrafts.some((aircraft) => aircraft.client) &&
        !clientPackageIds.has(group.packageId ?? '')
      ) {
        restoreFlightGroupTiming(group)
      }
    }

    for (const missionPackage of coalition.packages) {
      if (!clientPackageIds.has(missionPackage.id)) {
        restorePackageTiming(missionPackage)
      }
    }
  }

  if (groupsWithClients.length <= 1) {
    return
  }

  const earliestStartTime = groupsWithClients.reduce((earliest, group) => {
    const originalTime = group.flightplan.originalStartTime ?? group.flightplan.startTime
    return originalTime < earliest ? originalTime : earliest
  }, groupsWithClients[0]!.flightplan.originalStartTime ?? groupsWithClients[0]!.flightplan.startTime)

  const shiftedKeys = new Set<string>()

  for (const coalition of coalitions) {
    for (const clientGroup of coalition.flightGroups.filter((group) =>
      group.aircrafts.some((aircraft) => aircraft.client)
    )) {
      const packageKey = clientGroup.packageId ?? clientGroup.id
      const shiftKey = `${coalition.id}:${packageKey}`
      if (shiftedKeys.has(shiftKey)) {
        continue
      }
      shiftedKeys.add(shiftKey)

      const originalClientStart =
        clientGroup.flightplan.originalStartTime ?? clientGroup.flightplan.startTime
      const deltaMs = earliestStartTime.getTime() - new Date(originalClientStart).getTime()
      const packageMembers = getFlightGroupPackageMembers(coalition, clientGroup)
      const missionPackage = clientGroup.packageId
        ? coalition.packages.find((candidate) => candidate.id === clientGroup.packageId)
        : undefined

      for (const group of packageMembers) {
        ensureOriginalFlightGroupTiming(group)
        const currentStart = new Date(group.flightplan.startTime)
        const originalStart = new Date(
          group.flightplan.originalStartTime ?? group.flightplan.startTime
        )
        const desiredStart = addMs(originalStart, deltaMs)
        shiftFlightGroupTiming(group, desiredStart.getTime() - currentStart.getTime())
      }

      ensureOriginalPackageTiming(missionPackage)
      if (missionPackage) {
        const currentTot = new Date(missionPackage.tot)
        const originalTot = new Date(missionPackage.originalTot ?? missionPackage.tot)
        const desiredTot = addMs(originalTot, deltaMs)
        missionPackage.tot = addMs(currentTot, desiredTot.getTime() - currentTot.getTime())
      }
    }
  }
}

export function removeEmptyGroundGroups(campaign: Campaign): Campaign {
  return produce(campaign, (draft) => {
    draft.coalitions.player.groundGroups =
      draft.coalitions.player.groundGroups.filter(hasLiveGroundUnits)
    draft.coalitions.opponent.groundGroups =
      draft.coalitions.opponent.groundGroups.filter(hasLiveGroundUnits)
  })
}

function migrateLoadedCampaign(campaign: Campaign): Campaign {
  return produce(campaign, (draft) => {
    migrateLegacyFalklandsNavalStarts(draft)
    ensureSupercarriersForFlightGroups(draft, (aircraftName) =>
      getAircraftDefinitions().find((aircraft) => aircraft.name === aircraftName)
    )
    const scenario = scenarios.find((entry) => entry.id === draft.scenarioId)
    const theatre = scenario
      ? theatres.find((entry) => entry.name === scenario.theatreName)
      : undefined
    if (theatre) {
      ensurePersistentIadsEwrs(draft, theatre)
      migrateFalklandsSanCarlosFarp(draft, theatre)
    }
  })
}

export function resetFlightGroupClientSelections(campaign: Campaign) {
  return produce(campaign, (draft) => {
    const coalitions = [draft.coalitions.player, draft.coalitions.opponent]

    for (const coalition of coalitions) {
      for (const group of coalition.flightGroups) {
        for (const aircraft of group.aircrafts) {
          aircraft.client = false
        }
        removeUnusedClientAircraft(group)

        if (group.flightplan.originalStartTime) {
          restoreFlightGroupTiming(group)
        }
      }

      for (const missionPackage of coalition.packages) {
        restorePackageTiming(missionPackage)
      }
    }
  })
}

export const activeStore = createStore({
  context: initialState,
  on: {
    loadCampaign: (_, { campaign }: { campaign: Campaign }) => {
      setCampaignModAircraft(campaign.modAircraft)
      return migrateLoadedCampaign(
        repairMissingDeadAircraftTypes(removeEmptyGroundGroups(campaign))
      )
    },

    updateTime: (context, { time }: { time: Date }) =>
      produce(context, (draft) => {
        draft.time = time
      }),
    updateTimeMultiplier: (context, { timeMultiplier }: { timeMultiplier: number }) =>
      produce(context, (draft) => {
        draft.timeMultiplier = timeMultiplier
      }),
    setTimeTarget: (context, { timeTarget }: { timeTarget: Date | undefined }) =>
      produce(context, (draft) => {
        draft.timeTarget = timeTarget
      }),
    setHotStart: (context, { hotStart }: { hotStart: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.hotStart = hotStart
      }),
    setAiWingmanSpawn: (
      context,
      {
        aiWingmanSpawn
      }: {
        aiWingmanSpawn: NonNullable<NonNullable<Campaign['campaignParams']>['aiWingmanSpawn']>
      }
    ) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.aiWingmanSpawn = aiWingmanSpawn
      }),
    setCulling: (context, { culling }: { culling: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.culling = culling
      }),
    setEnemySkill: (
      context,
      { enemySkill }: { enemySkill: NonNullable<Campaign['campaignParams']>['enemySkill'] }
    ) =>
      produce(context, (draft) => {
        draft.campaignParams ??= {}
        if (enemySkill == null) {
          delete draft.campaignParams.enemySkill
        } else {
          draft.campaignParams.enemySkill = enemySkill
        }
      }),
    setDcsCheats: (
      context,
      {
        dcsCheats
      }: { dcsCheats: NonNullable<NonNullable<Campaign['campaignParams']>['dcsCheats']> }
    ) =>
      produce(context, (draft) => {
        draft.campaignParams ??= {}
        draft.campaignParams.dcsCheats = { ...draft.campaignParams.dcsCheats, ...dcsCheats }
      }),
    prepareGciNetwork: (context) =>
      produce(context, (draft) => {
        const scenario = scenarios.find((entry) => entry.id === draft.scenarioId)
        const theatre = theatres.find((entry) => entry.name === scenario?.theatreName)
        if (theatre) ensurePersistentGciEwrs(draft, theatre)
      }),
    setEwr: (context, { ewr }: { ewr: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.ewr = ewr
      }),
    setGci: (context, { gci }: { gci: boolean }) =>
      produce(context, (draft) => {
        draft.campaignParams ??= {}
        draft.campaignParams.gci = gci
      }),
    setIads: (context, { iads }: { iads: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.iads = iads
      }),
    setExactTarget: (context, { exactTarget }: { exactTarget: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.exactTarget = exactTarget
      }),
    setCasJtac: (context, { casJtac }: { casJtac: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.casJtac = casJtac
      }),
    setNavigationVectors: (context, { enabled }: { enabled: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.navigationVectors = enabled
      }),
    setNavigationTargetTacan: (context, { enabled }: { enabled: boolean }) =>
      produce(context, (draft) => {
        if (!draft.campaignParams) {
          draft.campaignParams = {}
        }
        draft.campaignParams.navigationTargetTacan = enabled
      }),
    moveWaypoint: (
      context,
      {
        flightGroupId,
        index,
        position
      }: { flightGroupId: string; index: number; position: { x: number; y: number } }
    ) =>
      produce(context, (draft) => {
        const group = editableFlightGroup(draft, flightGroupId)
        const waypoint = group?.flightplan.waypoints[index]
        if (!waypoint || !isEditableWaypoint(waypoint)) return
        waypoint.position = { x: position.x, y: position.y }
      }),
    insertWaypoint: (
      context,
      {
        flightGroupId,
        afterIndex,
        position
      }: { flightGroupId: string; afterIndex: number; position: { x: number; y: number } }
    ) =>
      produce(context, (draft) => {
        const group = editableFlightGroup(draft, flightGroupId)
        if (!group) return
        const waypoints = group.flightplan.waypoints
        const previous = waypoints[afterIndex]
        const next = waypoints[afterIndex + 1]
        if (!previous || !next) return
        waypoints.splice(afterIndex + 1, 0, {
          name: 'Nav',
          position: { x: position.x, y: position.y },
          altitude: Math.max(previous.altitude, next.altitude),
          altitudeType: previous.altitudeType ?? next.altitudeType,
          speed: Math.max(previous.speed, next.speed),
          type: 'Nav'
        })
      }),
    removeWaypoint: (context, { flightGroupId, index }: { flightGroupId: string; index: number }) =>
      produce(context, (draft) => {
        const group = editableFlightGroup(draft, flightGroupId)
        const waypoint = group?.flightplan.waypoints[index]
        if (!group || !waypoint || waypoint.type !== 'Nav') return
        group.flightplan.waypoints.splice(index, 1)
      }),
    tick: (
      context,
      { delta: _delta, logic }: { delta: number; logic: (draft: typeof context) => void }
    ) =>
      produce(context, (draft) => {
        logic(draft)
        draft.coalitions.player.groundGroups =
          draft.coalitions.player.groundGroups.filter(hasLiveGroundUnits)
        draft.coalitions.opponent.groundGroups =
          draft.coalitions.opponent.groundGroups.filter(hasLiveGroundUnits)
      }),

    removeAllFlightGroups: (context) =>
      produce(context, (draft) => {
        draft.coalitions.player.flightGroups = []
        draft.coalitions.opponent.flightGroups = []
      }),
    clearLogs: (context) =>
      produce(context, (draft) => {
        draft.logs = []
      }),
    clearFlightGroupClientSelections: (context) => resetFlightGroupClientSelections(context),
    createManualPlayerFlightGroup: (
      context,
      { task, target }: { task: z.infer<typeof schemas.task>; target?: ManualFlightTarget }
    ) =>
      produce(context, (draft) => {
        createManualFlightGroup(draft, 'player', task, target)
      }),

    setFlightGroupClientCount: (
      context,
      { flightGroupId, count }: { flightGroupId: string; count: number }
    ) =>
      produce(context, (draft) => {
        const coalitions = [draft.coalitions.player, draft.coalitions.opponent]

        for (const coalition of coalitions) {
          const group = coalition.flightGroups.find((g) => g.id === flightGroupId)
          if (group) {
            const hadClient = group.aircrafts.some((ac) => ac.client)
            const willHaveClient = count > 0

            // Store original start time before first client is added
            if (!hadClient && willHaveClient && !group.flightplan.originalStartTime) {
              group.flightplan.originalStartTime = group.flightplan.startTime
            }

            // Update client status, growing or shrinking the flight to fit the client slots
            applyFlightGroupClientCount(group, count)

            break
          }
        }

        syncPackageTimingForClientGroups(draft)
      }),

    setFlightGroupAircraftType: (
      context,
      { flightGroupId, aircraftType }: { flightGroupId: string; aircraftType: string }
    ) =>
      produce(context, (draft) => {
        const coalitions = [
          { key: 'player' as const, data: draft.coalitions.player },
          { key: 'opponent' as const, data: draft.coalitions.opponent }
        ]

        for (const coalition of coalitions) {
          const group = coalition.data.flightGroups.find((g) => g.id === flightGroupId)
          if (!group) {
            continue
          }

          const parsedAircraftType = schemas.dcs.aircraftName.safeParse(aircraftType)
          if (
            !parsedAircraftType.success ||
            !isAircraftTaskCompatible(parsedAircraftType.data, group.task)
          ) {
            break
          }

          if (!rehomeCasForAircraftChange(draft, coalition.key, group, parsedAircraftType.data)) {
            break
          }

          group.aircrafts.forEach((aircraft) => {
            aircraft.aircraftName = parsedAircraftType.data
          })

          const aircraftDefinition = getAircraftDefinitions().find(
            (aircraft) => aircraft.name === parsedAircraftType.data
          )
          if (coalition.key === 'player' && aircraftDefinition) {
            ensureSupercarrierForAircraft(draft, coalition.key, aircraftDefinition)
          }

          break
        }
      })
  }
})

type ActiveStoreEvent = Parameters<typeof activeStore.send>[0]
type ActiveCampaignSaveRequestListener = (event: ActiveStoreEvent) => void

const activeCampaignSaveRequestEventTypes = new Set<string>([
  'setHotStart',
  'setCulling',
  'setEwr',
  'setIads',
  'setExactTarget',
  'setCasJtac',
  'setNavigationVectors',
  'setNavigationTargetTacan',
  'removeAllFlightGroups',
  'clearLogs',
  'clearFlightGroupClientSelections',
  'createManualPlayerFlightGroup',
  'setFlightGroupClientCount',
  'setFlightGroupAircraftType'
])

const activeCampaignSaveRequestListeners = new Set<ActiveCampaignSaveRequestListener>()
const sendActiveStoreEvent = activeStore.send.bind(activeStore)

activeStore.send = ((event: ActiveStoreEvent) => {
  sendActiveStoreEvent(event)

  if (activeCampaignSaveRequestEventTypes.has(event.type)) {
    activeCampaignSaveRequestListeners.forEach((listener) => listener(event))
  }
}) as typeof activeStore.send

export function onActiveCampaignSaveRequest(listener: ActiveCampaignSaveRequestListener) {
  activeCampaignSaveRequestListeners.add(listener)

  return () => {
    activeCampaignSaveRequestListeners.delete(listener)
  }
}
