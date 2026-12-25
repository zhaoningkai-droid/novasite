#!/usr/bin/env python3
"""
统一供应商接口定义、幂等防重复扣费账本与基础专业工具适配器（providers/base.py）
所有外部 AI 与本地媒体工具均通过标准 Adapter 接入，未来更换模型无需改动总调度器。
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import uuid
from abc import ABC, abstractmethod
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple


def sha256_id(data: Any) -> str:
    raw = json.dumps(data, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]


class BudgetExceededError(RuntimeError):
    """任务预算超限或未授权付费调用时抛出"""


class DuplicateUnknownCallError(RuntimeError):
    """前次外部付费调用结果未明（unknown_hold），阻止盲目重复提交扣费"""


class CostLedgerManager:
    """
    任务级 AI 调用记录与防重扣账本（持久化在 workflow_state.json['cost_ledger'] 中）
    """

    def __init__(
        self,
        ledger_list: List[Dict[str, Any]],
        max_budget_cny: float,
        save_callback: Callable[[], None],
    ):
        self.entries = ledger_list
        self.max_budget_cny = float(max_budget_cny)
        self._save = save_callback

    @property
    def spent_cny(self) -> float:
        return round(
            sum(float(e.get("actual_cny", 0.0)) for e in self.entries if e.get("status") == "succeeded"),
            4,
        )

    @property
    def reserved_cny(self) -> float:
        return round(
            sum(
                float(e.get("estimated_cny", 0.0))
                for e in self.entries
                if e.get("status") in ("reserved", "unknown_hold")
            ),
            4,
        )

    def find_succeeded(self, request_fingerprint: str) -> Optional[Dict[str, Any]]:
        for e in reversed(self.entries):
            if e.get("request_fingerprint") == request_fingerprint and e.get("status") == "succeeded":
                return e
        return None

    def find_unknown_hold(self, request_fingerprint: str) -> Optional[Dict[str, Any]]:
        for e in reversed(self.entries):
            if e.get("request_fingerprint") == request_fingerprint and e.get("status") == "unknown_hold":
                return e
        return None

    def reserve(
        self,
        step: str,
        provider: str,
        model: str,
        request_fingerprint: str,
        estimated_cny: float,
        shot_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        # 1. 若存在结果未明的历史同指纹付费请求，严禁盲目重发（除非已有 external_task_id 可供查询恢复）
        hold = self.find_unknown_hold(request_fingerprint)
        if hold and not hold.get("external_task_id") and estimated_cny > 0:
            raise DuplicateUnknownCallError(
                f"检测到前次付费请求 ({provider}/{model}, call_id={hold['call_id']}) 状态未明，"
                f"为防重复扣费已暂停自动重提；请核查或传入 --clear-hold 后重试。"
            )

        # 2. 检查任务总预算硬上限
        if self.max_budget_cny > 0 and estimated_cny > 0 and (self.spent_cny + self.reserved_cny + estimated_cny) > self.max_budget_cny + 1e-6:
            raise BudgetExceededError(
                f"任务预算不足：已花费 ¥{self.spent_cny:.4f} + 待确认预留 ¥{self.reserved_cny:.4f} + 本次调用预估 ¥{estimated_cny:.4f}，"
                f"预计累计 ¥{self.spent_cny + self.reserved_cny + estimated_cny:.4f}，"
                f"超过任务预算上限 ¥{self.max_budget_cny:.2f}。"
            )

        entry = {
            "call_id": f"call_{uuid.uuid4().hex[:10]}",
            "step": step,
            "shot_id": shot_id,
            "provider": provider,
            "model": model,
            "request_fingerprint": request_fingerprint,
            "status": "reserved",
            "estimated_cny": round(estimated_cny, 4),
            "actual_cny": 0.0,
            "external_task_id": hold.get("external_task_id") if hold else None,
            "tokens_in": 0,
            "tokens_out": 0,
            "created_at": datetime.now().isoformat(),
            "finished_at": None,
            "note": "",
        }
        self.entries.append(entry)
        self._save()
        return entry

    def bind_external_task(self, entry: Dict[str, Any], external_task_id: str) -> None:
        entry["external_task_id"] = external_task_id
        self._save()

    def mark_succeeded(
        self,
        entry: Dict[str, Any],
        actual_cny: float = 0.0,
        tokens_in: int = 0,
        tokens_out: int = 0,
        note: str = "",
    ) -> None:
        entry["status"] = "succeeded"
        entry["actual_cny"] = round(actual_cny, 4)
        entry["tokens_in"] = int(tokens_in)
        entry["tokens_out"] = int(tokens_out)
        entry["finished_at"] = datetime.now().isoformat()
        entry["note"] = note
        self._save()

    def mark_failed_unbilled(self, entry: Dict[str, Any], reason: str) -> None:
        entry["status"] = "failed_unbilled"
        entry["finished_at"] = datetime.now().isoformat()
        entry["note"] = reason[:300]
        self._save()

    def mark_unknown_hold(self, entry: Dict[str, Any], reason: str) -> None:
        entry["status"] = "unknown_hold"
        entry["finished_at"] = datetime.now().isoformat()
        entry["note"] = reason[:300]
        self._save()


# ==================== 1. 编导策划 Provider ====================

class ScriptPlannerProvider(ABC):
    @abstractmethod
    def plan_storyboard(
        self,
        topic: str,
        audience: str,
        company_name: str,
        verified_facts: List[str],
        candidates: List[Dict[str, Any]],
        ledger: CostLedgerManager,
        creative_brief: Optional[Dict[str, Any]] = None,
        style_spec: Optional[Dict[str, Any]] = None,
        tenant_id: Optional[str | int] = None,
    ) -> Dict[str, Any]:
        pass


class ImportedScriptPlannerAdapter(ScriptPlannerProvider):
    """外部脚本 JSON 直接导入适配器（零 API 费用）"""

    def __init__(self, script_json_path: Path):
        self.script_json_path = script_json_path

    def plan_storyboard(
        self,
        topic: str,
        audience: str,
        company_name: str,
        verified_facts: List[str],
        candidates: List[Dict[str, Any]],
        ledger: CostLedgerManager,
        creative_brief: Optional[Dict[str, Any]] = None,
        style_spec: Optional[Dict[str, Any]] = None,
        tenant_id: Optional[str | int] = None,
    ) -> Dict[str, Any]:
        with open(self.script_json_path, "r", encoding="utf-8") as f:
            return json.load(f)


# ==================== 2. 配音与字幕 Provider ====================

class VoiceoverProvider(ABC):
    @abstractmethod
    def synthesize_and_align(
        self,
        text: str,
        out_wav: Path,
        voice: str,
        rate: str,
        eq_preset: str,
        ledger: CostLedgerManager,
        shot_id: str,
        highlight_keywords: Optional[List[str]] = None,
        custom_voice_path: Optional[Path] = None,
    ) -> Tuple[float, List[Dict[str, Any]]]:
        pass


class EdgeYunjianTTSAdapter(VoiceoverProvider):
    """多音色免费神经网络 TTS / 自定义录音 + 48kHz EQ + 真实时间轴对齐适配器"""

    def synthesize_and_align(
        self,
        text: str,
        out_wav: Path,
        voice: str,
        rate: str,
        eq_preset: str,
        ledger: CostLedgerManager,
        shot_id: str,
        highlight_keywords: Optional[List[str]] = None,
        custom_voice_path: Optional[Path] = None,
        audio_spec: Optional[Dict[str, Any]] = None,
        tenant_id: Optional[str | int] = None,
    ) -> Tuple[float, List[Dict[str, Any]]]:
        from audio_tts_eq import generate_shot_voiceover, process_uploaded_voiceover

        self.last_outcome = {"providerUsed": "edge_tts"}

        if custom_voice_path and custom_voice_path.exists():
            self.last_outcome = {"providerUsed": "uploaded_voice"}
            dur, captions = process_uploaded_voiceover(
                src_audio=custom_voice_path,
                text=text,
                out_wav=out_wav,
                eq_preset=eq_preset,
                highlight_keywords=highlight_keywords,
            )
            return dur, captions

        if audio_spec and audio_spec.get("ttsProvider") == "gemini_flash_lite_tts":
            from speech_provider import synthesize_voiceover
            dur, captions, self.last_outcome = synthesize_voiceover(
                text, out_wav, audio_spec, tenant_id, ledger=ledger,
                shot_id=shot_id, highlight_keywords=highlight_keywords,
            )
            return dur, captions

        req_fp = sha256_id(
            {"shot": shot_id, "text": text, "voice": voice, "rate": rate, "eq": eq_preset, "kws": highlight_keywords or []}
        )
        entry = ledger.reserve(
            step="4_voiceover_captions",
            provider="edge_tts_free",
            model=voice,
            request_fingerprint=req_fp,
            estimated_cny=0.0,
            shot_id=shot_id,
        )
        try:
            dur, captions = generate_shot_voiceover(
                text=text,
                out_wav=out_wav,
                voice=voice,
                rate=rate,
                eq_preset=eq_preset,
                highlight_keywords=highlight_keywords,
            )
            ledger.mark_succeeded(entry, actual_cny=0.0, note=f"音频时长 {dur:.2f}s, {len(captions)} 句字幕")
            return dur, captions
        except Exception as e:
            ledger.mark_failed_unbilled(entry, str(e))
            raise


# ==================== 3. 视频合成与成片质检 Provider ====================

class RemotionComposerAdapter:
    """Remotion 9:16 视频与独立 3:4 通用封面合成及成片完整性校验适配器"""

    def __init__(self, engine_root: Path):
        self.engine_root = engine_root

    def render_all(self, manifest: Dict[str, Any], job_dir: Path) -> Dict[str, str]:
        out_dir = job_dir / "output"
        out_dir.mkdir(parents=True, exist_ok=True)
        props_file = job_dir / "cache" / "remotion_props.json"
        props_file.parent.mkdir(parents=True, exist_ok=True)
        with open(props_file, "w", encoding="utf-8") as f:
            json.dump({"manifest": manifest}, f, ensure_ascii=False)

        final_mp4 = out_dir / "final_9x16.mp4"
        cover_jpg = out_dir / "cover_3x4.jpg"

        subprocess.run(
            [
                "npx", "remotion", "render",
                "src/index.ts", "UniversalVertical916",
                str(final_mp4),
                f"--props={props_file}",
                "--codec=h264",
                "--crf=18",
                "--pixel-format=yuv420p",
            ],
            cwd=str(self.engine_root),
            check=True,
        )

        if manifest["outputSpec"]["cover"].get("exportStandalone3x4", True):
            subprocess.run(
                [
                    "npx", "remotion", "still",
                    "src/index.ts", "UniversalCover3x4",
                    str(cover_jpg),
                    f"--props={props_file}",
                    "--image-format=jpeg",
                    "--jpeg-quality=94",
                ],
                cwd=str(self.engine_root),
                check=True,
            )

        return {
            "videoPath": str(final_mp4),
            "cover3x4Path": str(cover_jpg),
            "srtPath": str(out_dir / "captions.srt"),
            "copywritingPath": str(out_dir / "publish_copy.md"),
            "renderedAt": datetime.now().isoformat(),
        }

    @staticmethod
    def verify_deliverables(deliverables: Dict[str, str], expected_min_sec: float = 15.0) -> Dict[str, Any]:
        """调用 ffprobe 检验最终 MP4 视频流、音频流、分辨率、时长及封面/字幕完整性"""
        video_p = Path(deliverables.get("videoPath", ""))
        cover_p = Path(deliverables.get("cover3x4Path", ""))
        srt_p = Path(deliverables.get("srtPath", ""))
        copy_p = Path(deliverables.get("copywritingPath", ""))

        for p, label in [(video_p, "成片视频"), (cover_p, "独立封面"), (srt_p, "SRT字幕"), (copy_p, "发布文案")]:
            if not p.is_file() or p.stat().st_size < (1 if p == srt_p else 64):
                raise RuntimeError(f"成片质检未通过：缺失或空文件 [{label}] -> {p}")

        raw = subprocess.check_output(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "stream=codec_type,codec_name,width,height,sample_rate:format=duration,size",
                "-of", "json", str(video_p),
            ]
        ).decode("utf-8")
        info = json.loads(raw)
        streams = info.get("streams", [])
        v_st = next((s for s in streams if s.get("codec_type") == "video"), None)
        a_st = next((s for s in streams if s.get("codec_type") == "audio"), None)
        dur = float(info.get("format", {}).get("duration", 0.0))
        size_mb = round(int(info.get("format", {}).get("size", 0)) / (1024 * 1024), 2)

        if not v_st or int(v_st.get("width", 0)) != 1080 or int(v_st.get("height", 0)) != 1920:
            raise RuntimeError(f"成片视频分辨率不合规: {v_st}")
        if not a_st:
            raise RuntimeError("成片缺少音轨！")
        if dur < expected_min_sec:
            raise RuntimeError(f"成片时长异常偏短: {dur}s < {expected_min_sec}s")

        # Decode the actual output, including black runs at the very end.
        scan = subprocess.run([
            "ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-xerror", "-i", str(video_p),
            "-vf", "fps=8,scale=180:320,blackdetect=d=0.8:pix_th=0.045:pic_th=0.99",
            "-af", "volumedetect", "-f", "null", "-"
        ], capture_output=True, text=True, timeout=max(60, int(dur * 3)), check=True)
        black = re.search(r"black_start:([0-9.]+)", scan.stderr)
        peak = re.search(r"max_volume:\s*([-0-9.]+) dB", scan.stderr)
        if black:
            raise RuntimeError(f"成片在第 {black.group(1)} 秒出现持续黑屏，请检查对应素材。")
        if not peak or float(peak.group(1)) <= -75:
            raise RuntimeError("成片音轨无有效声音，请检查配音。")
        cues = re.findall(r"(\d+:\d+:\d+,\d+) --> (\d+:\d+:\d+,\d+)", srt_p.read_text(encoding="utf-8-sig"))
        def millis(stamp):
            h, m, sec, ms = map(int, re.split("[:,]", stamp))
            return ((h*60+m)*60+sec)*1000+ms
        if not cues or any(millis(a) >= millis(b) or millis(b) > dur*1000+100 for a,b in cues):
            raise RuntimeError("字幕时间超出成片范围或字幕为空，请重新生成字幕。")
        return {
            "passed": True, "peak_db": float(peak.group(1)), "subtitle_count": len(cues),
            "duration_sec": round(dur, 2),
            "size_mb": size_mb,
            "video_codec": v_st.get("codec_name"),
            "resolution": f"{v_st.get('width')}x{v_st.get('height')}",
            "audio_sample_rate": int(a_st.get("sample_rate", 0)),
        }
