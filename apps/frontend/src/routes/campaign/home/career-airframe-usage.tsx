import type { schemas } from '@dcc/contracts'
import type * as z from 'zod'

type Airframe = z.infer<typeof schemas.campaign.careerAirframe>

export function CareerAirframeUsage({ airframe }: { airframe: Airframe }) {
  const usage = airframe.usage
  if (!usage)
    return (
      <p className="w-full text-xs text-white/40">
        Usage tracking begins with your next exported sortie.
      </p>
    )
  return (
    <details className="w-full border-t border-white/10 pt-2">
      <summary className="cursor-pointer text-xs text-white/65">
        Service history · {(usage.flightSeconds / 3600).toFixed(1)} h · {usage.landings} landings
      </summary>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
        {[
          ['Flight time', `${(usage.flightSeconds / 3600).toFixed(2)} h`],
          ['Takeoffs / landings', `${usage.takeoffs} / ${usage.landings}`],
          ['Weapons released', usage.weaponsReleased],
          ['Gun rounds fired', usage.gunRoundsFired],
          ['Estimated G range', `${usage.minG.toFixed(1)} to ${usage.peakG.toFixed(1)} G`],
          ['Overstress exposure', `${usage.overstressGSeconds.toFixed(1)} G·s`],
          ['Hard landings', usage.hardLandings],
          ['Max touchdown sink', `${usage.maxLandingSinkRate.toFixed(1)} m/s`]
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-white/40">{label}</dt>
            <dd className="mt-0.5 text-white/80">{value}</dd>
          </div>
        ))}
      </dl>
      {airframe.lastSortieWear ? (
        <div className="mt-3 text-xs leading-5 text-white/55">
          <p className="text-synthwave-cyan">Last sortie wear</p>
          <p>
            Flight {(airframe.lastSortieWear.flight * 100).toFixed(2)}% · Cycles{' '}
            {(airframe.lastSortieWear.cycles * 100).toFixed(2)}% · Weapons{' '}
            {(airframe.lastSortieWear.weapons * 100).toFixed(2)}% · G-load{' '}
            {(airframe.lastSortieWear.overstress * 100).toFixed(2)}% · Hard landings{' '}
            {(airframe.lastSortieWear.landing * 100).toFixed(2)}%
          </p>
        </div>
      ) : null}
      <p className="mt-2 text-xs leading-5 text-white/35">
        G-loads and touchdown sink rates are sampled estimates. Repairs restore condition; service
        history is retained.
      </p>
    </details>
  )
}
