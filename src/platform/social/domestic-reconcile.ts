import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { SocialError, socialAccountSnapshot } from './plans'
import { runSauBridge } from './sau-bridge'
import { domesticWorkURL } from './reconcile'

/** Read platform evidence without changing the target or submitting anything. */
export async function inspectChannelsResult(pool:PostgresAdapter['pool'], tenant:number, id:string,
  bridge:typeof runSauBridge = runSauBridge):Promise<string> {
  return inspectDomesticResult(pool,tenant,id,'wechat',bridge)
}

export async function inspectDomesticResult(pool:PostgresAdapter['pool'], tenant:number, id:string,
  platform:'wechat'|'douyin'|'xiaohongshu'|'kuaishou', bridge:typeof runSauBridge = runSauBridge):Promise<string> {
  return (await inspectDomesticResultDetails(pool,tenant,id,platform,bridge)).message
}

export async function inspectDomesticResultDetails(pool:PostgresAdapter['pool'], tenant:number, id:string,
  platform:'wechat'|'douyin'|'xiaohongshu'|'kuaishou', bridge:typeof runSauBridge = runSauBridge) {
  const label = platform === 'wechat' ? '视频号' : platform === 'douyin' ? '抖音' : platform === 'kuaishou' ? '快手' : '小红书'
  const assisted = platform === 'kuaishou' || platform === 'xiaohongshu'
  const result = await pool.query(`SELECT p.caption,a.external_id,a.credential_ref${assisted ? ',t.updated_at AS finished_at' : ''},
    (SELECT e.event FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
      AND e.event LIKE 'account_snapshot:%' ORDER BY e.id LIMIT 1) AS account_snapshot,
    (SELECT max(e.created_at) FROM platform_social.events e WHERE e.tenant_id=t.tenant_id AND e.target_id=t.id
      AND e.event='submit_intent') AS submitted_at
    FROM platform_social.targets t
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    JOIN platform_social.accounts a ON a.tenant_id=t.tenant_id AND a.id=t.account_id
    WHERE t.tenant_id=$1 AND t.id=$2 AND t.state='unknown' AND a.platform=$3 AND a.state='connected'`,[tenant,id,platform])
  const row = result.rows[0]
  if (!row || !row.submitted_at || !row.caption || !row.credential_ref)
    throw new SocialError('缺少提交记录或账号授权，请人工核实。',409)
  if (row.account_snapshot !== socialAccountSnapshot(platform,row.external_id))
    throw new SocialError('原账号身份无法核实，请到原账号作品管理页人工核实。',409)
  const submitted = new Date(row.submitted_at)
  if (!Number.isFinite(submitted.getTime())) throw new SocialError('提交时间无效，请人工核实。',409)
  const finished = assisted ? new Date(row.finished_at) : null
  if (finished && (!Number.isFinite(finished.getTime()) || finished.getTime() < submitted.getTime() ||
      finished.getTime() - submitted.getTime() > 45 * 60 * 1000))
    throw new SocialError('辅助发布的时间范围无法核实，请人工核实。',409)
  let response:Record<string,unknown>
  try {
    response = await bridge({tenantId:tenant,accountId:row.credential_ref,platform,action:'inspect-result',
      expectedExternalId:row.external_id,caption:row.caption,submittedAt:submitted.toISOString(),
      ...(finished ? {submittedUntil:finished.toISOString()} : {})})
  } catch { throw new SocialError('无法读取' + label + '作品列表，请人工核实，勿重复发布。',409) }
  const messages:Record<string,string> = {
    public:'找到时间和文案匹配的公开作品。请核对作品后人工确认，勿重复发布。',
    private:'找到匹配的私密作品，请到' + label + '核实可见性，勿重复发布。',
    pending:'匹配作品正在审核，请稍后核实，勿重复发布。',
    'review-failed':'匹配作品显示审核或发布失败，请到' + label + '核实原因。',
    matched:'找到标题和时间匹配的候选作品，请到平台核对完整内容和可见范围后人工确认，勿重复发布。',
    'identity-mismatch':'平台登录账号与原账号不一致，请恢复原账号后核实。',
    'identity-unverified':label + '页面暂时无法读取账号身份，请检查登录状态后核实，勿重复发布。',
    expired:label + '登录状态已失效，请重新授权后核实。',
  }
  const message = messages[String(response.state)] || '未获得唯一可靠的匹配结果，请到' + label + '作品管理页人工核实，勿重复发布。'
  const diagnostics:Record<string,string> = {
    'list-unavailable':label + '作品列表未加载或未找到作品卡片，请到作品管理页核实，勿重复发布。',
    'card-fields-unrecognized':label + '作品卡片的标题字段无法识别，请人工核实，勿重复发布。',
    'title-not-found':label + '已读取的作品卡片中未找到同名作品，请人工核实，勿重复发布。',
    'time-unrecognized':label + '同名作品的时间无法识别，请人工核实，勿重复发布。',
    'time-outside-window':label + '同名作品的时间不在本次操作范围内，请人工核实，勿重复发布。',
    'multiple-matches':label + '有多条同名且时间匹配的作品，请人工核实，勿重复发布。',
    'page-unavailable':label + '作品页面读取失败，请人工核实，勿重复发布。',
  }
  const identityDiagnostics:Record<string,string> = {
    'account-menu-unavailable':'快手账号菜单无法读取，请检查创作者页面登录状态后核实，勿重复发布。',
    'account-response-unavailable':'快手页面未提供可核实的账号响应，请检查登录状态后核实，勿重复发布。',
    'account-name-unverified':'快手菜单昵称与账号响应未能相互核实，请人工核实，勿重复发布。',
  }
  const xiaohongshuIdentityDiagnostics:Record<string,string> = {
    'creator-page-unavailable':'小红书创作页面无法访问，请检查登录状态后核实，勿重复发布。',
    'upload-unavailable':'小红书发布页面未加载，请检查登录状态后核实，勿重复发布。',
    'account-response-unavailable':'小红书创作页面未返回可核实的账号信息，请人工核实，勿重复发布。',
    'account-response-unrecognized':'小红书账号信息格式无法识别，请人工核实，勿重复发布。',
  }
  const details = response.state === 'identity-unverified'
    ? platform === 'xiaohongshu' ? xiaohongshuIdentityDiagnostics : identityDiagnostics
    : response.state === 'unknown' ? diagnostics : {}
  const detailedMessage = assisted && typeof response.reason === 'string'
    && Object.hasOwn(details,response.reason) ? details[response.reason] : message
  const candidateUrl = assisted && ['matched','public','private','pending','review-failed'].includes(String(response.state)) &&
    typeof response.candidateUrl === 'string' ? domesticWorkURL(platform as 'kuaishou'|'xiaohongshu',response.candidateUrl) : null
  return {message:detailedMessage,candidateUrl}
}
