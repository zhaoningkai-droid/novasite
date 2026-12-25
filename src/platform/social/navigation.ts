export const isSocialWorkspace = (pathname: string) =>
  /^\/workspace\/[^/]+\/social(?:\/|$)/.test(pathname)

export const socialPath = (company: string, section = 'accounts') =>
  `/workspace/${encodeURIComponent(company)}/social/${section}`
