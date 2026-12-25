"""Regression scenarios from the user's task 892192: no images, mismatched shots, invented prices."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from providers import gemini_director as g
from providers.base import CostLedgerManager, DuplicateUnknownCallError
from planner import build_manifest_from_plan


class DirectorTests(unittest.TestCase):
    def setUp(self):
        self.candidates = [{'asset_id': 'one', 'visualFrameCount': 2}]
        self.brief = {'approvedCopy': {'fullText': '宽2.4米。总价780元。'}}
        self.real = {'sourceKind': 'real_video', 'selectedAssetId': 'one', 'narrationText': '宽2.4米。'}
        self.ai = {'sourceKind': 'ai_image', 'narrationText': '总价780元。', 'aiImageSpec': {'prompt': '竖屏影壁庭院效果示意，无字'}}
    def validate(self, shots, brief=None, style=None):
        g.validate_plan({'shots': shots}, self.candidates, brief or self.brief, style or {}, [])
    def test_ai_required_unless_explicit_real_mode(self):
        real = dict(self.real, narrationText=self.brief['approvedCopy']['fullText'])
        with self.assertRaisesRegex(ValueError, '至少'): self.validate([real])
        self.validate([real], dict(self.brief, realFootageOnly=True))
        self.validate([real], style={'presetId': 'natural_real_shot'})
        with self.assertRaisesRegex(ValueError, '纯实拍'): self.validate([self.real, self.ai], dict(self.brief, realFootageOnly=True))
    def test_no_changed_copy_reused_asset_or_unseen_asset(self):
        self.validate([self.real, self.ai])
        with self.assertRaisesRegex(ValueError, '原文'): self.validate([self.real, dict(self.ai, narrationText='总价780元起。')])
        with self.assertRaisesRegex(ValueError, '重复'): self.validate([self.real, self.real, self.ai])
        with self.assertRaisesRegex(ValueError, '关键帧'): self.validate([dict(self.real, selectedAssetId='other_tenant'), self.ai])
    def test_no_invented_line_item_prices(self):
        with self.assertRaisesRegex(ValueError, '编造'): self.validate([self.real, dict(self.ai, overlay={'checklistItems': ['福字150元', '总价780元']})])
        self.validate([self.real, dict(self.ai, overlay={'priceTarget': '780', 'callouts': [{'label': '宽2.4米', 'xPercent': 50}]})])
    def test_tenant_key_never_global_or_other_company(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(g, 'ENGINE_ROOT', Path(folder)):
            Path(folder, '.runtime_ai_keys.json').write_text(json.dumps({'GEMINI_API_KEY': 'global', 'GEMINI_API_KEY__tenant_36': 'company36'}))
            self.assertEqual(g.tenant_key(36), 'company36')
            self.assertEqual(g.tenant_key(37), '')
            with self.assertRaises(ValueError): g.tenant_key('../36')
    def test_only_catalog_frames_in_clean_window_sent(self):
        with tempfile.TemporaryDirectory() as folder:
            paths=[]
            for i in range(3):
                path=Path(folder, f'{i}.jpg'); Image.new('RGB',(50,100)).save(path); paths.append(str(path))
            adapter=g.GeminiDirectorAdapter({'one': {'keyframes': paths, 'sample_timestamps': [0,2,4], 'clean_window_sec':[1,5]}})
            visible, parts=adapter.visual_candidates(self.candidates + [{'asset_id':'foreign'}])
            self.assertEqual(visible[0]['visualFrameCount'],2)
            self.assertEqual(visible[1]['visualFrameCount'],0)
            self.assertEqual(len(parts),2)
    def test_generatecontent_model_payload_and_manifest_pending_ai(self):
        adapter=g.GeminiDirectorAdapter({})
        plan={'shortTitle':'影壁方案', 'shots':[self.real,self.ai]}
        response={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(plan)}]}}], 'usageMetadata':{'promptTokenCount':100,'candidatesTokenCount':200,'thoughtsTokenCount':50}}
        class Response:
            def __enter__(self): return self
            def __exit__(self,*args): pass
            def read(self): return json.dumps(response).encode()
        entries=[]; ledger=CostLedgerManager(entries,2,lambda:None)
        with patch.object(g,'tenant_key',return_value='test'), patch.object(adapter,'visual_candidates',return_value=(self.candidates,[])), patch.object(g.urllib.request,'urlopen',return_value=Response()) as call:
            out=adapter.plan_storyboard('影壁','客户','公司',[],self.candidates,ledger,self.brief,{},36)
        self.assertEqual(out['director']['model'],'gemini-4-hydrogen')
        request=call.call_args.args[0]; payload=json.loads(request.data)
        self.assertIn('/gemini-4-hydrogen:generateContent',request.full_url)
        self.assertNotIn('temperature',payload['generationConfig'])
        self.assertEqual(entries[0]['tokens_out'],250)
        catalog={'one':{'asset_id':'one','usable':True,'quality_score':8,'clean_window_sec':[0,8],'read_only_path':'/test.mp4'}}
        manifest,pending=build_manifest_from_plan('test','影壁','客户','公司',[],catalog,out,creative_brief=self.brief)
        self.assertEqual(len(pending),1)
        self.assertEqual(manifest['shots'][1]['sourceKind'],'ai_image')
    def test_timeout_is_held_and_not_resubmitted(self):
        adapter=g.GeminiDirectorAdapter({}); entries=[]; ledger=CostLedgerManager(entries,5,lambda:None)
        with patch.object(g,'tenant_key',return_value='test'), patch.object(adapter,'visual_candidates',return_value=(self.candidates,[])), patch.object(g.urllib.request,'urlopen',side_effect=TimeoutError) as call:
            with self.assertRaisesRegex(RuntimeError,'暂停'): adapter.plan_storyboard('主题','客户','公司',[],self.candidates,ledger,self.brief,{},36)
            self.assertEqual(entries[0]['status'],'unknown_hold')
            with self.assertRaises(DuplicateUnknownCallError): adapter.plan_storyboard('主题','客户','公司',[],self.candidates,ledger,self.brief,{},36)
            self.assertEqual(call.call_count,1)

if __name__ == '__main__': unittest.main()
