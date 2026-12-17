import { useSelector } from '@xstate/store/react'
import {
  aircraftCullingRadius,
  cullingRadius,
  longRangeSamMinRangeMeters,
  resolveAircraftCullingRadiusMeters,
  resolveCullingRadiusMeters,
  resolveSamCullingRadiusMeters,
  samCullingRadius
} from '@dcc/contracts'

import {
  nearestStepValue,
  numericStepOptions,
  StepSlider,
  type StepSliderOption
} from '@/components/ui/step-slider'
import { cn } from '@/lib/utils'
import { activeStore } from '@/stores/active'

type PlacementMode = 'off' | 'culling' | 'bubble'

/**
 * One choice over two stored settings: `worldMode` (pre-placed or live bubble) and `culling`
 * (pre-placed units trimmed to the route corridor). The bubble ignores `culling`.
 */
const placementModes: { id: PlacementMode; label: string; hint: string }[] = [
  {
    id: 'off',
    label: 'Off',
    hint: 'The whole campaign world is placed in the mission. Most complete, heaviest for DCS'
  },
  {
    id: 'culling',
    label: 'Culling',
    hint: 'Only units near your route are placed in the mission, inside the radii below'
  },
  {
    id: 'bubble',
    label: 'Live bubble (experimental)',
    hint: 'Ground, SAM and AI flights appear around you, each at its own range, and leave when you move away. Your own flight stays in the mission'
  }
]

function selectPlacementMode(mode: PlacementMode) {
  if (mode === 'bubble') {
    activeStore.trigger.setWorldMode({ worldMode: 'bubble' })
    return
  }
  activeStore.trigger.setWorldMode({ worldMode: 'corridor' })
  activeStore.send({ type: 'setCulling', culling: mode === 'culling' })
}

/** Slider steps in kilometres for a corridor width config given in metres. */
function kmOptions(config: { minMeters: number; maxMeters: number; stepMeters: number }) {
  return numericStepOptions(
    { min: config.minMeters / 1000, max: config.maxMeters / 1000, step: config.stepMeters / 1000 },
    (km) => `${km} km`
  )
}

const waypointOptions = kmOptions(cullingRadius)
const aircraftOptions = kmOptions(aircraftCullingRadius)
const samOptions = kmOptions(samCullingRadius)

type Band = {
  id: string
  label: string
  description: string
  options: StepSliderOption<string>[]
  valueKm: number
  event: 'setCullingRadius' | 'setCullingAircraftRadius' | 'setCullingSamRadius'
  /** Whether the radius has any effect in the selected mode; the others are hidden. */
  active: boolean
}

/** Which units go into the mission: world mode, culling and the corridor widths around the route. */
export function PlacementOptions() {
  const params = useSelector(activeStore, (state) => state.context.campaignParams)
  // Mission generation culls unless the campaign turned it off.
  const mode: PlacementMode =
    params?.worldMode === 'bubble' ? 'bubble' : (params?.culling ?? true) ? 'culling' : 'off'

  const bands: Band[] = [
    {
      id: 'waypoint',
      label: 'Waypoint radius',
      description: 'Width of the corridor around your route line',
      options: waypointOptions,
      valueKm: resolveCullingRadiusMeters(params?.cullingRadius) / 1000,
      event: 'setCullingRadius',
      active: mode === 'culling'
    },
    {
      id: 'aircraft',
      label: 'Aircraft radius',
      description:
        'Much wider band for flights that pass near your route or could come to intercept you',
      options: aircraftOptions,
      valueKm: resolveAircraftCullingRadiusMeters(params?.cullingAircraftRadius) / 1000,
      event: 'setCullingAircraftRadius',
      active: mode === 'culling'
    },
    {
      id: 'sam',
      label: 'Long-range SAM radius',
      description: `Band for SAMs reaching ${longRangeSamMinRangeMeters / 1000} km or more (SA-2, SA-5, Hawk, Patriot), so they still cover your route without loading every site on the map. In the live bubble, the farthest a SAM appears from you`,
      options: samOptions,
      valueKm: resolveSamCullingRadiusMeters(params?.cullingSamRadius) / 1000,
      event: 'setCullingSamRadius',
      // The bubble uses it as the farthest a SAM spawns from you.
      active: mode !== 'off'
    }
  ]

  return (
    <div className="space-y-3 rounded-lg border border-synthwave-pink/20 bg-synthwave-pink/5 p-3">
      <div>
        <div className="text-sm font-medium text-white">Mission placement</div>
        <div className="text-sm text-white/40">
          How ground units, SAMs and AI flights are placed around you
        </div>
      </div>
      <div className="flex flex-col gap-1" role="radiogroup" aria-label="Mission placement">
        {placementModes.map((option) => {
          const selected = mode === option.id
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={cn(
                'rounded border px-2 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-synthwave-cyan',
                selected
                  ? 'border-synthwave-pink/40 bg-synthwave-pink/20'
                  : 'border-transparent hover:bg-synthwave-pink/10'
              )}
              onClick={() => selectPlacementMode(option.id)}
            >
              <span
                className={cn(
                  'block text-sm',
                  selected ? 'text-synthwave-pink-soft' : 'text-white/80'
                )}
              >
                {option.label}
              </span>
              <span className="block text-xs text-white/40">{option.hint}</span>
            </button>
          )
        })}
      </div>
      {bands.some((band) => band.active) ? <div className="border-t border-white/10" /> : null}
      {bands
        .filter((band) => band.active)
        .map((band) => (
          <div key={band.id} className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <label htmlFor={`placement-${band.id}`} className="text-sm font-medium text-white">
                  {band.label}
                </label>
                <div id={`placement-${band.id}-description`} className="text-sm text-white/40">
                  {band.description}
                </div>
              </div>
              <span className="shrink-0 text-sm text-white/80">{band.valueKm} km</span>
            </div>
            <StepSlider
              id={`placement-${band.id}`}
              options={band.options}
              value={nearestStepValue(band.options, band.valueKm)}
              describedBy={`placement-${band.id}-description`}
              onValueChange={(km) =>
                activeStore.send({ type: band.event, meters: Number(km) * 1000 })
              }
            />
          </div>
        ))}
    </div>
  )
}
