import { describe, expect, test } from 'vitest'

import { createCareerTelemetryConfig } from './career-telemetry'

type Campaign = Parameters<typeof createCareerTelemetryConfig>[0]

describe('career telemetry export configuration', () => {
  test('classic campaigns and uncrewed careers do not enable telemetry polling', () => {
    expect(createCareerTelemetryConfig({} as Campaign)).toEqual([])
    expect(
      createCareerTelemetryConfig({ career: { airframes: [] } } as unknown as Campaign)
    ).toEqual([])
  })
  test('only sortie members are tracked, with lower stress thresholds for attack aircraft and helicopters', () => {
    const campaign = {
      career: {
        airframes: [
          { id: 'fighter', aircraftName: 'F-16C_50' },
          { id: 'attack', aircraftName: 'A-10A' },
          { id: 'helo', aircraftName: 'AH-64D_BLK_II' },
          { id: 'spare', aircraftName: 'F-16C_50' }
        ],
        sortie: {
          members: [
            { airframeId: 'fighter', unitName: 'Own-1' },
            { airframeId: 'attack', unitName: 'Own-2' },
            { airframeId: 'helo', unitName: 'Own-3' }
          ]
        }
      }
    } as unknown as Campaign
    expect(createCareerTelemetryConfig(campaign)).toEqual([
      { name: 'Own-1', positiveGLimit: 6, negativeGLimit: -2, hardLandingSinkRate: 3 },
      { name: 'Own-2', positiveGLimit: 4, negativeGLimit: -1, hardLandingSinkRate: 3 },
      { name: 'Own-3', positiveGLimit: 2.5, negativeGLimit: -0.5, hardLandingSinkRate: 2 }
    ])
  })
})
