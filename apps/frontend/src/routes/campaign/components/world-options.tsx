import { useSelector } from '@xstate/store/react'

import { Switch } from '@/components/ui/switch'
import { isFogOfWarEnabled } from '@/logic/systems/intel'
import { activeStore } from '@/stores/active'

/** Campaign-wide supply and intel switches. */
export function WorldOptions() {
  const supplyMode = useSelector(
    activeStore,
    (state) => state.context.campaignParams?.supplyMode ?? 'virtual'
  )
  const revealEnemy = useSelector(activeStore, (state) => !isFogOfWarEnabled(state.context))

  return (
    <div className="space-y-3 rounded-lg border border-synthwave-pink/20 bg-synthwave-pink/5 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <label htmlFor="world-supply-convoys" className="text-sm font-medium text-white">
            Physical supply convoys
          </label>
          <div className="text-sm text-white/40">
            Cargo reaches objectives when trucks arrive. Turn off for continuous supply
          </div>
        </div>
        <Switch
          id="world-supply-convoys"
          checked={supplyMode === 'convoy'}
          onCheckedChange={(checked) =>
            activeStore.trigger.setSupplyMode({ supplyMode: checked ? 'convoy' : 'virtual' })
          }
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <label htmlFor="world-reveal-enemy" className="text-sm font-medium text-white">
            Reveal enemy
          </label>
          <div className="text-sm text-white/40">
            No fog of war: every enemy unit on the map and open to the planners
          </div>
        </div>
        <Switch
          id="world-reveal-enemy"
          checked={revealEnemy}
          onCheckedChange={(checked) => activeStore.trigger.setFogOfWar({ fogOfWar: !checked })}
        />
      </div>
    </div>
  )
}
