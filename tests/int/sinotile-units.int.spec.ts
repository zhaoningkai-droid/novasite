import { describe, expect, it } from 'vitest'
import { dualUnits } from '@/platform/antique-tile/engineering'

describe('SinoTile purchasing units', () => {
  it('converts dimensions and mass per projected area', () => {
    expect(dualUnits('200 × 180 mm')).toContain('7.87 × 7.09 in')
    expect(dualUnits('55–75 kg/m²')).toContain('11.26–15.36 lb/sq ft')
    expect(dualUnits('300 m²')).toContain('3229.17 sq ft')
  })
  it('multiplies coverage by the area of one US roofing square', () => {
    expect(dualUnits('16–20 sets/m²')).toContain('148.6–185.8 sets per roofing square')
    expect(dualUnits('80–110 pcs/m²')).toContain('743.2–1021.9 pcs per roofing square')
  })
})

import { matrixPages } from '@/platform/antique-tile/content'
import { engineeringFor } from '@/platform/antique-tile/engineering'

describe('SinoTile material-specific inspection criteria', () => {
  it.each([
    ['asa-synthetic-resin-roof-tiles', 'weather-facing'],
    ['aluminum-and-copper-antique-tiles', 'alloy'],
    ['typhoon-resistant-metal-roofs', 'wind design'],
    ['bluestone-and-granite-carving', 'quarry'],
    ['300x300-450x450mm-antique-floor-paver', 'wet slip'],
    ['180-600mm-wall-coping-cap-tile', 'drip clearance'],
    ['chinese-restaurant-and-hotel-facades', 'substrate'],
  ])('checks %s without prescribing clay roof pitch', (slug, criterion) => {
    const page = matrixPages.find(item => item.slug === slug)!
    const spec = engineeringFor(page)
    expect(spec.checks.join(' ')).toContain(criterion)
    expect(spec.checks.join(' ')).not.toContain('22–35°')
    expect(spec.benchmark).not.toBe('')
  })
})
