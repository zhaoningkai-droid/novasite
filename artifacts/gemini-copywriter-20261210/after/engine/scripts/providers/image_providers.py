#!/usr/bin/env python3
"""
AI 自动生图多通道调度与容错管理器（providers/image_providers.py v2）
核心升级：
1. 实时读取 `.runtime_ai_keys.json`（由 NovaSite AI 生图设置页安全写入，gitignore 隔离）与 `.env`，网页配置即刻生效；
2. 修复 HuggingFace FLUX.1-schnell 偶发 SSL 断连无重试且误杀后续分镜的问题：增加 3 次自动重连重试，仅在明确触发 ZeroGPU 配额上限时切换下一通道；
3. 新增国内直连高速通道 SiliconFlow（硅基流动 `black-forest-labs/FLUX.1-schnell` 免付费/高速接口）支持；
4. 保留阿里云百炼通义万相（DashScope Wanx）商业备用通道（显式开关 + 预算拦截 + task_id 防重扣）；
5. 支持按指定文件名强制重新生图（修改提示词或参考图后单张重生成），并记录真实调用渠道与状态供前端展示。
"""

from __future__ import annotations

import base64
import io
import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image

from engine_config import ENGINE_ROOT
from providers.base import BudgetExceededError, CostLedgerManager, sha256_id


def load_runtime_ai_secrets() -> Dict[str, str]:
    """读取网页端配置的生图密钥（保存在引擎本地私有 .runtime_ai_keys.json，绝不进版本库或日志）"""
    secret_file = ENGINE_ROOT / ".runtime_ai_keys.json"
    data: Dict[str, str] = {}
    if secret_file.exists():
        try:
            raw = json.loads(secret_file.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                data = {str(k): str(v).strip() for k, v in raw.items() if v is not None}
        except Exception:
            pass
    return data


def get_secret(key: str) -> str:
    rt = load_runtime_ai_secrets()
    return (rt.get(key) or os.getenv(key) or "").strip()


@dataclass
class SingleImageOutcome:
    status: str  # "ready" | "quota_exhausted" | "service_unavailable" | "failed"
    provider_used: str
    file_path: Optional[str] = None
    reason: str = ""


def is_valid_image_file(img_path: Path) -> bool:
    if not img_path.exists() or img_path.stat().st_size < 512:
        return False
    try:
        with Image.open(img_path) as im:
            im.verify()
        with Image.open(img_path) as im2:
            w, h = im2.size
            return w >= 256 and h >= 256
    except Exception:
        return False


def _classify_hf_exception(exc: Exception) -> str:
    msg = str(exc).lower()
    quota_keywords = [
        "zerogpu",
        "quota",
        "limit",
        "exceeded",
        "429",
        "too many requests",
        "rate limit",
        "exhausted",
    ]
    if any(k in msg for k in quota_keywords):
        return "quota_exhausted"
    return "service_unavailable"


class HuggingFaceFluxFreeAdapter:
    """通道 1：免费 HuggingFace FLUX.1-schnell（自带 SSL 抖动 3 次自动重连，支持 HF_TOKEN 提额）"""

    SPACE_ID = "black-forest-labs/FLUX.1-schnell"

    def __init__(self, hf_token: Optional[str] = None, simulate_quota_exhausted: bool = False):
        self._hf_token = (hf_token or get_secret("HF_TOKEN")) or None
        self._simulate_quota_exhausted = simulate_quota_exhausted
        self._client = None

    @property
    def has_token(self) -> bool:
        return self._hf_token is not None

    def _get_client(self, force_reconnect: bool = False):
        if self._client is None or force_reconnect:
            from gradio_client import Client

            self._client = Client(self.SPACE_ID, token=self._hf_token, verbose=False)
        return self._client

    def generate_one(
        self,
        en_prompt: str,
        out_path: Path,
        seed: int,
        shot_id: str,
        ledger: CostLedgerManager,
    ) -> SingleImageOutcome:
        req_fp = sha256_id(
            {"provider": "hf_flux_free", "shot": shot_id, "file": out_path.name, "prompt": en_prompt, "seed": seed}
        )
        entry = ledger.reserve(
            step="3_image_supplement",
            provider="hf_flux_free",
            model=f"FLUX.1-schnell(auth={'token' if self.has_token else 'anon'})",
            request_fingerprint=req_fp,
            estimated_cny=0.0,
            shot_id=shot_id,
        )

        if self._simulate_quota_exhausted:
            reason = "模拟触发 HuggingFace ZeroGPU 免费配额耗尽"
            ledger.mark_failed_unbilled(entry, reason)
            return SingleImageOutcome(status="quota_exhausted", provider_used="hf_flux_free", reason=reason)

        last_err: Optional[Exception] = None
        for attempt in range(3):
            try:
                client = self._get_client(force_reconnect=(attempt > 0))
                res_img, used_seed = client.predict(
                    prompt=en_prompt,
                    seed=seed,
                    randomize_seed=False,
                    width=864,
                    height=1536,
                    num_inference_steps=4,
                    api_name="/infer",
                )
                tmp_path = res_img["path"] if isinstance(res_img, dict) else str(res_img)
                out_path.parent.mkdir(parents=True, exist_ok=True)
                with Image.open(tmp_path) as im:
                    im.convert("RGB").save(out_path, format="PNG")
                ledger.mark_succeeded(entry, actual_cny=0.0, note=f"saved {out_path.name} (seed={used_seed})")
                return SingleImageOutcome(status="ready", provider_used="hf_flux_free", file_path=str(out_path))
            except Exception as e:
                last_err = e
                kind = _classify_hf_exception(e)
                if kind == "quota_exhausted":
                    # 明确额度满，无需重试同通道
                    break
                time.sleep(2.0 * (attempt + 1))

        safe_err = str(last_err or "未知错误")
        if self._hf_token and self._hf_token in safe_err:
            safe_err = safe_err.replace(self._hf_token, "***REDACTED***")
        kind = _classify_hf_exception(last_err) if last_err else "failed"
        ledger.mark_failed_unbilled(entry, f"{kind}: {safe_err[:180]}")
        return SingleImageOutcome(status=kind, provider_used="hf_flux_free", reason=safe_err[:220])


class SiliconFlowFluxAdapter:
    """
    通道 2：硅基流动 SiliconFlow FLUX.1-schnell 国内直连高速接口
    （FLUX.1-schnell 在硅基流动为免费/赠金模型，无海外网络 SSL 波动，配置 SILICONFLOW_API_KEY 后自动接通）
    """

    API_URL = "https://api.siliconflow.cn/v1/images/generations"

    def __init__(self, api_key: Optional[str] = None, model: Optional[str] = None):
        self.api_key = (api_key or get_secret("SILICONFLOW_API_KEY")).strip()
        self.model = (
            model or get_secret("SILICONFLOW_IMAGE_MODEL") or "black-forest-labs/FLUX.1-schnell"
        ).strip()

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    @property
    def unit_price_cny(self) -> float:
        return 0.0 if "schnell" in self.model.lower() else 0.08

    def generate_one(
        self,
        en_prompt: str,
        out_path: Path,
        seed: int,
        shot_id: str,
        ledger: CostLedgerManager,
    ) -> SingleImageOutcome:
        if not self.is_configured:
            return SingleImageOutcome(
                status="failed", provider_used="siliconflow_flux", reason="未配置 SILICONFLOW_API_KEY"
            )

        req_fp = sha256_id(
            {"provider": "siliconflow_flux", "model": self.model, "shot": shot_id, "prompt": en_prompt, "seed": seed}
        )
        entry = ledger.reserve(
            step="3_image_supplement",
            provider="siliconflow_flux",
            model=self.model,
            request_fingerprint=req_fp,
            estimated_cny=self.unit_price_cny,
            shot_id=shot_id,
        )

        payload = {
            "model": self.model,
            "prompt": en_prompt,
            "image_size": "768x1344",
            "num_inference_steps": 4 if "schnell" in self.model.lower() else 20,
            "seed": seed,
        }
        req = urllib.request.Request(
            self.API_URL,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            images = data.get("images") or data.get("data") or []
            if not images:
                raise RuntimeError(f"未返回图片结果: {data}")
            first = images[0]
            out_path.parent.mkdir(parents=True, exist_ok=True)
            if first.get("b64_json"):
                raw_bytes = base64.b64decode(first["b64_json"])
            elif first.get("url"):
                with urllib.request.urlopen(first["url"], timeout=60) as ir:
                    raw_bytes = ir.read()
            else:
                raise RuntimeError("返回格式不含 url 或 b64_json")

            with Image.open(io.BytesIO(raw_bytes)) as im:
                im.convert("RGB").save(out_path, format="PNG")
            ledger.mark_succeeded(entry, actual_cny=self.unit_price_cny, note=f"saved {out_path.name}")
            return SingleImageOutcome(status="ready", provider_used="siliconflow_flux", file_path=str(out_path))
        except Exception as e:
            safe_err = str(e)
            if self.api_key and self.api_key in safe_err:
                safe_err = safe_err.replace(self.api_key, "***REDACTED***")
            ledger.mark_failed_unbilled(entry, safe_err[:180])
            return SingleImageOutcome(status="failed", provider_used="siliconflow_flux", reason=safe_err[:220])


class DashScopeWanxPaidAdapter:
    """通道 3：阿里云百炼通义万相商业生图 API（需开启付费兜底开关且配置 DASHSCOPE_API_KEY）"""

    SUBMIT_URL = "https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis"
    TASK_URL_TPL = "https://dashscope.aliyuncs.com/api/v1/tasks/{task_id}"

    MODEL_UNIT_PRICE_CNY = {
        "wanx2.1-t2i-turbo": 0.14,
        "wanx2.1-t2i-plus": 0.20,
    }

    def __init__(self, api_key: Optional[str] = None, model: Optional[str] = None):
        self.api_key = (api_key or get_secret("DASHSCOPE_API_KEY")).strip()
        self.model = (model or get_secret("DASHSCOPE_IMAGE_MODEL") or "wanx2.1-t2i-turbo").strip()

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    @property
    def unit_price_cny(self) -> float:
        return self.MODEL_UNIT_PRICE_CNY.get(self.model, 0.20)

    def _poll_and_download(self, task_id: str, out_path: Path, timeout_sec: int = 120) -> None:
        deadline = time.time() + timeout_sec
        while time.time() < deadline:
            req = urllib.request.Request(
                self.TASK_URL_TPL.format(task_id=task_id),
                headers={"Authorization": f"Bearer {self.api_key}"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            output = data.get("output") or {}
            status = output.get("task_status", "")
            if status == "SUCCEEDED":
                results = output.get("results") or []
                img_url = results[0].get("url") if results else None
                if not img_url:
                    raise RuntimeError(f"DashScope 任务成功但未返回图片 URL: {task_id}")
                out_path.parent.mkdir(parents=True, exist_ok=True)
                with urllib.request.urlopen(img_url, timeout=60) as img_resp:
                    raw_bytes = img_resp.read()
                with Image.open(io.BytesIO(raw_bytes)) as im:
                    im.convert("RGB").save(out_path, format="PNG")
                return
            if status in ("FAILED", "CANCELED"):
                raise RuntimeError(f"DashScope 任务失败 ({status}): {output.get('message', '')}")
            time.sleep(2.5)
        raise TimeoutError(f"DashScope 异步任务轮询超时 (task_id={task_id})")

    def generate_one(
        self,
        cn_prompt: str,
        out_path: Path,
        shot_id: str,
        ledger: CostLedgerManager,
    ) -> SingleImageOutcome:
        if not self.is_configured:
            return SingleImageOutcome(
                status="failed", provider_used="dashscope_wanx", reason="未配置 DASHSCOPE_API_KEY"
            )

        req_fp = sha256_id({"provider": "dashscope_wanx", "model": self.model, "shot": shot_id, "prompt": cn_prompt})
        prev_hold = ledger.find_unknown_hold(req_fp)
        if prev_hold and prev_hold.get("external_task_id"):
            task_id = prev_hold["external_task_id"]
            try:
                self._poll_and_download(task_id, out_path)
                ledger.mark_succeeded(prev_hold, actual_cny=self.unit_price_cny, note=f"恢复远端任务 {task_id}")
                return SingleImageOutcome(status="ready", provider_used="dashscope_wanx", file_path=str(out_path))
            except TimeoutError as te:
                ledger.mark_unknown_hold(prev_hold, str(te))
                return SingleImageOutcome(status="service_unavailable", provider_used="dashscope_wanx", reason=str(te))
            except Exception as e:
                ledger.mark_failed_unbilled(prev_hold, str(e))

        entry = ledger.reserve(
            step="3_image_supplement",
            provider="dashscope_wanx",
            model=self.model,
            request_fingerprint=req_fp,
            estimated_cny=self.unit_price_cny,
            shot_id=shot_id,
        )

        payload = {
            "model": self.model,
            "input": {
                "prompt": cn_prompt,
                "negative_prompt": "文字, 汉字, 牌匾书法, 水印, 印章, 现代广告, 变形",
            },
            "parameters": {
                "size": "768*1344",
                "n": 1,
            },
        }
        req = urllib.request.Request(
            self.SUBMIT_URL,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
                "X-DashScope-Async": "enable",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                submit_res = json.loads(resp.read().decode("utf-8"))
            task_id = (submit_res.get("output") or {}).get("task_id")
            if not task_id:
                ledger.mark_failed_unbilled(entry, f"未返回 task_id: {submit_res}")
                return SingleImageOutcome(status="failed", provider_used="dashscope_wanx", reason="未返回 task_id")

            ledger.bind_external_task(entry, task_id)
            self._poll_and_download(task_id, out_path)
            ledger.mark_succeeded(entry, actual_cny=self.unit_price_cny, note=f"task_id={task_id}")
            return SingleImageOutcome(status="ready", provider_used="dashscope_wanx", file_path=str(out_path))
        except urllib.error.HTTPError as he:
            ledger.mark_failed_unbilled(entry, f"HTTP {he.code}: {he.reason}")
            return SingleImageOutcome(status="failed", provider_used="dashscope_wanx", reason=f"HTTP {he.code}")
        except TimeoutError as te:
            ledger.mark_unknown_hold(entry, str(te))
            return SingleImageOutcome(status="service_unavailable", provider_used="dashscope_wanx", reason=str(te))
        except Exception as e:
            ledger.mark_failed_unbilled(entry, str(e))
            return SingleImageOutcome(status="failed", provider_used="dashscope_wanx", reason=str(e))


class GeminiNanoBananaAdapter:
    """Google Gemini Nano Banana 3 (gemini-nano-banana-3) 生图适配器（按 tenant_id 严格隔离密钥）"""

    API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

    def __init__(
        self,
        tenant_id: Optional[str | int] = None,
        model: Optional[str] = None,
        image_size: Optional[str] = None,
    ):
        self.tenant_id = str(tenant_id).strip() if tenant_id is not None and str(tenant_id).strip() else ""
        t_suffix = f"__tenant_{self.tenant_id}" if self.tenant_id else ""
        self.model = (model or (get_secret(f"GEMINI_IMAGE_MODEL{t_suffix}") if t_suffix else "") or "gemini-nano-banana-3").strip()
        raw_size = (image_size or (get_secret(f"GEMINI_IMAGE_SIZE{t_suffix}") if t_suffix else "") or "1K").strip().upper()
        self.image_size = raw_size if raw_size in ("1K", "2K") else "1K"

    @property
    def api_key(self) -> str:
        if self.tenant_id:
            return get_secret(f"GEMINI_API_KEY__tenant_{self.tenant_id}")
        return get_secret("GEMINI_API_KEY")

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def generate_one(
        self,
        cn_prompt: str,
        out_path: Path,
        shot_id: str,
        ledger: CostLedgerManager,
        reference_image_path: str = "",
    ) -> SingleImageOutcome:
        if not self.api_key:
            return SingleImageOutcome(
                status="failed", provider_used="gemini_nano_banana", reason="未配置 GEMINI_API_KEY"
            )

        est_cny = 0.37 if self.image_size == "2K" else 0.25
        req_fp = sha256_id({
            "provider": "gemini_nano_banana",
            "model": self.model,
            "size": self.image_size,
            "shot": shot_id,
            "prompt": cn_prompt,
            "ref": reference_image_path,
        })
        entry = ledger.reserve(
            step="3_image_supplement",
            provider="gemini_nano_banana",
            model=f"{self.model}:{self.image_size}",
            request_fingerprint=req_fp,
            estimated_cny=est_cny,
        )

        prompt_text = (
            f"{cn_prompt.strip()}\n\n"
            "画面硬性要求：9:16 竖屏写实建筑摄影，自然光影与真实材质肌理，构图端正饱满；"
            "严禁在画面中生成任何文字、汉字、牌匾书法、水印、边框或多余人物。"
        )
        parts: List[Dict[str, Any]] = []
        if reference_image_path:
            ref_p = Path(reference_image_path)
            if ref_p.exists() and ref_p.is_file() and ref_p.stat().st_size < 12 * 1024 * 1024:
                try:
                    ext = ref_p.suffix.lower()
                    mime = "image/png" if ext == ".png" else "image/webp" if ext == ".webp" else "image/jpeg"
                    b64_ref = base64.b64encode(ref_p.read_bytes()).decode("ascii")
                    parts.append({"inlineData": {"mimeType": mime, "data": b64_ref}})
                    prompt_text = (
                        "请参考附带的产品/材质实拍图外观纹理与色调，将其自然真实地融入以下场景中：\n"
                        + prompt_text
                    )
                except Exception:
                    pass
        parts.append({"text": prompt_text})

        payload = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "responseModalities": ["IMAGE", "TEXT"],
                "imageConfig": {
                    "aspectRatio": "9:16",
                    "imageSize": self.image_size,
                },
            },
        }
        url = f"{self.API_BASE}/{self.model}:generateContent"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "x-goog-api-key": self.api_key,
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                body = json.loads(resp.read().decode("utf-8"))

            img_bytes: Optional[bytes] = None
            for cand in body.get("candidates") or []:
                for part in (cand.get("content") or {}).get("parts") or []:
                    inline = part.get("inlineData") or part.get("inline_data")
                    if inline and inline.get("data"):
                        img_bytes = base64.b64decode(inline["data"])
                        break
                if img_bytes:
                    break

            if not img_bytes:
                ledger.mark_failed_unbilled(entry, "Gemini Nano Banana 3 未返回图像数据")
                return SingleImageOutcome(
                    status="failed",
                    provider_used="gemini_nano_banana",
                    reason="未返回图像数据（可能触发安全过滤或提示词受限）",
                )

            with Image.open(io.BytesIO(img_bytes)) as im:
                im = im.convert("RGB")
                # 等比铺满居中裁切到 1080x1920，确保与 Remotion 9:16 严丝合缝
                tw, th = 1080, 1920
                scale = max(tw / im.width, th / im.height)
                nw, nh = max(tw, int(round(im.width * scale))), max(th, int(round(im.height * scale)))
                im = im.resize((nw, nh), Image.Resampling.LANCZOS)
                left = (nw - tw) // 2
                top = (nh - th) // 2
                im = im.crop((left, top, left + tw, top + th))
                im.save(out_path, format="PNG")

            ledger.mark_succeeded(
                entry,
                actual_cny=est_cny,
                note=f"Google {self.model} ({self.image_size}) 9:16 生图完成",
            )
            return SingleImageOutcome(status="ready", provider_used="gemini_nano_banana", file_path=str(out_path))
        except urllib.error.HTTPError as he:
            err_body = he.read().decode("utf-8", errors="ignore")[:220]
            ledger.mark_failed_unbilled(entry, f"HTTP {he.code}: {err_body}")
            return SingleImageOutcome(
                status="quota_exhausted" if he.code == 429 else "failed",
                provider_used="gemini_nano_banana",
                reason=f"HTTP {he.code}: {err_body}",
            )
        except TimeoutError as te:
            ledger.mark_unknown_hold(entry, f"Nano Banana 3 响应超时: {te}")
            return SingleImageOutcome(
                status="service_unavailable", provider_used="gemini_nano_banana", reason=str(te)
            )
        except Exception as e:
            ledger.mark_failed_unbilled(entry, str(e)[:220])
            return SingleImageOutcome(
                status="failed", provider_used="gemini_nano_banana", reason=str(e)[:220]
            )


class TieredImageSupplementManager:
    """自动生图双通道调度与容错总控器（HuggingFace FLUX 免费首选 / Google Nano Banana 3 可选高质量通道）"""

    def __init__(
        self,
        allow_paid_fallback: bool = False,
        preferred_provider: str = "hf_flux_free",
        free_first: bool = True,
        simulate_hf_exhausted: bool = False,
        tenant_id: Optional[str | int] = None,
    ):
        env_allow = get_secret("ALLOW_PAID_IMAGE_FALLBACK").lower() in ("1", "true", "yes")
        self.allow_paid_fallback = bool(allow_paid_fallback or env_allow)
        # 兼容历史配置中残留的旧渠道 ID，自动回退至免费首选 hf_flux_free
        pref = (preferred_provider or "hf_flux_free").strip()
        if pref not in ("hf_flux_free", "gemini_nano_banana"):
            pref = "hf_flux_free"
        self.tenant_id = tenant_id
        self.preferred_provider = pref
        self.free_first = free_first
        self.hf_adapter = HuggingFaceFluxFreeAdapter(simulate_quota_exhausted=simulate_hf_exhausted)
        self.gemini_adapter = GeminiNanoBananaAdapter(tenant_id=tenant_id)

    @staticmethod
    def _write_waiting_guide(
        job_dir: Path, job_id: str, completed: List[str], missing: List[Dict[str, Any]], reason: str
    ) -> None:
        supp_dir = job_dir / "supplements"
        guide_json = job_dir / "waiting_images.json"
        payload = {
            "jobId": job_id,
            "pausedAt": datetime.now().isoformat(),
            "state": "waiting_images",
            "pauseReason": reason,
            "supplementsDir": str(supp_dir),
            "completedFiles": completed,
            "missingImages": missing,
        }
        guide_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    def fulfill_supplements(
        self,
        job_id: str,
        job_dir: Path,
        pending_items: List[Dict[str, Any]],
        ledger: CostLedgerManager,
        cancel_checker=None,
        force_regenerate_files: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        from image_gen import translate_to_flux_prompt

        supp_dir = job_dir / "supplements"
        supp_dir.mkdir(parents=True, exist_ok=True)
        pending_path = job_dir / "pending_ai_images.json"
        force_set = set(force_regenerate_files or [])

        completed_files: List[str] = []
        generated_now: List[str] = []
        missing_items: List[Dict[str, Any]] = []
        reasons: List[str] = []
        hf_quota_exhausted = False
        base_seed = int(time.time()) % 1000000 if force_set else 20261208

        for idx, item in enumerate(pending_items):
            if cancel_checker and cancel_checker():
                raise RuntimeError("任务已被用户取消 (cancelled)")

            fn = item["fileName"]
            target_file = supp_dir / fn
            shot_id = item.get("shotId", f"shot_{idx+1:02d}")
            force_this = fn in force_set

            # 第零级：已有有效图片且未被请求强制重生成时直接复用
            if not force_this and is_valid_image_file(target_file):
                item["status"] = "ready"
                completed_files.append(fn)
                continue

            ref_note = ""
            if item.get("referenceImagePath"):
                ref_note = f"保持与参考素材 {Path(item['referenceImagePath']).name} 一致的冷暖色温与石材/材质肌理"

            if force_this or not item.get("flux_en_prompt"):
                item["flux_en_prompt"] = translate_to_flux_prompt(
                    item.get("prompt", ""), item.get("purpose", ""), reference_note=ref_note, tenant_id=self.tenant_id
                )

            seed = base_seed + idx * 17
            generated = False
            item_errors: List[str] = []

            # 构建当前图片的尝试顺序（仅保留 hf_flux_free 与 gemini_nano_banana 双通道）
            chain: List[str] = []
            if self.preferred_provider == "gemini_nano_banana" and self.gemini_adapter.is_configured:
                chain.append("gemini_nano_banana")
                if not hf_quota_exhausted:
                    chain.append("hf_flux_free")
            else:
                if not hf_quota_exhausted:
                    chain.append("hf_flux_free")
                if self.allow_paid_fallback and self.gemini_adapter.is_configured:
                    chain.append("gemini_nano_banana")
            if not chain and not hf_quota_exhausted:
                chain.append("hf_flux_free")

            for prov in chain:
                if prov == "gemini_nano_banana":
                    try:
                        out_gm = self.gemini_adapter.generate_one(
                            cn_prompt=item.get("prompt", ""),
                            out_path=target_file,
                            shot_id=shot_id,
                            ledger=ledger,
                            reference_image_path=str(item.get("referenceImagePath") or ""),
                        )
                        if out_gm.status == "ready":
                            item["status"] = "ready"
                            item["providerUsed"] = "gemini_nano_banana"
                            item["generatedAt"] = datetime.now().isoformat()
                            item["lastError"] = ""
                            completed_files.append(fn)
                            generated_now.append(fn)
                            generated = True
                            break
                        item_errors.append(f"Nano Banana 3: {out_gm.reason}")
                    except BudgetExceededError as be:
                        item_errors.append(f"预算上限拦截: {be}")

                elif prov == "hf_flux_free":
                    out_hf = self.hf_adapter.generate_one(
                        en_prompt=item["flux_en_prompt"],
                        out_path=target_file,
                        seed=seed,
                        shot_id=shot_id,
                        ledger=ledger,
                    )
                    if out_hf.status == "ready":
                        item["status"] = "ready"
                        item["providerUsed"] = "hf_flux_free"
                        item["generatedAt"] = datetime.now().isoformat()
                        item["lastError"] = ""
                        completed_files.append(fn)
                        generated_now.append(fn)
                        generated = True
                        break
                    if out_hf.status == "quota_exhausted":
                        hf_quota_exhausted = True
                        token_tip = (
                            "当前 HF_TOKEN 免费计算配额暂时用尽"
                            if self.hf_adapter.has_token
                            else "匿名公共 ZeroGPU 额度暂时用尽（可在「AI 生图设置」填入免费 HF_TOKEN 提额，或选用 Nano Banana 3）"
                        )
                        item_errors.append(f"HuggingFace FLUX: {token_tip}")
                    else:
                        item_errors.append(f"HuggingFace FLUX 网络波动: {out_hf.reason}")

            if not generated:
                err_str = "；".join(item_errors) or "当前无可用生图通道"
                item["status"] = "waiting_image"
                item["lastError"] = err_str
                missing_items.append(item)
                if err_str not in reasons:
                    reasons.append(err_str)

        pending_path.write_text(json.dumps(pending_items, ensure_ascii=False, indent=2), encoding="utf-8")

        if missing_items:
            summary_reason = " | ".join(reasons)
            self._write_waiting_guide(job_dir, job_id, completed_files, missing_items, summary_reason)
            return {
                "status": "waiting_images",
                "completed_files": completed_files,
                "generated_now": generated_now,
                "missing_items": missing_items,
                "reason": summary_reason,
            }

        (job_dir / "waiting_images.json").unlink(missing_ok=True)
        (job_dir / "WAITING_IMAGES.md").unlink(missing_ok=True)
        return {
            "status": "completed",
            "completed_files": completed_files,
            "generated_now": generated_now,
            "missing_items": [],
        }
