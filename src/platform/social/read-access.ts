export function canReadSocialSection(roles:readonly string[] | null | undefined, section:string | null) {
  if (roles?.some(role => ['super-admin','site-admin','editor'].includes(role))) return true
  return Boolean(roles?.includes('viewer') && section && ['records','history','record-plans'].includes(section))
}
