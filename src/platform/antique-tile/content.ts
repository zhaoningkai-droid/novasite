export const SINO_TILE_SLUG = 'sinotile-sourcing'
export const SINO_TILE_TEMPLATE = 'executive-industrial-pro-v1'
export const BRAND = 'SinoTile Sourcing'
export const WHATSAPP = 'https://wa.me/8613930070808?text=Hi%2C%20I%20would%20like%20to%20inquire%20about%20traditional%20Chinese%20roof%20tiles.'

export type Dimension = 'products' | 'materials' | 'solutions' | 'specs'
export type MatrixPage = {
  dimension: Dimension
  slug: string
  title: string
  summary: string
  dimensions: string
  absorption: string
  freezeThaw: string
  standard: string
  detail: string
  related: string[]
  image: string
  imageAlt: string
  productCategory?: 'Roof Tiles' | 'Bricks & Veneer' | 'Carvings & Walls' | 'Metal & Resin'
}

const productImage = (slug: string) => `/sites/sinotile/products/${slug}.webp`
const productForPage: Record<string, string> = {
  'reduction-fired-grey-clay': 'grey-clay-roof-tiles',
  'high-temp-mineral-glaze': 'glazed-roof-tiles',
  'imperial-yellow-glaze': 'glazed-roof-tiles',
  'peacock-blue-and-emerald-green-glaze': 'glazed-roof-tiles',
  'matte-black-and-antique-grey-glaze': 'grey-clay-roof-tiles',
  'hand-carved-sintered-clay': 'chinese-brick-carving',
  'pvdf-aluminum-and-pure-copper': 'aluminum-and-copper-antique-tiles',
  'bluestone-and-granite-carving': 'chinese-brick-carving',
  'heritage-restoration-replication': 'grey-clay-roof-tiles',
  'cold-climate-antique-roofs': 'glazed-roof-tiles',
  'typhoon-resistant-metal-roofs': 'aluminum-and-copper-antique-tiles',
  'chinese-restaurant-and-hotel-facades': 'thin-grey-brick-veneer',
  'garden-wall-capping-coping': 'chinese-screen-walls',
  'courtyard-entrance-screen-walls': 'chinese-screen-walls',
  'size-6-imperial-glazed-tile': 'glazed-roof-tiles',
  'size-7-8-courtyard-barrel-tile': 'barrel-and-pan-roof-tiles',
  '200x180mm-small-grey-tile': 'grey-clay-roof-tiles',
  '300x400mm-s-shape-glazed-tile': 'glazed-roof-tiles',
  '240x115x53mm-standard-grey-brick': 'traditional-chinese-grey-bricks',
  '216x105x43mm-traditional-grey-brick': 'traditional-chinese-grey-bricks',
  '240x53x15mm-thin-brick-veneer': 'thin-grey-brick-veneer',
  '300x300-450x450mm-antique-floor-paver': 'traditional-chinese-grey-bricks',
  '180-600mm-wall-coping-cap-tile': 'chinese-screen-walls',
  '3200mm-modular-brick-screen-wall': 'chinese-screen-walls',
}
const sceneForSolution: Record<string, string> = {
  'chinese-temple-roofs': 'temple-roof',
  'chinatown-archways-paifang': 'chinatown-archway',
  'chinese-courtyard-siheyuan': 'courtyard-wall',
  'suzhou-gardens-and-pavilions': 'chinese-garden',
}
const categoryForProduct = (slug: string): MatrixPage['productCategory'] =>
  /aluminum|copper|asa-synthetic/.test(slug) ? 'Metal & Resin' :
  /brick-carving|screen-walls|lattice-windows/.test(slug) ? 'Carvings & Walls' :
  /bricks|veneer/.test(slug) ? 'Bricks & Veneer' : 'Roof Tiles'

type SourceRow = [string, string, string, string?]
const products: SourceRow[] = [
  ['glazed-roof-tiles', 'Chinese Glazed Roof Tiles', 'Imperial barrel and pan tiles for temple and heritage roofs.', 'Sizes 2–9; common sizes 5–8; 3–6% absorption; −20°C to +20°C, 50 cycles; JC/T 765-2015 / WW/T 0073-2017'],
  ['grey-clay-roof-tiles', 'Traditional Chinese Grey Clay Roof Tiles', 'Full-body reduction-fired grey clay tiles for traditional pitched roofs.', '1120–1150°C firing; ≤8–8.5% absorption; GB/T 21149-2019 / WW/T 0050-2014'],
  ['barrel-and-pan-roof-tiles', 'Imperial Barrel & Pan Roof Tiles', 'Matched Tongwa and Banwa roof systems with eave-end and drip tiles.', 'Barrel 105–180 × 300–420 mm; pan 180–280 × 320–450 mm'],
  ['fish-scale-and-leaf-roof-tiles', 'Fish-Scale, Leaf & Interlocking Clay Tiles', 'Pressed clay formats for patterned roof surfaces and rain channels.', '280 × 150 mm / 300 × 180 mm; J-type 305 × 305 mm; ≤6% absorption'],
  ['roof-ridge-ornaments-and-beasts', 'Roof Ridge Finials & Imperial Beasts', 'Ridge and corner ceramic ornaments coordinated with the roof package.', 'Dragon finials 300–1800 mm; roof beasts 150–450 mm; sets of 1, 3, 5, 7 or 9'],
  ['traditional-chinese-grey-bricks', 'Traditional Chinese Grey Bricks', 'Hand-molded and machine-pressed reduction-fired bricks for heritage work.', '240 × 115 × 53 mm / 216 × 105 × 43 mm; MU15–MU30; ≤12% absorption; GB/T 5101-2017 / WW/T 0049-2014'],
  ['thin-grey-brick-veneer', 'Thin Antique Grey Brick Veneer', 'Kiln-fired clay veneer and matching corner returns for lightweight cladding.', '240 × 53 × 12–18 mm / 240 × 60 × 15 mm / 200 × 60 × 15 mm'],
  ['chinese-brick-carving', 'Chinese Architectural Brick Carving', 'Hand-carved or mold-pressed sintered clay relief for architectural details.', 'Tiles 300 × 300 to 1200 × 1200 mm; murals 2–20 m; relief 15–50 mm'],
  ['chinese-screen-walls', 'Modular Chinese Screen Walls', 'Numbered Yingbi kits with base, relief mural, eaves and roof cap.', 'Standard width 2.2–6.0 m; custom up to 20 m; dry-hung option available'],
  ['clay-lattice-windows', 'Traditional Chinese Clay Lattice Windows', 'Kiln-fired lattice panels for garden walls and ventilation openings.', 'Square 400–1000 mm; round 500–1200 mm'],
  ['aluminum-and-copper-antique-tiles', 'Aluminum & Copper Antique Roof Tiles', 'Mechanically fixed lightweight metal alternatives for steel roof structures.', '3003/3004 aluminum 0.8–1.5 mm; T2 copper 0.8–1.2 mm; 4–7 kg/m²'],
  ['asa-synthetic-resin-roof-tiles', 'ASA Synthetic Resin Antique Roof Tiles', 'Co-extruded ASA/PVC profiles for renovation and flat-to-pitched work.', 'Width 880 / 1050 mm; thickness 2.5 / 3.0 mm; 5–6 kg/m²; JG/T 346-2011'],
]
const materials: SourceRow[] = [
  ['reduction-fired-grey-clay', 'Reduction-Fired Grey Clay', 'Full-body charcoal grey clay produced through steam reduction.', '1120–1150°C firing'],
  ['high-temp-mineral-glaze', 'High-Temperature Mineral Glaze', 'A biscuit-fired ceramic body with a second mineral-glaze firing.', 'Glaze firing 1080–1180°C; glazed tile absorption 3–6%'],
  ['imperial-yellow-glaze', 'Imperial Yellow Glazed Ceramic', 'A classical glazed finish specified for temple and palace roofing.', 'Select tile sizes 2–9; glazed tile absorption 3–6%'],
  ['peacock-blue-and-emerald-green-glaze', 'Peacock Blue & Emerald Green Glaze', 'Architectural glaze options for archways, pavilions and halls.', 'Select tile sizes 2–9; glazed tile absorption 3–6%'],
  ['matte-black-and-antique-grey-glaze', 'Matte Black & Antique Grey Finish', 'Low-gloss roof finishes for contemporary courtyard projects.', 'Dimensions follow the selected tile profile'],
  ['hand-carved-sintered-clay', 'Hand-Carved Sintered Clay', 'Chiseled relief work for mural panels and entrance details.', 'Relief depth 30–50 mm; tiles 300 × 300 to 1200 × 1200 mm'],
  ['pvdf-aluminum-and-pure-copper', 'PVDF Aluminum & T2 Pure Copper', 'Metal finishes for mechanically fixed lightweight antique roof systems.', '3003/3004 aluminum 0.8–1.5 mm; T2 copper 0.8–1.2 mm'],
  ['bluestone-and-granite-carving', 'Bluestone & Granite Carving', 'Stone components matched to grey brick architectural palettes.', 'Pillar bases, drum stones, balustrades and steps to drawing'],
]
const solutions: SourceRow[] = [
  ['chinese-temple-roofs', 'Chinese Temple & Monastery Roof Systems', 'Complete glazed tile and ridge ornament packages coordinated to roof drawings.', 'Confirm roof area, pitch, selected tile size and ridge plan'],
  ['chinatown-archways-paifang', 'Chinatown Archways & Paifang', 'Multi-tiered eave and ornament packages for overseas cultural landmarks.', 'Confirm archway elevation, eave spans and destination port'],
  ['chinese-courtyard-siheyuan', 'Chinese Courtyards & Siheyuan', 'Coordinated barrel tiles, grey bricks and entrance screen walls.', 'Select roof tiles and brick sizes from approved drawing'],
  ['suzhou-gardens-and-pavilions', 'Suzhou Gardens & Pavilions', 'Small grey tiles, lattice windows and clay floor pavers for garden structures.', 'Confirm roof geometry, window openings and paving area'],
  ['heritage-restoration-replication', 'Heritage Restoration & Tile Replication', 'Non-standard replacement tiles matched from fragments or dimensioned drawings.', 'Send 1–2 fragments or measured drawings; sample firing target 7–15 days'],
  ['cold-climate-antique-roofs', 'Cold-Climate Antique Roofs', 'Roof tile selection based on local winter exposure and documented testing.', 'Glazed tile absorption 3–6%; referenced freeze-thaw −20°C to +20°C for 50 cycles'],
  ['typhoon-resistant-metal-roofs', 'Coastal Lightweight Metal Roofs', 'Mechanically fixed aluminum and copper roofs for exposed structures.', 'Metal tile system 4–7 kg/m²; confirm fastening schedule by engineer'],
  ['chinese-restaurant-and-hotel-facades', 'Chinese Restaurant & Hotel Facades', 'Thin brick veneer, light screen walls and decorative eaves for commercial interiors.', 'Veneer 12–18 mm; screen wall dimensions to drawing'],
  ['garden-wall-capping-coping', 'Garden Wall Capping & Coping', 'One-piece double-sided caps with drip edges for courtyard walls.', 'Wall widths 180–600 mm; select cap profile to wall section'],
  ['courtyard-entrance-screen-walls', 'Courtyard Entrance Screen Walls', 'Modular Yingbi kits with relief center, frame and roof cap.', 'Standard wall width 2.2–6.0 m; custom up to 20 m'],
]
const specs: SourceRow[] = [
  ['size-6-imperial-glazed-tile', 'STS-GLZ-06 · Size 6 Imperial Glazed Tile', 'Barrel and pan tile set for main halls and large temples.', 'Size 6; approximately 16–20 sets/m²'],
  ['size-7-8-courtyard-barrel-tile', 'STS-GLZ-07 · Size 7/8 Barrel & Pan Tile', 'Courtyard, gate and pavilion roof tile set.', 'Size 7/8; approximately 18–22 sets/m²'],
  ['200x180mm-small-grey-tile', 'STS-CLY-200 · Small Grey Clay Tile', 'Curved reduction-fired tile for overlapping traditional roof courses.', '200 × 180 × 8–12 mm; approximately 80–110 pcs/m²'],
  ['300x400mm-s-shape-glazed-tile', 'STS-SGL-300 · S-Shape Glazed Tile', 'Integrated interlocking roof tile for dry-hung installation.', '300 × 400 mm; approximately 10–12 pcs/m²'],
  ['240x115x53mm-standard-grey-brick', 'STS-BRK-95 · Standard Grey Brick', 'Type 95 reduction-fired grey brick for architectural masonry.', '240 × 115 × 53 mm; MU15–MU30'],
  ['216x105x43mm-traditional-grey-brick', 'STS-BRK-85 · Traditional Grey Brick', 'Type 85 grey brick for historic courtyard proportions.', '216 × 105 × 43 mm'],
  ['240x53x15mm-thin-brick-veneer', 'STS-VNR-15 · Thin Grey Brick Veneer', 'Lightweight fired-clay veneer with matching corner returns.', '240 × 53 × 15 mm'],
  ['300x300-450x450mm-antique-floor-paver', 'STS-FLR-450 · Antique Floor Paver', 'Sintered clay paver formats for courtyard paving.', '300 × 300 / 450 × 450 / 600 × 600 mm; thickness 35–60 mm'],
  ['180-600mm-wall-coping-cap-tile', 'STS-CAP-240 · Wall Coping Cap Tile', 'One-piece glazed or grey clay cap for exposed courtyard walls.', 'Wall widths 180 / 240 / 370 / 500 mm'],
  ['3200mm-modular-brick-screen-wall', 'STS-YGB-3200 · Modular Screen Wall', 'Factory numbered brick-carving screen wall system.', 'Width 2.2–6.0 m; standard or dry-hung system'],
]

const relatedPaths: Record<string, string[]> = {
  'glazed-roof-tiles': ['/materials/high-temp-mineral-glaze', '/solutions/chinese-temple-roofs', '/specs/size-6-imperial-glazed-tile'],
  'grey-clay-roof-tiles': ['/materials/reduction-fired-grey-clay', '/solutions/suzhou-gardens-and-pavilions', '/specs/200x180mm-small-grey-tile'],
  'barrel-and-pan-roof-tiles': ['/materials/imperial-yellow-glaze', '/solutions/chinese-courtyard-siheyuan', '/specs/size-7-8-courtyard-barrel-tile'],
  'fish-scale-and-leaf-roof-tiles': ['/materials/reduction-fired-grey-clay', '/solutions/suzhou-gardens-and-pavilions', '/specs/200x180mm-small-grey-tile'],
  'roof-ridge-ornaments-and-beasts': ['/materials/imperial-yellow-glaze', '/solutions/chinatown-archways-paifang', '/specs/size-6-imperial-glazed-tile'],
  'traditional-chinese-grey-bricks': ['/materials/reduction-fired-grey-clay', '/solutions/chinese-courtyard-siheyuan', '/specs/240x115x53mm-standard-grey-brick'],
  'thin-grey-brick-veneer': ['/materials/reduction-fired-grey-clay', '/solutions/chinese-restaurant-and-hotel-facades', '/specs/240x53x15mm-thin-brick-veneer'],
  'chinese-brick-carving': ['/materials/hand-carved-sintered-clay', '/solutions/courtyard-entrance-screen-walls', '/specs/3200mm-modular-brick-screen-wall'],
  'chinese-screen-walls': ['/materials/hand-carved-sintered-clay', '/solutions/courtyard-entrance-screen-walls', '/specs/3200mm-modular-brick-screen-wall'],
  'clay-lattice-windows': ['/materials/reduction-fired-grey-clay', '/solutions/suzhou-gardens-and-pavilions', '/specs/216x105x43mm-traditional-grey-brick'],
  'aluminum-and-copper-antique-tiles': ['/materials/pvdf-aluminum-and-pure-copper', '/solutions/typhoon-resistant-metal-roofs', '/specs/size-7-8-courtyard-barrel-tile'],
  'asa-synthetic-resin-roof-tiles': ['/materials/pvdf-aluminum-and-pure-copper', '/solutions/typhoon-resistant-metal-roofs', '/specs/300x400mm-s-shape-glazed-tile'],
  'reduction-fired-grey-clay': ['/products/grey-clay-roof-tiles', '/solutions/heritage-restoration-replication', '/specs/200x180mm-small-grey-tile'],
  'high-temp-mineral-glaze': ['/products/glazed-roof-tiles', '/solutions/cold-climate-antique-roofs', '/specs/300x400mm-s-shape-glazed-tile'],
  'imperial-yellow-glaze': ['/products/glazed-roof-tiles', '/solutions/chinese-temple-roofs', '/specs/size-6-imperial-glazed-tile'],
  'peacock-blue-and-emerald-green-glaze': ['/products/glazed-roof-tiles', '/solutions/chinatown-archways-paifang', '/specs/size-7-8-courtyard-barrel-tile'],
  'matte-black-and-antique-grey-glaze': ['/products/barrel-and-pan-roof-tiles', '/solutions/chinese-courtyard-siheyuan', '/specs/size-7-8-courtyard-barrel-tile'],
  'hand-carved-sintered-clay': ['/products/chinese-brick-carving', '/solutions/courtyard-entrance-screen-walls', '/specs/3200mm-modular-brick-screen-wall'],
  'pvdf-aluminum-and-pure-copper': ['/products/aluminum-and-copper-antique-tiles', '/solutions/typhoon-resistant-metal-roofs', '/specs/size-7-8-courtyard-barrel-tile'],
  'bluestone-and-granite-carving': ['/products/chinese-screen-walls', '/solutions/courtyard-entrance-screen-walls', '/specs/3200mm-modular-brick-screen-wall'],
  'chinese-temple-roofs': ['/products/glazed-roof-tiles', '/materials/imperial-yellow-glaze', '/specs/size-6-imperial-glazed-tile'],
  'chinatown-archways-paifang': ['/products/roof-ridge-ornaments-and-beasts', '/materials/peacock-blue-and-emerald-green-glaze', '/specs/size-7-8-courtyard-barrel-tile'],
  'chinese-courtyard-siheyuan': ['/products/barrel-and-pan-roof-tiles', '/materials/reduction-fired-grey-clay', '/specs/size-7-8-courtyard-barrel-tile'],
  'suzhou-gardens-and-pavilions': ['/products/grey-clay-roof-tiles', '/materials/reduction-fired-grey-clay', '/specs/200x180mm-small-grey-tile'],
  'heritage-restoration-replication': ['/products/grey-clay-roof-tiles', '/materials/reduction-fired-grey-clay', '/specs/216x105x43mm-traditional-grey-brick'],
  'cold-climate-antique-roofs': ['/products/glazed-roof-tiles', '/materials/high-temp-mineral-glaze', '/specs/300x400mm-s-shape-glazed-tile'],
  'typhoon-resistant-metal-roofs': ['/products/aluminum-and-copper-antique-tiles', '/materials/pvdf-aluminum-and-pure-copper', '/specs/size-7-8-courtyard-barrel-tile'],
  'chinese-restaurant-and-hotel-facades': ['/products/thin-grey-brick-veneer', '/materials/reduction-fired-grey-clay', '/specs/240x53x15mm-thin-brick-veneer'],
  'garden-wall-capping-coping': ['/products/traditional-chinese-grey-bricks', '/materials/reduction-fired-grey-clay', '/specs/180-600mm-wall-coping-cap-tile'],
  'courtyard-entrance-screen-walls': ['/products/chinese-screen-walls', '/materials/hand-carved-sintered-clay', '/specs/3200mm-modular-brick-screen-wall'],
  'size-6-imperial-glazed-tile': ['/products/glazed-roof-tiles', '/materials/imperial-yellow-glaze', '/solutions/chinese-temple-roofs'],
  'size-7-8-courtyard-barrel-tile': ['/products/barrel-and-pan-roof-tiles', '/materials/peacock-blue-and-emerald-green-glaze', '/solutions/chinese-courtyard-siheyuan'],
  '200x180mm-small-grey-tile': ['/products/grey-clay-roof-tiles', '/materials/reduction-fired-grey-clay', '/solutions/suzhou-gardens-and-pavilions'],
  '300x400mm-s-shape-glazed-tile': ['/products/glazed-roof-tiles', '/materials/high-temp-mineral-glaze', '/solutions/cold-climate-antique-roofs'],
  '240x115x53mm-standard-grey-brick': ['/products/traditional-chinese-grey-bricks', '/materials/reduction-fired-grey-clay', '/solutions/chinese-courtyard-siheyuan'],
  '216x105x43mm-traditional-grey-brick': ['/products/traditional-chinese-grey-bricks', '/materials/reduction-fired-grey-clay', '/solutions/heritage-restoration-replication'],
  '240x53x15mm-thin-brick-veneer': ['/products/thin-grey-brick-veneer', '/materials/reduction-fired-grey-clay', '/solutions/chinese-restaurant-and-hotel-facades'],
  '300x300-450x450mm-antique-floor-paver': ['/products/traditional-chinese-grey-bricks', '/materials/reduction-fired-grey-clay', '/solutions/suzhou-gardens-and-pavilions'],
  '180-600mm-wall-coping-cap-tile': ['/products/traditional-chinese-grey-bricks', '/materials/high-temp-mineral-glaze', '/solutions/garden-wall-capping-coping'],
  '3200mm-modular-brick-screen-wall': ['/products/chinese-screen-walls', '/materials/hand-carved-sintered-clay', '/solutions/courtyard-entrance-screen-walls'],
}
const allRows: Record<Dimension, SourceRow[]> = { products, materials, solutions, specs }
const photos: Record<string, [string, string]> = {
  'size-7-8-courtyard-barrel-tile': ['pan-lap', 'Overlapping grey pans and raised covers at the eaves in Hainan'],
  'reduction-fired-grey-clay': ['courtyard-roof', 'Rows of weathered clay tiles on a courtyard roof in Shenzhen'],
  'size-6-imperial-glazed-tile': ['ridge-figures', 'Glazed ridge figures above green eave tiles at the Manchu palace'],
  'peacock-blue-and-emerald-green-glaze': ['green-glaze', 'Green glazed circular tile end with a raised decorative motif'],
  'hand-carved-sintered-clay': ['relief-panels', 'Three historical relief bricks displayed side by side'],
}
export const referenceCaption = (image: string) =>
  image.includes('asa-synthetic') ? 'Clay roof shown for profile reference only. Confirm resin finish by sample.' :
  image.includes('thin-grey') ? 'Full bricks illustrate colour only. Verify veneer thickness and returns separately.' :
  image.includes('fish-scale') ? 'Roof pattern reference only. Confirm the individual tile shape by drawing.' : ''

const technical = (value: string, matcher: RegExp, fallback: string) => value.match(matcher)?.[0] || fallback

export const matrixPages: MatrixPage[] = (Object.entries(allRows) as [Dimension, SourceRow[]][]).flatMap(([dimension, rows]) => rows.map(([slug, title, summary, detail]) => {
  const technicalText = detail || ''
  return {
    dimension, slug, title, summary, detail: technicalText,
    image: photos[slug] ? productImage(photos[slug][0]) : dimension === 'solutions' && sceneForSolution[slug]
      ? `/sites/sinotile/solutions/${sceneForSolution[slug]}.webp`
      : productImage(dimension === 'products' ? slug : productForPage[slug] || 'glazed-roof-tiles'),
    imageAlt: photos[slug]?.[1] || ({ 'fish-scale-and-leaf-roof-tiles': 'Golden tiled roof on a traditional Chinese temple, architectural reference', 'thin-grey-brick-veneer': 'Stacked grey clay bricks, architectural material reference', 'asa-synthetic-resin-roof-tiles': 'Traditional yellow tiled temple eaves, roof profile reference' } as Record<string, string>)[productForPage[slug] || slug] || `${title} architectural material reference photograph`,
    productCategory: dimension === 'products' ? categoryForProduct(slug) : undefined,
    dimensions: technicalText.split(';')[0] || 'Confirm selected format and dimensions against project drawing.',
    absorption: technical(technicalText, /(?:≤\s*)?\d+(?:\.\d+)?(?:[–-]\d+(?:\.\d+)?)?%\s*absorption/i, 'Confirm by material test report for the selected batch.'),
    freezeThaw: technical(technicalText, /−20°C to \+20°C(?:,?\s*for)?\s*50 cycles/i, 'Set project climate requirement and confirm by applicable test report.'),
    standard: technical(technicalText, /(?:JC\/T|WW\/T|GB\/T|JG\/T)\s*\d+(?:-\d{4})?(?:\s*\/\s*(?:JC\/T|WW\/T|GB\/T|JG\/T)\s*\d+(?:-\d{4})?)*/g, 'Confirm the applicable standard and edition before ordering.'),
    related: relatedPaths[slug],
  }
}))

export const getMatrixPage = (dimension: Dimension, slug: string) => matrixPages.find((page) => page.dimension === dimension && page.slug === slug)
export const matrixByDimension = (dimension: Dimension) => matrixPages.filter((page) => page.dimension === dimension)
export const isSinoTile = (site: { slug: string; selectedTemplate?: number | { key?: string } | null }, locale: string) =>
  site.slug === SINO_TILE_SLUG && locale === 'en' && typeof site.selectedTemplate === 'object' && (site.selectedTemplate?.key === SINO_TILE_TEMPLATE || site.selectedTemplate?.key === 'spec-supply-v1')
