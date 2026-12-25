/** 0 represents an unlimited task budget. Resolve the slug from the authenticated company. */
export function videoCompanyBudgetCny(companySlug: string): number {
  return companySlug === 'dexin-gujian' ? 0 : 3
}

export function videoBudgetLabel(maxBudgetCny: number): string {
  return maxBudgetCny === 0 ? '不设费用上限' : `预算上限 ¥${maxBudgetCny.toFixed(2)}`
}
