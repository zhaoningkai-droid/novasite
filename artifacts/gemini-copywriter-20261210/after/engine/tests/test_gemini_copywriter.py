"""User requires both draft generation and directing to use Gemini, with company isolation."""
import json
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import copywriter as c
import image_gen
from providers import gemini_director as g


class Response:
    def __init__(self, content, finish='STOP'):
        self.body={'candidates':[{'finishReason':finish,'content':{'parts':[{'text':'private thought','thought':True},{'text':content}]}}],
                   'usageMetadata':{'promptTokenCount':100,'candidatesTokenCount':200,'thoughtsTokenCount':300}}
    def __enter__(self): return self
    def __exit__(self,*args): pass
    def read(self): return json.dumps(self.body).encode()


def draft(count=3):
    return '\n'.join(f'''===方案{i}===
【视角标签】：搭配视角{i}
【短标题】：按墙面尺寸搭配影壁砖雕
【封面眉标】：影壁选配
【封面主字】：先看墙再配砖
【封面副标】：先量尺寸再确认搭配
【分镜口播】：
1. 先量墙面，再看搭配。
2. 主景放中间，边框留空间。
3. 先看效果，再确认清单。
4. 实物看细节，别光看图片。
【发布摘要】：按墙面条件选择适合的影壁。''' for i in range(1,count+1))


class CopywriterTests(unittest.TestCase):
    def run_draft(self):
        with patch.object(c,'load_recent_tenant_history',return_value=[]),patch.object(c,'extract_catalog_domain_ammo',return_value='本公司实拍'):
            return c.generate_copy_variants('影壁搭配',tenant_id=36,creative_brief={'durationMode':'25'},variant_count=3)
    def test_three_editable_variants_use_exact_model_and_no_sampling_parameters(self):
        with patch.object(g,'tenant_key',return_value='fixture'),patch.object(c.urllib.request,'urlopen',return_value=Response(draft())) as call:
            result=self.run_draft()
        self.assertEqual(result['model'],'gemini-4-hydrogen')
        self.assertEqual(len(result['variants']),3)
        self.assertTrue(all(v['fullText'] and v['paragraphs'] for v in result['variants']))
        self.assertNotIn('private thought',json.dumps(result))
        self.assertEqual(result['usage']['reasoningTokens'],300)
        req=call.call_args.args[0]; payload=json.loads(req.data)
        self.assertIn('gemini-4-hydrogen:generateContent',req.full_url)
        self.assertEqual(req.get_header('X-goog-api-key'),'fixture')
        self.assertEqual(payload['generationConfig']['thinkingConfig']['thinkingLevel'],'HIGH')
        for key in ['temperature','presence_penalty','frequency_penalty','reasoning_effort']:
            self.assertNotIn(key,payload)
    def test_missing_current_tenant_key_cannot_use_other_company_or_global_key(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(g,'ENGINE_ROOT',Path(folder)),patch.object(c.urllib.request,'urlopen') as call:
            Path(folder,'.runtime_ai_keys.json').write_text(json.dumps({'GEMINI_API_KEY':'global','GEMINI_API_KEY__tenant_37':'other'}))
            with self.assertRaisesRegex(RuntimeError,'本公司'): self.run_draft()
            call.assert_not_called()
    def test_truncated_or_missing_variants_are_not_presented_as_success(self):
        for response in [Response(draft(),'MAX_TOKENS'),Response(''),Response(draft(1))]:
            with patch.object(g,'tenant_key',return_value='fixture'),patch.object(c.urllib.request,'urlopen',return_value=response):
                with self.assertRaises(RuntimeError): self.run_draft()
    def test_http_error_is_sanitized_and_never_retried(self):
        with patch.object(g,'tenant_key',return_value='fixture'),patch.object(c.urllib.request,'urlopen',side_effect=urllib.error.HTTPError('https://example/?key=secret',403,'secret',None,None)) as call:
            with self.assertRaisesRegex(RuntimeError,'HTTP 403') as error: self.run_draft()
            self.assertNotIn('secret',str(error.exception));self.assertEqual(call.call_count,1)
    def test_flux_english_preserved_and_chinese_uses_company_gemini(self):
        english='A realistic courtyard screen wall, gray brick, no text or watermarks.'
        with patch.object(image_gen.urllib.request,'urlopen') as call:
            self.assertEqual(image_gen.translate_to_flux_prompt(english,tenant_id=36),english);call.assert_not_called()
        with patch.object(g,'tenant_key',return_value='fixture') as key,patch.object(image_gen.urllib.request,'urlopen',return_value=Response(english)) as call:
            self.assertEqual(image_gen.translate_to_flux_prompt('庭院影壁墙',tenant_id=36),english)
            key.assert_called_once_with(36)
            self.assertIn('gemini-4-hydrogen:generateContent',call.call_args.args[0].full_url)

if __name__=='__main__': unittest.main()
