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

import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { activeStore } from '@/stores/active'

type Band = {
  label: string
  hint: string
  config: { minMeters: number; maxMeters: number; stepMeters: number }
  valueKm: number
  accent: string
  event: 'setCullingRadius' | 'setCullingAircraftRadius' | 'setCullingSamRadius'
}

/** Culling switch and the three corridor widths around the player flight's route. */
export function BriefingCullingSettings() {
  const params = useSelector(activeStore, (state) => state.context.campaignParams)
  const culling = !!params?.culling

  const bands: Band[] = [
    {
      label: 'Route corridor',
      hint: 'Ground units and short-range air defence',
      config: cullingRadius,
      valueKm: resolveCullingRadiusMeters(params?.cullingRadius) / 1000,
      accent: 'accent-synthwave-cyan',
      event: 'setCullingRadius'
    },
    {
      label: 'Aircraft corridor',
      hint: 'AI flights that pass near your route or could come to intercept you',
      config: aircraftCullingRadius,
      valueKm: resolveAircraftCullingRadiusMeters(params?.cullingAircraftRadius) / 1000,
      accent: 'accent-[#ffb000]',
      event: 'setCullingAircraftRadius'
    },
    {
      label: 'Long-range SAM corridor',
      hint: `SAMs reaching ${longRangeSamMinRangeMeters / 1000} km or more`,
      config: samCullingRadius,
      valueKm: resolveSamCullingRadiusMeters(params?.cullingSamRadius) / 1000,
      accent: 'accent-synthwave-pink',
      event: 'setCullingSamRadius'
    }
  ]

  return (
    <section className="tactical-inset rounded-md p-3" aria-labelledby="briefing-culling-heading">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h4
          id="briefing-culling-heading"
          className="retro-font text-xs uppercase tracking-wide text-primary"
        >
          Culling
        </h4>
        <span className="text-[10px] uppercase tracking-wide text-secondary">Next mission</span>
      </div>
      <label className="flex items-center justify-between gap-3 px-2 text-xs">
        <span>
          Load only units near your route
          <span className="block text-[11px] text-secondary">
            Everything outside these corridors is left out of the mission.
          </span>
        </span>
        <Switch
          size="sm"
          checked={culling}
          onCheckedChange={(checked) => activeStore.send({ type: 'setCulling', culling: checked })}
        />
      </label>
      <div
        className={cn(
          'mt-3 space-y-3 border-t border-white/10 px-2 pt-3',
          !culling && 'opacity-50'
        )}
      >
        {bands.map((band) => (
          <div key={band.event} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span>{band.label}</span>
              <span className="text-secondary">{band.valueKm} km</span>
            </div>
            <input
              type="range"
              min={band.config.minMeters / 1000}
              max={band.config.maxMeters / 1000}
              step={band.config.stepMeters / 1000}
              value={band.valueKm}
              disabled={!culling}
              aria-label={`${band.label} width around the route`}
              className={cn('w-full', band.accent)}
              onChange={(event) =>
                activeStore.send({ type: band.event, meters: Number(event.target.value) * 1000 })
              }
            />
            <span className="block text-[11px] text-secondary">{band.hint}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
