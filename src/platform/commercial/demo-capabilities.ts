/** Standalone samples are separate from company content. Only implemented languages
 * are offered in the catalog. Unregistered renderers stay unavailable.
 */
const genericSamples = new Set([
  'power-engineering-v1','precision-light-v1','executive-industrial-pro-v1',
  'atelier-industry-v1','allynav-v1','interior-575-v1','machinery-710-v1',
  'solar-test-655-v1','plush-607-v1','plush-712-v1','trinasolar-energy-v1','spec-supply-v1',
])
export function demoLocales(key: string): readonly string[] {
  if (key === 'power-705-v1' || key === 'autoparts-571-v1') return ['zh','en','es','ar','id','de']
  return genericSamples.has(key) ? ['zh'] : []
}
