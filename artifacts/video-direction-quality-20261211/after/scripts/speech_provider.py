#!/usr/bin/env python3
"""Company-scoped Gemini Flash-Lite TTS, with free Edge-TTS fallback.

No global API key or image-generation key is ever used for speech.
"""
from __future__ import annotations

import base64
import json
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import wave
from pathlib import Path
from typing import Any

from engine_config import ENGINE_ROOT
from audio_tts_eq import generate_shot_voiceover, process_uploaded_voiceover

GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts"
GEMINI_TTS_VOICES = {"Kore", "Puck", "Charon", "Fenrir", "Aoede"}


def read_tenant_tts_key(tenant_id: Any) -> str:
    # Reject absent/invalid tenant IDs rather than falling back to shared secrets.
    if isinstance(tenant_id, bool) or not re.fullmatch(r"[1-9][0-9]*", str(tenant_id)):
        return ""
    key_path = ENGINE_ROOT / ".private" / "tts" / f"tenant_{tenant_id}.json"
    try:
        doc = json.loads(key_path.read_text(encoding="utf-8"))
        return str(doc.get("apiKey") or "").strip()
    except (OSError, ValueError, TypeError):
        return ""


def request_gemini_audio(text: str, voice: str, key: str, style: str = "") -> tuple[bytes, str]:
    payload = {
        "model": GEMINI_TTS_MODEL,
        "input": [{"type": "user_input", "content": [{
            "type": "text", "text": text,
            "annotations": [{"type": "speech_metadata", "style": style or "自然清晰的普通话口播，严格朗读原文"}],
        }]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": voice}]},
    }
    request = urllib.request.Request(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"x-goog-api-key": key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            doc = json.loads(response.read(40 * 1024 * 1024))
    except urllib.error.HTTPError as error:
        # Never put a provider error body, request headers or API key in logs.
        raise RuntimeError(f"Gemini TTS HTTP {error.code}") from None
    for step in reversed(doc.get("steps") or []):
        if step.get("type") != "model_output":
            continue
        for item in reversed(step.get("content") or []):
            if item.get("type") == "audio" and item.get("data"):
                data = base64.b64decode(item["data"], validate=True)
                if len(data) < 128:
                    raise RuntimeError("Gemini TTS 返回空音频")
                return data, item.get("mime_type") or item.get("mimeType") or "audio/wav"
    raise RuntimeError("Gemini TTS 未返回音频")


def synthesize_voiceover(text: str, out_wav: Path, audio_spec: dict,
                        tenant_id: Any, ledger=None, shot_id: str = "preview",
                        highlight_keywords=None):
    provider = audio_spec.get("ttsProvider") or "edge_tts"
    rate = str(audio_spec.get("ttsRate") or "+4%")
    eq = str(audio_spec.get("eqPreset") or "documentary_warm_v1")
    speech_style = str(audio_spec.get("speechStyle") or "")[:800]
    fallback_reason = ""
    if provider == "gemini_flash_lite_tts":
        entry = None
        try:
            key = read_tenant_tts_key(tenant_id)
            if not key:
                raise RuntimeError("本公司未配置 Gemini 配音密钥")
            voice = audio_spec.get("geminiTtsVoice") or "Kore"
            if voice not in GEMINI_TTS_VOICES:
                raise RuntimeError("Gemini 配音音色不受支持")
            if ledger is not None:
                from providers.base import sha256_id
                entry = ledger.reserve(
                    step="4_voiceover_captions", provider=provider, model=GEMINI_TTS_MODEL,
                    request_fingerprint=sha256_id({"tenant": tenant_id, "shot": shot_id,
                        "text": text, "voice": voice, "rate": rate, "eq": eq, "style": speech_style, "version": "performance-v2"}),
                    estimated_cny=0.05, shot_id=shot_id,
                )
            data, mime = request_gemini_audio(text, voice, key, speech_style)
            out_wav.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix="tts_", dir=out_wav.parent) as directory:
                raw = Path(directory) / "gemini.wav"
                if data[:4] == b"RIFF":
                    raw.write_bytes(data)
                elif "pcm" in mime.lower() or "l16" in mime.lower():
                    sample_rate = re.search(r"rate=(\d+)", mime)
                    with wave.open(str(raw), "wb") as wav:
                        wav.setnchannels(1)
                        wav.setsampwidth(2)
                        wav.setframerate(int(sample_rate.group(1)) if sample_rate else 24000)
                        wav.writeframes(data)
                else:
                    # FFmpeg probes compressed audio from its content, not its extension.
                    raw.write_bytes(data)
                speed_match = re.fullmatch(r"([+-]\d{1,2})%", rate)
                if speed_match and int(speed_match.group(1)):
                    adjusted = Path(directory) / "rate.wav"
                    speed = max(0.5, min(1.99, 1 + int(speed_match.group(1)) / 100))
                    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw),
                        "-af", f"atempo={speed}", str(adjusted)], check=True,
                        capture_output=True, timeout=30)
                    raw = adjusted
                duration, captions = process_uploaded_voiceover(raw, text, out_wav,
                    eq_preset=eq, highlight_keywords=highlight_keywords)
            if ledger is not None and entry is not None:
                # Keep this visibly an estimate until supplier usage reconciliation exists.
                entry["cost_is_estimate"] = True
                ledger.mark_succeeded(entry, actual_cny=0.05, note="Gemini 配音费用暂按预留估算，非供应商实际账单")
            return duration, captions, {"providerUsed": provider, "model": GEMINI_TTS_MODEL,
                "captionAlignment": "character_weighted", "voiceUsed": voice, "speechStyle": speech_style}
        except Exception as error:
            fallback_reason = (str(error) if isinstance(error, RuntimeError)
                else f"Gemini 配音不可用（{type(error).__name__}）")
            if ledger is not None and entry is not None:
                ledger.mark_unknown_hold(entry, "Gemini 配音未交付，费用状态待核对；已改用免费 Edge-TTS")
    # Selected Edge-TTS or Gemini unavailable: only use this company's chosen Edge voice.
    duration, captions = generate_shot_voiceover(
        text, out_wav, voice=audio_spec.get("ttsVoice") or "zh-CN-YunjianNeural",
        rate=rate, eq_preset=eq, highlight_keywords=highlight_keywords,
    )
    return duration, captions, {"providerUsed": "edge_tts", "fallbackReason": fallback_reason,
        "captionAlignment": "tts_boundaries"}


if __name__ == "__main__":
    request = json.load(sys.stdin)
    duration, _, outcome = synthesize_voiceover(
        request["text"], Path(request["outPath"]), request["audioSpec"], request["tenantId"],
    )
    print(json.dumps({**outcome, "durationSec": duration}, ensure_ascii=False))
