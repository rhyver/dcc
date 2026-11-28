import { airActivity, resolveAirActivity } from '@dcc/contracts'
import { useSelector } from '@xstate/store/react'

import { activeStore } from '@/stores/active'

export function AirActivityOptions() {
  const value = useSelector(activeStore, (state) =>
    resolveAirActivity(state.context.campaignParams?.airActivity)
  )

  return (
    <div className="space-y-2 rounded-lg border border-synthwave-pink/20 bg-synthwave-pink/5 p-3">
      <div>
        <label htmlFor="mission-air-activity" className="text-sm font-medium text-white">
          Air activity
        </label>
        <p id="mission-air-activity-description" className="text-sm text-white/40">
          How many AI missions both sides keep in the air. Changes build up over the next campaign
          hours.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <input
          id="mission-air-activity"
          type="range"
          min={airActivity.min}
          max={airActivity.max}
          step={airActivity.step}
          value={value}
          aria-describedby="mission-air-activity-description"
          aria-valuetext={`${value.toFixed(2)} times normal air activity`}
          className="w-48 max-w-full accent-synthwave-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-synthwave-pink"
          onChange={(event) =>
            activeStore.send({ type: 'setAirActivity', airActivity: Number(event.target.value) })
          }
        />
        <span className="text-sm tabular-nums text-synthwave-pink-soft">×{value.toFixed(2)}</span>
      </div>
    </div>
  )
}
