"""User screenshots: no manual duration/tone/hook; feed ~25s, other styles their own pacing."""
import sys,unittest,json,tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from creative_policy import duration_targets
from planner import build_planner_prompts
import copywriter as c
from providers import gemini_director as g
from test_gemini_copywriter import Response,draft

class CreativePolicyTests(unittest.TestCase):
    def test_styles_determine_duration_independent_of_legacy_manual_settings(self):
        self.assertEqual(duration_targets({'presetId':'feed_stream'})[0],25)
        self.assertEqual(duration_targets({'presetId':'knowledge_science'})[0],40)
        self.assertEqual(duration_targets({'presetId':'natural_real_shot'})[0],60)
        self.assertEqual(duration_targets({'presetId':'custom','pacing':'fast'})[0],25)
    def test_storyboard_ignores_hidden_legacy_tone_hook_and_duration(self):
        old={'durationMode':'manual','targetDurationSec':60,'copyStyle':'story_narrative','hookType':'cost_pitfall'}
        system,user=build_planner_prompts('影壁','AI判断','公司',[],[],old,{'presetId':'feed_stream'})
        self.assertIn('25 秒',user)
        self.assertIn('自主决定口语调性',system)
        self.assertNotIn('【故事叙述文风】',system)
        self.assertNotIn('【算账省钱避坑钩子】',system)
    def test_copywriter_receives_style_and_ignores_manual_sixty_seconds(self):
        with patch.object(g,'tenant_key',return_value='fixture'),patch.object(c,'load_recent_tenant_history',return_value=[]),patch.object(c,'extract_catalog_domain_ammo',return_value='本公司'),patch.object(c.urllib.request,'urlopen',return_value=Response(draft())) as call:
            result=c.generate_copy_variants('影壁',tenant_id=36,creative_brief={'durationMode':'manual','targetDurationSec':60},style_spec={'presetId':'feed_stream'})
        self.assertEqual(result['targetDurationSec'],25)
        system=json.loads(call.call_args.args[0].data)['systemInstruction']['parts'][0]['text']
        self.assertIn('自主决定口语调性',system)

    def test_three_intents_leave_angles_to_ai_without_building_industry_stories(self):
        for direction in ['feed_stream','product_intro','industry_science']:
            choices=c.pick_archetypes_for_generation(direction,'软件产品',3)
            self.assertEqual(len(choices),3)
            self.assertTrue(all('自主设计' in x['structure'] for x in choices))
            self.assertFalse(any('砖雕' in x['structure'] or '庭院' in x['structure'] for x in choices))
    def test_missing_company_catalog_does_not_read_legacy_shared_catalog(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(c,'ENGINE_ROOT',Path(folder)):
            legacy=Path(folder,'catalog');legacy.mkdir()
            (legacy/'brick_carving_catalog.json').write_text(json.dumps({'assets':[{'usable':True,'category':'other-company-private'}]}))
            result=c.extract_catalog_domain_ammo(tenant_id=999)
            self.assertNotIn('other-company-private',result)
            self.assertIn('暂未检出',result)

if __name__=='__main__':unittest.main()
