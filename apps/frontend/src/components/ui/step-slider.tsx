import { cn } from '@/lib/utils'

export type StepSliderOption<T extends string> = {
  value: T
  label: string
  /** Hide the tick label (the dot stays) so long scales do not crowd their labels. */
  showLabel?: boolean
}

/** A slider that snaps to a fixed set of options, with a dot and optional label per option. */
export function StepSlider<T extends string>({
  id,
  options,
  value,
  onValueChange,
  disabled,
  describedBy,
  ariaLabel
}: {
  id: string
  options: readonly StepSliderOption<T>[]
  value: T
  onValueChange: (value: T) => void
  disabled?: boolean
  describedBy?: string
  ariaLabel?: string
}) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  )
  const lastIndex = Math.max(1, options.length - 1)

  return (
    <div className={cn('space-y-1', disabled && 'opacity-40')}>
      <div className="relative h-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/10"
        >
          <div
            className="h-full rounded-full bg-primary/30"
            style={{ width: `${(selectedIndex / lastIndex) * 100}%` }}
          />
          {options.map((option, index) => (
            <span
              key={option.value}
              className={cn(
                'absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full',
                index <= selectedIndex ? 'bg-primary/60' : 'bg-[#6b4767]'
              )}
              style={{ left: `${(index / lastIndex) * 100}%` }}
            />
          ))}
        </div>
        <input
          id={id}
          type="range"
          min={0}
          max={options.length - 1}
          step={1}
          value={selectedIndex}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-describedby={describedBy}
          aria-valuetext={options[selectedIndex]?.label}
          onChange={(event) => {
            const option = options[Number(event.target.value)]
            if (option) onValueChange(option.value)
          }}
          className="step-slider relative h-5 w-full cursor-pointer disabled:cursor-not-allowed"
        />
      </div>
      <div aria-hidden="true" className="relative h-4 text-[10px]">
        {options.map((option, index) =>
          option.showLabel === false ? null : (
            <span
              key={option.value}
              className={cn(
                'absolute whitespace-nowrap text-white/40',
                index === 0
                  ? 'translate-x-0'
                  : index === options.length - 1
                    ? '-translate-x-full'
                    : '-translate-x-1/2',
                index === selectedIndex && 'font-medium text-primary'
              )}
              style={{
                left:
                  index === 0
                    ? '0%'
                    : index === options.length - 1
                      ? '100%'
                      : `calc(${(index / lastIndex) * 100}% + ${8 - (index / lastIndex) * 16}px)`
              }}
            >
              {option.label}
            </span>
          )
        )}
      </div>
    </div>
  )
}

/**
 * Options for a numeric scale from min to max in fixed steps. At most `maxLabels` evenly spaced
 * ticks get a label; the first and last always do.
 */
export function numericStepOptions(
  { min, max, step }: { min: number; max: number; step: number },
  format: (value: number) => string,
  maxLabels = 6
): StepSliderOption<string>[] {
  const count = Math.round((max - min) / step) + 1
  const labelEvery = Math.max(1, Math.ceil((count - 1) / (maxLabels - 1)))
  return Array.from({ length: count }, (_, index) => {
    const value = Number((min + index * step).toFixed(6))
    return {
      value: String(value),
      label: format(value),
      showLabel: index === 0 || index === count - 1 || index % labelEvery === 0
    }
  })
}

/** The option of a numeric scale closest to `value`, so values off the grid still select a step. */
export function nearestStepValue(options: readonly StepSliderOption<string>[], value: number) {
  let best = options[0]?.value ?? String(value)
  let bestDistance = Number.POSITIVE_INFINITY
  for (const option of options) {
    const distance = Math.abs(Number(option.value) - value)
    if (distance < bestDistance) {
      best = option.value
      bestDistance = distance
    }
  }
  return best
}
