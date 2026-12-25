import json, subprocess, tempfile
from pathlib import Path
from providers.base import RemotionComposerAdapter as C
from copywriter import extract_catalog_domain_ammo
m=json.loads(Path('workspaces/tenant_36/quality-demo-20261214/manifest.json').read_text())
d=m['deliverables'].copy()
print(C.verify_deliverables(d))
ammo=extract_catalog_domain_ammo(candidates=[{'category':'软件','motif_summary':'账单查询'}],topic='账单')
print(ammo[:350])
assert not any(x in ammo for x in ['本厂展厅','庭院','现货','砖雕'])
with tempfile.TemporaryDirectory() as temp:
 s=Path(temp)/'s.srt'
 d.update(srtPath=str(s),videoPath=temp+'/v.mp4')
 for color,audio,end,reason in [('black','sine',1,'持续黑屏'),('red','anullsrc',1,'无有效声音'),('red','sine',5,'字幕时间')]:
  s.write_text(f'1\n00:00:00,000 --> 00:00:0{end},000\ntest\n')
  subprocess.run(['ffmpeg','-loglevel','error','-y','-f','lavfi','-i',f'color={color}:s=1080x1920','-f','lavfi','-i',audio,'-t','1.2','-preset','ultrafast',d['videoPath']],check=True)
  try: C.verify_deliverables(d,0.1)
  except RuntimeError as ex:
   print(ex)
   assert reason in str(ex)
  else: raise AssertionError(reason)
