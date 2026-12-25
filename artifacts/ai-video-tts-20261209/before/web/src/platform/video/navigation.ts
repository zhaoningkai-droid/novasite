/**
 * 「AI 云剪」工作台路由辅助函数
 */

export const isVideoWorkspace = (pathname: string) =>
  /^\/workspace\/[^/]+\/video(?:\/|$)/.test(pathname)

export const videoWorkspacePath = (companySlug: string) =>
  `/workspace/${encodeURIComponent(companySlug)}/video`
