import type { PostgresAdapter } from '@payloadcms/db-postgres'

const labels = new Map(Object.entries({
  manual_publish_requested:'运营确认本次抖音发布', ai_declaration_confirmed:'运营确认素材含 AI 生成内容',
  meta_publish_requested:'运营确认本次 Meta 发布', channels_publish_requested:'运营确认本次视频号发布',
  domestic_publish_requested:'运营确认本次快手或小红书辅助发布',
  channels_optional_ai_label_skipped:'运营选择不填写可选视频标注',
  awaiting_verification:'等待本人在平台窗口完成安全验证',
  created:'创建发布目标', created_immediate:'创建立即发布目标', submit_intent:'记录提交意图，尚不代表已发布',
  waiting:'等待再次执行', failed:'发布失败', unknown:'结果待核实', published:'发布成功',
  missed:'错过计划时间', interrupted:'执行中断，需核实作品', retry_requested:'已申请单条补发',
  schedule_catchup_requested:'运营确认错过时间后立即发布',
  plan_closed:'计划已关闭，原发布确认失效',
  verified:'平台核实已发布', manual_verified_published:'人工核实已发布',
  manual_verified_not_published:'人工核实未发布',
}))

// Store only predefined observations. Do not persist raw browser or provider messages in events.
const observations = new Map<string,string>()
function observe(code:string, text:string) {
  observations.set(text,code)
  labels.set(code,text)
}
for (const [code,stage] of Object.entries({
  identity:'复核账号', open:'打开页面', upload:'上传视频', title:'填写标题', caption:'填写文案',
  declaration:'选择自主声明', form:'复核发布表单', button:'检查发布按钮',
})) {
  observe('before_'+code,'未点击发布，失败步骤：'+stage)
  observe('timeout_'+code,'未点击发布，等待超时：'+stage)
}
observe('creator_redirect','未点击发布，创作者页面地址异常')
observe('identity_expired','抖音登录已失效，请重新授权')
observe('identity_unknown','未能读取抖音账号身份，请检查登录状态')
observe('identity_changed','抖音登录账号与计划不一致')
observe('timeout_submission','尝试提交后等待超时，请核对作品管理')
for (const [code,signal] of Object.entries({
  verification:'页面要求安全验证', confirmation:'页面要求二次确认', cover:'页面提示设置封面',
  declaration:'页面仍要求选择自主声明', upload:'页面提示上传失败', review:'页面显示审核中',
  failure:'页面提示发布失败', success:'页面提示发布成功，尚未核实作品',
})) observe('signal_'+code,signal+'，请核对作品管理')
observe('no_redirect','已尝试一次发布，页面未跳转，请核对作品管理')
observe('manage_redirect','已跳转作品管理，请核对作品状态')
observe('click_unknown','点击后结果不明，请核对作品管理')
for (const [code,problem] of Object.entries({
  title:'作品标题与计划不一致', caption:'发布文案与计划不一致', declaration:'未确认 AI 声明已回填',
  visibility:'未确认已选中公开范围', timing:'未确认平台已选中立即发布',
})) observe('invalid_'+code,'未点击发布，'+problem)
observe('button_unavailable','发布按钮尚未就绪')
observe('declaration_required','请先确认作品的自主声明')

export function socialObservation(reason:string|null) {
  return reason ? observations.get(reason) : undefined
}

export async function socialHistory(pool:PostgresAdapter['pool'],tenant:number,target:string,recordsOnly=false) {
  const result = await pool.query(`SELECT e.id::text AS id,e.created_at,e.event
    FROM platform_social.events e JOIN platform_social.targets t
    ON t.tenant_id=e.tenant_id AND t.id=e.target_id
    JOIN platform_social.plans p ON p.tenant_id=t.tenant_id AND p.id=t.plan_id
    WHERE e.tenant_id=$1 AND e.target_id=$2
      AND e.event NOT LIKE 'request_fingerprint:%'
      AND (NOT $3::boolean OR (p.state<>'draft' AND (t.state<>'waiting' OR t.next_at<=now())))
    ORDER BY e.id DESC LIMIT 100`,[tenant,target,recordsOnly])
  return result.rows.map(({id,created_at,event}) => ({
    id,created_at,label:String(event).startsWith('account_snapshot:') ? '已锁定发布账号身份' :
      String(event).startsWith('domestic_handoff_finish:') ? '运营请求结束辅助窗口，结果待核实' : labels.get(event) || '状态更新',
  }))
}
