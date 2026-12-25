import type { MatrixPage } from './content'

// Conversion is applied only to explicit metric values; unknown values remain unknown.
export function dualUnits(value: string) {
  return value.replace(/(\d+(?:[–-]\d+)?) (sets|pcs)\/m²/g, (text, count: string, unit: string) =>
    `${text} (${count.replace(/\d+/g, n => (Number(n) * 9.290304).toFixed(1))} ${unit} per roofing square)`
  ).replace(/(\d+(?:\.\d+)?(?:\s*(?:×|\/|to|–|-)\s*\d+(?:\.\d+)?)*)\s*(mm|kg\/m²|m²|m)(?![a-z²])/g, (whole, numbers: string, unit: string) => {
    const factors: Record<string, [number, string]> = { mm: [1 / 25.4, 'in'], m: [1 / 0.3048, 'ft'], 'm²': [1 / 0.09290304, 'sq ft'], 'kg/m²': [0.09290304 / 0.45359237, 'lb/sq ft'] }
    const [factor, label] = factors[unit]
    return `${whole} (${numbers.replace(/\d+(?:\.\d+)?/g, (n) => (Number(n) * factor).toFixed(2))} ${label})`
  })
}

export function engineeringFor(page: MatrixPage) {
  const text = `${page.slug} ${page.title}`.toLowerCase()
  const masonry = /brick|veneer|carv|screen|lattice|paver|wall|masonry|facades/.test(text)
  const resin = page.slug === 'asa-synthetic-resin-roof-tiles'
  const metal = /aluminum|copper|metal|pvdf/.test(text)
  const panel = resin || metal
  const stone = page.slug === 'bluestone-and-granite-carving'
  const paving = page.slug.includes('paver')
  const coping = page.slug.includes('coping')
  const ornate = /carv|screen|lattice|ornament|beast/.test(text)
  const rows = masonry ? [
    ['Full brick', 'Load-bearing or facing', '240 × 115 × 53 mm (9.45 × 4.53 × 2.09 in)', 'Confirm strength and moisture details'],
    ['Thin veneer', 'Cladding over a designed substrate', '12–18 mm (0.47–0.71 in) reference', 'Confirm adhesive, movement joints and pull-off'],
    ['Carved or modular work', 'Decorative relief and screens', 'Drawing-specific dimensions', 'Approve mock-up and independent support'],
  ] : [
    ['Small grey clay', '45–65 kg/m² (9.22–13.31 lb/sq ft)', '80–110 pcs/m² (7.43–10.22 pcs/sq ft)', 'Confirm lap with mock-up'],
    ['Imperial glazed', '55–75 kg/m² (11.26–15.36 lb/sq ft)', 'Size 6: 16–20 sets/m² (1.49–1.86 sets/sq ft)', 'Allow for ridges and fittings'],
    ['Aluminum / copper', '4–7 kg/m² (0.82–1.43 lb/sq ft)', 'Determine from approved profile', 'Engineered mechanical fixing'],
    ['ASA resin', '5–6 kg/m² (1.02–1.23 lb/sq ft)', 'Determine from effective panel cover', 'Allow thermal movement'],
  ]
  const checks = panel ? [
    'Measure effective cover after the approved side lap. Divide the roof width by the working width and round up per slope. Check cut sheets, end laps and ridge allowances separately before comparing installed cost.',
    resin ? 'Request the profile drawing, overall thickness tolerance and weather-facing layer identification. Compare the delivered cross-section with the signed sample and record batch marks before the sheets are installed.' :
      'Confirm substrate alloy, thickness tolerance and finish on the inspection record. Ask the designer to review contact between dissimilar metals, fastener compatibility and the drainage route below copper components.',
    'Request the approved support layout, fastener positions, wind design and movement allowances for this profile. Verify the proposed edge and corner zones against the project drawings. A nominal sheet weight cannot establish uplift capacity.',
    'Check the first delivery for damaged edges, distortion and abrasion before unloading the remaining bundles. Photograph defects beside the package number. Keep suspect sheets separate and compare their interlock against the approved trial assembly.',
  ] : paving ? [
    'Approve the finished surface, intended traffic, wet slip test and abrasion requirement before comparing prices. A decorative wall brick is not a substitute for a tested paving unit.',
    'Check the base, drainage falls, edge restraints and movement joints against the landscape drawing. Record thresholds and drain levels before ordering cut perimeter pieces.',
    'Lay a sample bay across multiple packs. Measure actual joint widths and compare thickness variation, rocking and surface lippage against the agreed acceptance criteria.',
    'Confirm the proposed cleaning method on a spare piece. Photograph any staining or chipped arrises by pallet and retain matching repair stock for future utility access.',
  ] : stone ? [
    'Record the quarry source, stone type, bedding orientation and surface finish on the approval sample. Compare color variation in dry and wet conditions before releasing the cutting schedule.',
    'Check the deepest relief, remaining stone thickness and finished panel mass against the approved shop drawings. Ask the structural designer to verify supports and anchor locations for the actual stone.',
    'Inspect corners and narrow carved features under raking light. Record veins or apparent fissures beside a scale and refer uncertain pieces for review before installation.',
    'Dry assemble adjoining panels in sequence and check alignment across joints. Support the stone independently of projecting relief and document each crate orientation for unloading.',
  ] : coping ? [
    'Measure finished wall width including render at straight runs, piers and corners. Mark every change in width before selecting cap sizes.',
    'Check the approved section for overhang and drip clearance on both faces. Trial-fit a corner and a straight joint before committing the entire run.',
    'Coordinate the bedding, joint treatment and waterproof layer with the wall designer. Verify that the selected cap drains away from vulnerable finishes.',
    'Inspect the underside drip grooves, arrises and glaze on receipt. Keep replacement corners separate from straight units in the packing schedule.',
  ] : masonry ? [
    'Review the substrate, foundation and wall ties with the project engineer. Decorative veneers and freestanding screens require their own support and movement-joint design; do not assume that the cladding is structural.',
    'Confirm joint thickness, mortar compatibility, drainage and water shedding on a sample panel. Keep moisture out of the wall and allow it to dry; a coating is not a substitute for a functioning moisture detail.',
    'For reduction-fired grey clay, inspect a sacrificial broken sample for a consistent grey cross-section. A single fracture is a screening check, not laboratory proof of manufacturing method or long-term durability.',
    'Inspect relief edges and mounting points before dispatch; dry-assemble numbered screen-wall parts, record tolerances and secure each piece independently where specified by the structural engineer.',
  ] : [
    'Measure the actual roof pitch, spans and installed dead load before selecting a profile. The source material suggests 22–35° (approximately 5:12–8:12) as a preliminary range; final minimum pitch depends on the tested system, climate and local code.',
    'For dry fixing, coordinate deck, water control layer, counter-battens, battens and approved fasteners as a complete assembly. Confirm ventilation and drainage paths; do not substitute an untested attachment schedule.',
    'For mortar beds, specify compatible bedding, drainage, movement joints, eave drip and a suitable waterproof layer. For steep or exposed roofs, the project engineer must specify the mechanical fixing and wind-uplift design.',
    'Compare approved samples under angled light, inspect edges and glaze for damage, and request water absorption and frost test evidence for the actual material and batch. A visual check alone cannot establish frost resistance.',
  ]
  const benchmark = panel
    ? 'Use the approved roof assembly specification and destination requirements. Obtain separate evidence for weather exposure, thermal movement and wind resistance. Clay tile absorption grades do not qualify a sheet system.'
    : masonry
      ? 'Select the test method for the intended use: facing, paving, coping or decorative assembly. Specify sampling, conditioning and acceptance limits with the project laboratory. Roof tile classifications cannot qualify masonry or stone.'
      : ''
  return { rows, checks, masonry, metal, ornate, panel, resin, stone, paving, coping, benchmark }
}
