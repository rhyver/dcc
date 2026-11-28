import type { schemas } from '@dcc/contracts'
import type { CareerAircraft, CareerLoadout } from '@dcc/data'
import { Check, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import type * as z from 'zod'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { getCareerLoadoutSummary, getLoadoutShortfall } from '@/logic/career/career'

type Career = z.infer<typeof schemas.campaign.career>
type Task = z.infer<typeof schemas.task>

export function CareerLoadoutPicker({
  career,
  aircraft,
  task,
  loadouts,
  selected,
  automatic,
  flightSize,
  onSelect,
  onNewPreset,
  onEditPreset
}: {
  career: Career
  aircraft: CareerAircraft
  task?: Task
  loadouts: CareerLoadout[]
  selected?: CareerLoadout
  automatic: boolean
  flightSize: number
  onSelect: (id: string | null) => void
  onNewPreset: () => void
  onEditPreset: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const shortage = selected ? getLoadoutShortfall(career, aircraft, selected, flightSize) : []
  return (
    <div className="space-y-2">
      <div className="rounded-md border border-synthwave-cyan/35 bg-synthwave-cyan/5 p-3">
        <div className="mb-1 text-[10px] uppercase tracking-[0.15em] text-synthwave-cyan">
          {automatic ? 'Automatic loadout' : 'Your selection'}
        </div>
        <div className="text-sm font-semibold text-white">
          {selected?.name ?? 'No loadout available'}
        </div>
        {selected ? (
          <p className="mt-1 text-xs leading-5 text-white/65">
            {getCareerLoadoutSummary(aircraft, selected)}
          </p>
        ) : null}
        {selected && task && !selected.tasks.includes(task) ? (
          <p className="mt-2 text-xs text-amber-200">
            Check these stores suit your {task} mission.
          </p>
        ) : null}
        {selected ? (
          <p
            className={cn(
              'mt-2 text-xs leading-5',
              shortage.length ? 'text-synthwave-pink' : 'text-synthwave-cyan/80'
            )}
          >
            {shortage.length
              ? `Missing: ${shortage.map((entry) => `${entry.needed - entry.owned}× ${entry.name}`).join(', ')}`
              : `In stock for ${flightSize === 1 ? 'your aircraft' : `all ${flightSize} aircraft`}`}
          </p>
        ) : null}
        {!automatic ? (
          <button
            type="button"
            className="mt-2 text-xs text-synthwave-cyan underline underline-offset-4"
            onClick={() => onSelect(null)}
          >
            Use automatic loadout
          </button>
        ) : null}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button type="button" size="sm" variant="outline" className="w-full">
            Change loadout
          </Button>
        </DialogTrigger>
        <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden border-synthwave-cyan/30 bg-synthwave-dark/95 p-0 text-synthwave-light backdrop-blur-xl sm:max-w-4xl">
          <DialogHeader className="shrink-0 border-b border-white/10 px-6 py-5 text-left">
            <DialogTitle className="retro-font text-synthwave-cyan">Choose loadout</DialogTitle>
            <DialogDescription className="text-white/55">
              {aircraft.displayName}
              {task ? ` · ${task}` : ''} · {flightSize} aircraft
            </DialogDescription>
          </DialogHeader>
          <div
            className="synthwave-scrollbar grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-6 py-4 sm:grid-cols-2"
            role="group"
            aria-label="Available loadouts"
          >
            {loadouts.map((entry) => {
              const own = career.presets.some((preset) => preset.id === entry.id)
              const short = getLoadoutShortfall(career, aircraft, entry, flightSize).length > 0
              return (
                <div
                  key={entry.id}
                  className={cn(
                    'flex items-start gap-2 rounded-md border p-4',
                    selected?.id === entry.id
                      ? 'border-synthwave-cyan/50 bg-synthwave-cyan/10'
                      : 'border-white/10'
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={selected?.id === entry.id}
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      onSelect(entry.id)
                      setOpen(false)
                    }}
                  >
                    <span className="flex items-center gap-2 text-sm text-white/85">
                      {entry.name}
                      {selected?.id === entry.id ? (
                        <Check className="h-3 w-3 text-synthwave-cyan" />
                      ) : null}
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-white/45">
                      {getCareerLoadoutSummary(aircraft, entry)}
                    </span>
                    <span
                      className={cn(
                        'mt-1 block text-[10px]',
                        short ? 'text-synthwave-pink' : 'text-synthwave-cyan/70'
                      )}
                    >
                      {short ? 'Missing stores' : 'In stock'}
                      {task && entry.tasks.includes(task) ? ` · For ${task}` : ''}
                      {own ? ' · Saved preset' : ''}
                    </span>
                  </button>
                  {own ? (
                    <button
                      type="button"
                      className="p-1 text-white/50 hover:text-white"
                      aria-label={`Edit ${entry.name}`}
                      onClick={() => onEditPreset(entry.id)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              )
            })}
          </div>
          <DialogFooter className="shrink-0 border-t border-white/10 px-6 py-4">
            <Button
              size="sm"
              variant="ghost"
              className="sm:mr-auto text-white/65"
              onClick={onNewPreset}
            >
              <Plus className="h-3 w-3" />
              Create a custom loadout
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onSelect(null)
                setOpen(false)
              }}
            >
              Use automatic loadout
            </Button>
            <Button type="button" size="sm" onClick={() => setOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
