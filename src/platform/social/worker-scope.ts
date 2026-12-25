/** Optional one-off manual worker scope. An invalid scope must never broaden access. */
export function socialWorkerScope(value:string | undefined, mode:string):string[] | undefined {
  if (value === undefined) return undefined
  if (mode !== 'manual') throw new Error('Target scope requires manual mode.')
  const ids = value.split(',').map(x => x.trim().toLowerCase())
  if (!ids.length || ids.some(x => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)))
    throw new Error('Invalid manual worker target scope.')
  return [...new Set(ids)]
}
export function scopedSocialTargets(ids:string[], scope:string[] | undefined) {
  return scope ? ids.filter(id => scope.includes(id.toLowerCase())) : ids
}
