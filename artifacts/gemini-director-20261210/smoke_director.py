import json,sys
from pathlib import Path
engine=Path('/Users/yunduo/Video production/novasite-video-engine')
sys.path.insert(0,str(engine/'scripts'))
from providers.gemini_director import GeminiDirectorAdapter
from providers.base import CostLedgerManager
from planner import select_candidate_pool,build_manifest_from_plan
root=Path(__file__).resolve().parent
workspace=engine/'workspaces/tenant_36/vid-20261210-27d1c6'
manifest=json.loads((workspace/'manifest.json').read_text())
state=json.loads((workspace/'workflow_state.json').read_text())
req=state['request']; catalog=json.loads((engine/'catalogs/tenant_36/catalog.json').read_text()); cmap={a['asset_id']:a for a in catalog['assets']}
entries=[]
def save(): (root/'live-director-ledger-v2.json').write_text(json.dumps(entries,ensure_ascii=False,indent=2))
ledger=CostLedgerManager(entries,2,save)
brief=req.get('creative_brief') or manifest.get('creativeBrief') or {}
if not brief.get('approvedCopy'):
 brief=dict(brief,approvedCopy={'fullText':'\n'.join(s['narrationText'] for s in manifest['shots'])})
adapter=GeminiDirectorAdapter(cmap)
try:
 plan=adapter.plan_storyboard(req['topic'],req['audience'],req['company_name'],req['verified_facts'],select_candidate_pool(catalog,req['topic'],45),ledger,brief,req.get('style_spec'),36)
 (root/'live-director-plan.json').write_text(json.dumps(plan,ensure_ascii=False,indent=2))
 m,pending=build_manifest_from_plan('director-smoke',req['topic'],req['audience'],req['company_name'],req['verified_facts'],cmap,plan,creative_brief=brief,style_spec=req.get('style_spec'),audio_spec=req.get('audio_spec'))
 summary={'model':plan['director'],'shots':len(m['shots']),'sourceKinds':[s['sourceKind'] for s in m['shots']],'pendingImages':len(pending),'costEstimateCny':ledger.spent_cny,'originalProjectModified':False}
 (root/'live-director-result.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)); print(json.dumps(summary,ensure_ascii=False))
finally:
 if hasattr(adapter,'last_response'): (root/'live-director-response.json').write_text(json.dumps(adapter.last_response,ensure_ascii=False,indent=2))
