import json,sys,time
from pathlib import Path
engine=Path('/Users/yunduo/Video production/novasite-video-engine')
sys.path.insert(0,str(engine/'scripts'))
from planner import select_candidate_pool,build_manifest_from_plan
from providers.gemini_director import GeminiDirectorAdapter
from providers.base import CostLedgerManager
from speech_direction import directed_audio_spec
from speech_provider import synthesize_voiceover
art=Path(__file__).parent
manifest=json.loads((engine/'workspaces/tenant_36/vid-20261211-fed0f1/manifest.json').read_text())
catalog=json.loads((engine/'catalogs/tenant_36/catalog.json').read_text())
entries=[]
def save(): (art/'verification-ledger.json').write_text(json.dumps(entries,ensure_ascii=False,indent=2))
ledger=CostLedgerManager(entries,3,save)
brief=manifest['creativeBrief'];copy=brief['approvedCopy']['fullText'];style=manifest['styleSpec']
candidates=select_candidate_pool(catalog,manifest['topic']['rawPrompt']+'\n'+copy)
adapter=GeminiDirectorAdapter({a['asset_id']:a for a in catalog['assets']})
print('Planning real tenant material selection...',flush=True)
try:
 plan=adapter.plan_storyboard(manifest['topic']['rawPrompt'],manifest['topic']['targetAudience'],manifest['company']['name'],manifest['company']['verifiedFacts'],candidates,ledger,brief,style,36)
 (art/'real-plan.json').write_text(json.dumps(plan,ensure_ascii=False,indent=2))
 out,_=build_manifest_from_plan('quality-verification',manifest['topic']['rawPrompt'],manifest['topic']['targetAudience'],manifest['company']['name'],manifest['company']['verifiedFacts'],adapter.catalog_map,plan,creative_brief=brief,style_spec=style,audio_spec=manifest['audioSpec'])
 (art/'verification-manifest.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
 print('Plan validated: '+str(len(plan['shots']))+' shots',flush=True)
except Exception as error:
 print('Plan failed: '+str(error),flush=True)
 (art/'plan-error.txt').write_text(str(error))
text='多看看山水人物款，松鹤飞鸟配亭台楼阁，像把真画挂墙上。边上扣起配套边框，顶上压住古建瓦片，门楼院墙全能配齐。'
(art/'audition-text.txt').write_text(text)
base=dict(manifest['audioSpec'])
variants=[('before-charon',base),('after-feed-puck',directed_audio_spec(base,{'presetId':'feed_stream'})),('after-product-aoede',directed_audio_spec(base,{'presetId':'premium_product'}))]
results=[]
for name,spec in variants:
 print('Generating '+name,flush=True)
 duration,captions,outcome=synthesize_voiceover(text,art/(name+'.wav'),spec,36,ledger=ledger,shot_id=name)
 results.append({'name':name,'durationSec':duration,**outcome})
 (art/'audition-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
 print(name+' '+str(round(duration,2))+'s '+outcome['providerUsed'],flush=True)
print('Done. Estimated verification cost: '+str(ledger.spent_cny),flush=True)
