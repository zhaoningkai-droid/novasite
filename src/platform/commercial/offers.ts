/** Commercial offers. Monetary amounts are integer fen. Existing client records are never recalculated. */
export const OFFERS = {
  landing: { label:'产品展示单页', activity:19900, regular:19900, renewal:9900, languages:1, products:3, banners:1, white:0, scenes:0, logos:0, revisions:1, annualEdits:0, geo:0, columns:0 },
  basic: { label:'基础版', activity:49900, regular:59900, renewal:19900, languages:1, products:10, banners:1, white:0, scenes:0, logos:0, revisions:1, annualEdits:1, geo:0, columns:5 },
  standard: { label:'标准版', activity:89900, regular:99900, renewal:29900, languages:2, products:30, banners:2, white:5, scenes:0, logos:1, revisions:2, annualEdits:2, geo:0, columns:7 },
  pro: { label:'专业版', activity:149900, regular:169900, renewal:39900, languages:5, products:60, banners:3, white:10, scenes:3, logos:1, revisions:3, annualEdits:4, geo:20, columns:9 },
  export: { label:'旗舰版', activity:269900, regular:299900, renewal:59900, languages:11, products:100, banners:5, white:20, scenes:5, logos:2, revisions:5, annualEdits:6, geo:50, columns:12 },
  custom: { label:'品牌定制版', activity:459900, regular:499900, renewal:79900, languages:5, products:60, banners:3, white:10, scenes:3, logos:1, revisions:3, annualEdits:4, geo:0, columns:9 },
} as const
export type OfferId = keyof typeof OFFERS
export type PriceTier = 'activity' | 'regular'
export const offerIds = Object.keys(OFFERS) as OfferId[]
export function isOfferId(value: unknown): value is OfferId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(OFFERS,value)
}
export function makeOfferSnapshot(id: OfferId, tier: PriceTier) {
  const offer = OFFERS[id]
  return { version: 1, offerId:id, tier, priceFen:offer[tier], renewalFen:offer.renewal,
    startingPrice: id === 'export' || id === 'custom',
    delivery: { languages:offer.languages, products:offer.products, banners:offer.banners,
      white:offer.white, scenes:offer.scenes, logos:offer.logos, revisions:offer.revisions,
      annualEdits:offer.annualEdits, geo:offer.geo, columns:offer.columns },
    modules: id === 'landing' ? [] : ['website'] }
}
export type OfferSnapshot = ReturnType<typeof makeOfferSnapshot>
