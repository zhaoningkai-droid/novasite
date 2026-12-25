import {access,lstat,realpath} from 'node:fs/promises'
import {constants} from 'node:fs'
import path from 'node:path'

/** Local configuration hints only. Never return paths or inspect account credentials. */
export async function sauSetupIssues() {
  const issues:string[] = []
  const root = process.env.SOCIAL_SAU_ROOT, state = process.env.SOCIAL_SAU_STATE_ROOT
  const publicRoot = path.resolve(process.cwd(),'public')
  const existingAncestor = async (value:string):Promise<{resolved:string;ancestor:string}> => {
    let ancestor = path.resolve(value)
    const suffix:string[] = []
    while (true) {
      try { return {resolved:path.join(await realpath(ancestor),...suffix),ancestor} }
      catch {
        const parent = path.dirname(ancestor)
        if (parent === ancestor) throw new Error()
        suffix.unshift(path.basename(ancestor)); ancestor = parent
      }
    }
  }
  const outsidePublic = async (value:string) => {
    const {resolved} = await existingAncestor(value)
    const publicPath = (await existingAncestor(publicRoot)).resolved
    return resolved !== publicPath && !resolved.startsWith(publicPath+path.sep) &&
      !publicPath.startsWith(resolved+path.sep) && resolved !== path.parse(resolved).root
  }
  if (!root || !path.isAbsolute(root) || !await outsidePublic(root)) {
    issues.push('配置私有的社媒连接器安装目录')
  } else {
    try {
      await access(path.join(root,'.venv','bin','python'),constants.X_OK)
      await access(path.join(root,'conf.py'),constants.R_OK)
    } catch { issues.push('检查社媒连接器的 Python 环境和配置是否已安装') }
  }
  if (!state || !path.isAbsolute(state) || !await outsidePublic(state)) {
    issues.push('配置公开目录之外的账号登录资料目录')
  } else {
    try {
      const {ancestor} = await existingAncestor(state)
      const info = await lstat(ancestor)
      if (!info.isDirectory() || info.isSymbolicLink() ||
        (ancestor === path.resolve(state) && (info.mode & 0o077) !== 0)) throw new Error()
      await access(ancestor,constants.W_OK)
    } catch { issues.push('检查账号登录资料目录是否存在、可写且仅当前用户可访问') }
  }
  return issues
}
