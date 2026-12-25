"""User-requested scenarios, using synthetic audio and fake keys; no paid API calls."""
import base64
import io
import json
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch, MagicMock

import speech_provider as speech


class SpeechProviderTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.root_patch = patch.object(speech, "ENGINE_ROOT", self.root)
        self.root_patch.start()
        self.edge = patch.object(speech, "generate_shot_voiceover", return_value=(1.0, [{"text": "测试"}]))
        self.edge_mock = self.edge.start()

    def tearDown(self):
        self.edge.stop()
        self.root_patch.stop()
        self.tmp.cleanup()

    def key(self, tenant, value):
        target = self.root / ".private" / "tts" / f"tenant_{tenant}.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps({"apiKey": value}))

    def run_voice(self, spec, tenant=101):
        return speech.synthesize_voiceover("测试配音", self.root / "voice.wav", spec, tenant)

    def test_default_edge_never_calls_gemini(self):
        with patch.object(speech, "request_gemini_audio") as request:
            result = self.run_voice({})
        self.assertEqual(result[2]["providerUsed"], "edge_tts")
        request.assert_not_called()

    def test_missing_own_key_uses_edge_without_borrowing_another_company_key(self):
        self.key(202, "fixture-company-b")
        with patch.object(speech, "request_gemini_audio") as request:
            result = self.run_voice({"ttsProvider": "gemini_flash_lite_tts"})
        request.assert_not_called()
        self.assertEqual(result[2]["providerUsed"], "edge_tts")
        self.assertIn("未配置", result[2]["fallbackReason"])
        self.assertEqual(speech.read_tenant_tts_key(None), "")
        self.assertEqual(speech.read_tenant_tts_key("../202"), "")

    def test_gemini_failure_uses_company_edge_voice(self):
        self.key(101, "fixture-company-a")
        with patch.object(speech, "request_gemini_audio", side_effect=TimeoutError):
            result = self.run_voice({"ttsProvider": "gemini_flash_lite_tts",
                "ttsVoice": "zh-CN-XiaoxiaoNeural"})
        self.assertEqual(result[2]["providerUsed"], "edge_tts")
        self.assertEqual(self.edge_mock.call_args.kwargs["voice"], "zh-CN-XiaoxiaoNeural")

    def test_success_processes_audio_and_captions_without_edge(self):
        self.key(101, "fixture-company-a")
        # A short synthetic 24kHz WAV exercises the real FFmpeg EQ/resampling pipeline.
        audio = io.BytesIO()
        with wave.open(audio, "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(24000)
            out.writeframes(b"\0\0" * 24000)
        with patch.object(speech, "request_gemini_audio", return_value=(audio.getvalue(), "audio/wav")) as request:
            duration, captions, outcome = self.run_voice({"ttsProvider": "gemini_flash_lite_tts",
                "geminiTtsVoice": "Kore", "ttsRate": "+10%"})
        self.assertGreater(duration, 0)
        self.assertTrue(captions)
        self.assertEqual(outcome["providerUsed"], "gemini_flash_lite_tts")
        self.assertEqual(request.call_args.args[2], "fixture-company-a")
        self.edge_mock.assert_not_called()
        with wave.open(str(self.root / "voice.wav")) as wav:
            self.assertEqual(wav.getframerate(), 48000)

    def test_director_voice_and_style_reach_real_request(self):
        from speech_direction import directed_audio_spec
        base={'ttsProvider':'gemini_flash_lite_tts','geminiTtsVoice':'Charon','ttsRate':'+4%','bgmEnabled':False}
        feed=directed_audio_spec(base,{'presetId':'feed_stream'})
        product=directed_audio_spec(base,{'presetId':'premium_product'})
        self.assertEqual(feed['geminiTtsVoice'],'Puck')
        self.assertEqual(product['geminiTtsVoice'],'Aoede')
        self.assertEqual(feed['ttsRate'],'+0%')
        self.assertEqual(base['geminiTtsVoice'],'Charon')
        self.assertFalse(feed['bgmEnabled'])
        custom=directed_audio_spec(base,{}, {'voice':'Kore','style':'真诚亲近，关键信息重读'})
        self.assertEqual(custom['geminiTtsVoice'],'Kore')
        self.assertIn('真诚亲近',custom['speechStyle'])
        response=MagicMock()
        response.__enter__.return_value.read.return_value=json.dumps({'steps':[{'type':'model_output','content':[{'type':'audio','data':base64.b64encode(b'a'*256).decode()}]}]}).encode()
        with patch.object(speech.urllib.request,'urlopen',return_value=response) as call:
            speech.request_gemini_audio('确认的原文','Puck','fake',feed['speechStyle'])
        content=json.loads(call.call_args.args[0].data)['input'][0]['content'][0]
        self.assertEqual(content['text'],'确认的原文')
        self.assertIn('交流感',content['annotations'][0]['style'])
    def test_rest_request_uses_exact_model_and_parses_audio(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps({"steps": [{
            "type": "model_output", "content": [{"type": "audio", "mime_type": "audio/wav",
                "data": base64.b64encode(b"a" * 256).decode()}],
        }]}).encode()
        with patch.object(speech.urllib.request, "urlopen", return_value=response) as call:
            data, mime = speech.request_gemini_audio("测试", "Kore", "fake-key")
        request = call.call_args.args[0]
        self.assertEqual(json.loads(request.data)["model"], speech.GEMINI_TTS_MODEL)
        self.assertEqual(request.full_url, "https://generativelanguage.googleapis.com/v1beta/interactions")
        self.assertEqual(len(data), 256)
        self.assertEqual(mime, "audio/wav")


if __name__ == "__main__":
    unittest.main()
