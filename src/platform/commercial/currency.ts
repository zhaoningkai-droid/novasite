/** Convert a yuan form value to integer fen without floating-point multiplication. */
export function yuanToFen(value: FormDataEntryValue | null): number {
  if (typeof value !== 'string') return NaN
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) return NaN
  const fen = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2,'0'))
  return Number.isSafeInteger(fen) && fen <= 2147483647 ? fen : NaN
}
type Receipt = { id: string; kind: string; amount_fen: number; reversal_of?: string | null }

/** Renewal payments must never settle an outstanding website build invoice. */
export function buildReceiptsTotal(receipts: Receipt[]) {
  const builds = new Set(receipts.filter(r => r.kind === 'build').map(r => r.id))
  return receipts.reduce((total, r) => total + (r.kind === 'build' ? r.amount_fen :
    r.kind === 'reversal' && r.reversal_of && builds.has(r.reversal_of) ? -r.amount_fen : 0), 0)
}

