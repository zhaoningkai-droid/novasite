#!/usr/bin/env python3
"""
视频生产系统统一总调度中心（VideoWorkflowOrchestrator - orchestrator.py）
设计原则：
1. 纯程序化确定性状态机指挥全局，不引入额外“总管 AI 模型”；
2. 已有成果永久复用（毫秒级目录增量索引、已有分镜清单复用、单镜音频/视频哈希缓存、成片签名防重渲）；
3. 失败只重试失败步骤，中断后无损续跑，任意步骤支持取消（cancel）与人工审核节点（review gate）；
4. 免费能力优先，三级容错生图（免费 HF -> 自动暂停 waiting_images 支持人工补图续跑 -> 显式授权商业万相 API）；
5. 完整记录步骤耗时、输入签名、产物路径与 AI 调用费用账本（cost_ledger），为接入 NovaSite PostgreSQL 做好 1:1 对齐。
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import shutil
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

from audio_remux import check_fast_remux_compatibility, fast_remux_audio_mp4
from catalog_manager import sync_catalog_incremental
from engine_config import (
    ENGINE_ROOT,
    PUBLIC_DIR,
    get_job_public_rel_prefix,
    get_job_workspace_dir,
    get_tenant_catalog_path,
)
from parallax_depth import fit_and_harmonize_image, render_3d_parallax_clip
from planner import build_manifest_from_plan, select_candidate_pool
from prepare_job import ensure_public_bgm, export_global_srt_and_copy, sha256_short
from providers.base import (
    BudgetExceededError,
    CostLedgerManager,
    DuplicateUnknownCallError,
    EdgeYunjianTTSAdapter,
    ImportedScriptPlannerAdapter,
    RemotionComposerAdapter,
)
from providers.image_providers import TieredImageSupplementManager
from providers.gemini_director import GeminiDirectorAdapter
from transcode_avconvert import transcode_real_clip

load_dotenv(ENGINE_ROOT / ".env")

PIPELINE_STEPS = [
    ("1_catalog_sync", "实拍素材库毫秒级增量同步"),
    ("2_script_plan", "视频脚本与分镜智能策划"),
    ("3_image_supplement", "缺失场景 AI 图片补充（三级容错）"),
    ("4_voiceover_captions", "云剑温暖 EQ 配音与真实时间轴字幕"),
    ("5_visual_prepare", "实拍 avconvert 转码与本地 3D 视差处理"),
    ("6_remotion_render", "Remotion 9:16 成片与通用封面合成"),
    ("7_output_verify", "成片质量检验与交付归档"),
]


class TaskCancelledError(RuntimeError):
    """任务已被标记取消"""


class VideoWorkflowOrchestrator:
    def __init__(self, job_id: str, tenant_id: Optional[str | int] = None):
        self.job_id = job_id
        self.tenant_id = tenant_id
        self.job_dir = get_job_workspace_dir(job_id, tenant_id=tenant_id)
        self.catalog_path = get_tenant_catalog_path(tenant_id)
        self.pub_rel_prefix = get_job_public_rel_prefix(job_id, tenant_id=tenant_id)
        self.state_path = self.job_dir / "workflow_state.json"
        self.manifest_path = self.job_dir / "manifest.json"
        self.pending_img_path = self.job_dir / "pending_ai_images.json"
        self.log_path = self.job_dir / "logs" / "orchestrator.log"

        (self.job_dir / "supplements").mkdir(parents=True, exist_ok=True)
        (self.job_dir / "cache").mkdir(parents=True, exist_ok=True)
        (self.job_dir / "output").mkdir(parents=True, exist_ok=True)
        self.log_path.parent.mkdir(parents=True, exist_ok=True)

        self.state = self._load_or_init_state()
        self.ledger = CostLedgerManager(
            ledger_list=self.state["cost_ledger"],
            max_budget_cny=float(self.state["policy"]["max_budget_cny"]),
            save_callback=self.save_state,
        )

    def _load_or_init_state(self) -> Dict[str, Any]:
        if self.state_path.exists():
            with open(self.state_path, "r", encoding="utf-8") as f:
                return json.load(f)

        default_budget = float(os.getenv("DEFAULT_MAX_BUDGET_CNY", "2.00"))
        now_iso = datetime.now().isoformat()
        steps_dict = {}
        for key, title in PIPELINE_STEPS:
            steps_dict[key] = {
                "title": title,
                "status": "pending",  # pending | running | completed | paused | failed | skipped
                "attempts": 0,
                "started_at": None,
                "finished_at": None,
                "duration_sec": 0.0,
                "input_signature": None,
                "reused_cache": False,
                "summary": "",
                "error": None,
            }

        init_state = {
            "schema_version": "1.0",
            "job_id": self.job_id,
            "tenant_id": self.tenant_id,
            "status": "created",  # created | running | waiting_storyboard_review | waiting_images | waiting_final_review | completed | failed | cancelled
            "created_at": now_iso,
            "updated_at": now_iso,
            "cancel_requested": False,
            "request": {
                "topic": "",
                "audience": "目标客户群体",
                "company_slug": "company",
                "company_name": "",
                "verified_facts": [],
                "source_dir": os.getenv("BRICK_SOURCE_READONLY", ""),
                "extra_media_files": [],
                "script_json": None,
                "creative_brief": {},
                "style_spec": {},
                "audio_spec": {},
                "image_ai_config": {},
            },
            "policy": {
                "max_budget_cny": default_budget,
                "allow_paid_image_fallback": False,
                "require_storyboard_review": False,
                "require_final_review": False,
            },
            "approvals": {
                "storyboard_approved_revision": None,
                "final_approved_revision": None,
            },
            "steps": steps_dict,
            "cost_ledger": [],
            "events": [],
        }
        return init_state

    def save_state(self) -> None:
        self.state["updated_at"] = datetime.now().isoformat()
        self.state["cost_summary"] = {
            "max_budget_cny": self.ledger.max_budget_cny,
            "spent_cny": self.ledger.spent_cny,
            "reserved_cny": self.ledger.reserved_cny,
            "total_calls": len(self.state["cost_ledger"]),
        }
        with open(self.state_path, "w", encoding="utf-8") as f:
            json.dump(self.state, f, ensure_ascii=False, indent=2)

    def log(self, step: str, msg: str, event_type: str = "info") -> None:
        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        line = f"[{ts}] [{self.job_id}] [{step}] {msg}"
        print(line, flush=True)
        with open(self.log_path, "a", encoding="utf-8") as fp:
            fp.write(line + "\n")
        self.state["events"].append({
            "timestamp": datetime.now().isoformat(),
            "step": step,
            "type": event_type,
            "message": msg,
        })
        # 控制事件数组长度防膨胀
        if len(self.state["events"]) > 200:
            self.state["events"] = self.state["events"][-200:]

    def check_cancelled(self) -> bool:
        # 重新读取磁盘状态以支持另一个终端并发执行 cancel 命令
        if self.state_path.exists():
            try:
                disk_st = json.loads(self.state_path.read_text(encoding="utf-8"))
                if disk_st.get("cancel_requested"):
                    self.state["cancel_requested"] = True
            except Exception:
                pass
        if self.state.get("cancel_requested"):
            raise TaskCancelledError(f"任务 {self.job_id} 已收到取消指令，安全中止。")
        return False

    def configure_request(
        self,
        topic: Optional[str] = None,
        audience: Optional[str] = None,
        company_slug: Optional[str] = None,
        company_name: Optional[str] = None,
        verified_facts: Optional[List[str]] = None,
        source_dir: Optional[str] = None,
        extra_media_files: Optional[List[str]] = None,
        script_json: Optional[str] = None,
        creative_brief: Optional[Dict[str, Any]] = None,
        style_spec: Optional[Dict[str, Any]] = None,
        audio_spec: Optional[Dict[str, Any]] = None,
        image_ai_config: Optional[Dict[str, Any]] = None,
        max_budget_cny: Optional[float] = None,
        allow_paid_images: Optional[bool] = None,
        require_storyboard_review: Optional[bool] = None,
        require_final_review: Optional[bool] = None,
        clear_unknown_holds: bool = False,
    ) -> None:
        req = self.state["request"]
        pol = self.state["policy"]
        if topic:
            req["topic"] = topic
        elif not req["topic"] and self.manifest_path.exists():
            mf = json.loads(self.manifest_path.read_text(encoding="utf-8"))
            req["topic"] = mf.get("topic", {}).get("rawPrompt", "")
            req["company_name"] = mf.get("company", {}).get("name", req["company_name"])
        if audience:
            req["audience"] = audience
        if company_slug:
            req["company_slug"] = company_slug
        if company_name is not None:
            req["company_name"] = company_name
        if verified_facts is not None:
            req["verified_facts"] = list(verified_facts)
        if source_dir is not None:
            req["source_dir"] = source_dir
        if extra_media_files is not None:
            req["extra_media_files"] = list(extra_media_files)
        if script_json:
            req["script_json"] = script_json
        if creative_brief is not None:
            req["creative_brief"] = dict(creative_brief)
        if style_spec is not None:
            req["style_spec"] = dict(style_spec)
        if audio_spec is not None:
            req["audio_spec"] = dict(audio_spec)
        if image_ai_config is not None:
            req["image_ai_config"] = dict(image_ai_config)

        # 若本地已有 manifest.json 且外部更新了风格或音频参数，同步合并进 manifest（不破坏分镜与已有缓存）
        if self.manifest_path.exists() and (style_spec or audio_spec):
            try:
                mf = json.loads(self.manifest_path.read_text(encoding="utf-8"))
                changed_mf = False
                if style_spec:
                    mf["styleSpec"] = dict(style_spec)
                    if style_spec.get("transitionType") == "cut":
                        mf["outputSpec"]["transitionFrames"] = 0
                    elif style_spec.get("transitionFrames") is not None:
                        mf["outputSpec"]["transitionFrames"] = int(style_spec["transitionFrames"])
                    if style_spec.get("showBrandBadge") is not None:
                        mf["company"]["brandIntroOnly"] = bool(style_spec["showBrandBadge"])
                    changed_mf = True
                if audio_spec:
                    cur_aud = mf.get("audioSpec") or {}
                    cur_aud.update({k: v for k, v in audio_spec.items() if v is not None})
                    mf["audioSpec"] = cur_aud
                    changed_mf = True
                if changed_mf:
                    self.manifest_path.write_text(json.dumps(mf, ensure_ascii=False, indent=2), encoding="utf-8")
            except Exception:
                pass

        if max_budget_cny is not None:
            pol["max_budget_cny"] = float(max_budget_cny)
            self.ledger.max_budget_cny = float(max_budget_cny)
        if allow_paid_images is not None:
            pol["allow_paid_image_fallback"] = bool(allow_paid_images)
        if require_storyboard_review is not None:
            pol["require_storyboard_review"] = bool(require_storyboard_review)
        if require_final_review is not None:
            pol["require_final_review"] = bool(require_final_review)
        if clear_unknown_holds:
            for e in self.state["cost_ledger"]:
                if e.get("status") == "unknown_hold":
                    e["status"] = "failed_unbilled"
                    e["note"] = f"{e.get('note', '')} | 人工确认解除阻断"
        self.state["cancel_requested"] = False
        self.save_state()

    def approve_stage(self, stage: str) -> None:
        if not self.manifest_path.exists():
            raise RuntimeError("当前任务尚未生成 manifest.json，无法执行审核通过。")
        mf = json.loads(self.manifest_path.read_text(encoding="utf-8"))
        rev = int(mf.get("revision", 1))
        if stage == "storyboard":
            self.state["approvals"]["storyboard_approved_revision"] = rev
            self.log("review_gate", f"人工审核通过分镜脚本 (revision={rev})", "approval")
        elif stage == "final":
            self.state["approvals"]["final_approved_revision"] = rev
            if self.state["steps"]["7_output_verify"]["status"] == "completed":
                self.state["status"] = "completed"
            self.log("review_gate", f"人工审核通过最终成片 (revision={rev})", "approval")
        else:
            raise ValueError(f"未知的审核节点: {stage}（可选 storyboard | final）")
        self.save_state()

    def cancel(self) -> None:
        self.state["cancel_requested"] = True
        self.state["status"] = "cancelled"
        self.log("orchestrator", "用户请求取消任务", "cancelled")
        self.save_state()

    @staticmethod
    def _extract_pending_images_from_manifest(manifest: Dict[str, Any]) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        for s in manifest.get("shots", []):
            sid = s["shotId"]
            sk = s.get("sourceKind")
            ai_img = s.get("aiImage") or {}
            ref_path = ai_img.get("referenceImagePath") or ""
            if sk == "before_after_pair":
                if ai_img.get("beforeFileName"):
                    items.append({
                        "shotId": sid,
                        "fileName": ai_img["beforeFileName"],
                        "purpose": f"对比前场景 ({s.get('sectionTag', '')})",
                        "prompt": ai_img.get("prompt", ""),
                        "referenceImagePath": ref_path,
                    })
                if ai_img.get("afterFileName"):
                    items.append({
                        "shotId": sid,
                        "fileName": ai_img["afterFileName"],
                        "purpose": f"对比后场景 ({s.get('sectionTag', '')})",
                        "prompt": ai_img.get("afterPrompt") or ai_img.get("prompt", ""),
                        "referenceImagePath": ref_path,
                    })
            elif sk == "ai_image" and ai_img.get("fileName"):
                items.append({
                    "shotId": sid,
                    "fileName": ai_img["fileName"],
                    "purpose": f"场景补充图 ({s.get('sectionTag', '')})",
                    "prompt": ai_img.get("prompt", ""),
                    "referenceImagePath": ref_path,
                })
        return items

    @staticmethod
    def _compute_visual_render_signature(manifest: Dict[str, Any]) -> str:
        """计算决定视频画面、封面、字幕与时长的纯视觉签名（排除纯音频参数，用于判定是否可走 FFmpeg 极速音频重混）"""
        shots_sig = []
        for s in manifest.get("shots", []):
            b = s.get("build") or {}
            shots_sig.append({
                "id": s["shotId"],
                "sk": s["sourceKind"],
                "tag": s.get("sectionTag"),
                "ov": s.get("overlay"),
                "tr": s.get("transitionAfter"),
                "vh": b.get("visualHash"),
                "df": b.get("durationFrames"),
                "cap": b.get("captions"),
            })
        return sha256_short({
            "company": manifest.get("company"),
            "styleSpec": manifest.get("styleSpec"),
            "outputSpec": manifest.get("outputSpec"),
            "shots": shots_sig,
        })

    @staticmethod
    def _compute_render_signature(manifest: Dict[str, Any]) -> str:
        shots_sig = []
        for s in manifest.get("shots", []):
            b = s.get("build") or {}
            shots_sig.append({
                "id": s["shotId"],
                "sk": s["sourceKind"],
                "tag": s.get("sectionTag"),
                "ov": s.get("overlay"),
                "tr": s.get("transitionAfter"),
                "ah": b.get("audioHash"),
                "vh": b.get("visualHash"),
                "df": b.get("durationFrames"),
            })
        return sha256_short({
            "company": manifest.get("company"),
            "styleSpec": manifest.get("styleSpec"),
            "outputSpec": manifest.get("outputSpec"),
            "audioSpec": manifest.get("audioSpec"),
            "shots": shots_sig,
        })

    def _begin_step(self, step_key: str) -> float:
        self.check_cancelled()
        st = self.state["steps"][step_key]
        st["status"] = "running"
        st["attempts"] = int(st.get("attempts", 0)) + 1
        st["started_at"] = datetime.now().isoformat()
        st["error"] = None
        self.save_state()
        return time.perf_counter()

    def _finish_step(
        self, step_key: str, t0: float, summary: str, reused_cache: bool = False, signature: Optional[str] = None
    ) -> None:
        st = self.state["steps"][step_key]
        st["status"] = "completed"
        st["finished_at"] = datetime.now().isoformat()
        st["duration_sec"] = round(time.perf_counter() - t0, 3)
        st["reused_cache"] = reused_cache
        st["summary"] = summary
        if signature:
            st["input_signature"] = signature
        self.log(step_key, f"完成 ({st['duration_sec']}s, 复用缓存={reused_cache}) -> {summary}")
        self.save_state()

    def _fail_step(self, step_key: str, t0: float, err_msg: str, paused: bool = False) -> None:
        st = self.state["steps"][step_key]
        st["status"] = "paused" if paused else "failed"
        st["finished_at"] = datetime.now().isoformat()
        st["duration_sec"] = round(time.perf_counter() - t0, 3)
        st["error"] = err_msg
        self.log(step_key, f"{'暂停' if paused else '失败'}: {err_msg}", "paused" if paused else "error")
        self.save_state()

    def run(
        self,
        replan: bool = False,
        plan_only: bool = False,
        force_shot: Optional[str] = None,
        force_render: bool = False,
        force_regenerate_images: Optional[List[str]] = None,
        simulate_hf_exhausted: bool = False,
    ) -> Dict[str, Any]:
        """执行从素材库增量同步到成片质检的完整自动化流水线"""
        self.state["status"] = "running"
        self.save_state()
        self.log("orchestrator", "启动工作流调度 (" + ("不设费用上限" if self.ledger.max_budget_cny == 0 else f"预算上限 ¥{self.ledger.max_budget_cny:.2f}") + ")")

        current_step = "init"
        t_step = time.perf_counter()

        try:
            # ==================== Step 1: 实拍素材库毫秒级增量检查 ====================
            current_step = "1_catalog_sync"
            t_step = self._begin_step(current_step)
            raw_src = (self.state["request"].get("source_dir") or "").strip()
            src_dir = Path(raw_src) if raw_src else None
            extra_paths = [Path(p) for p in (self.state["request"].get("extra_media_files") or []) if p]
            cat_summary = sync_catalog_incremental(
                source_root=src_dir,
                catalog_path=self.catalog_path,
                tenant_id=self.tenant_id,
                extra_files=extra_paths,
            )
            reused_cat = cat_summary["qwen_invocations"] == 0
            self._finish_step(
                current_step,
                t_step,
                summary=(
                    f"检查耗时 {cat_summary['elapsed_ms']}ms | 可用实拍 {cat_summary['total_usable']}/{cat_summary['total_active']} 条 | "
                    f"新增={len(cat_summary['added'])}, 修改={len(cat_summary['modified'])}, "
                    f"移动={len(cat_summary['moved'])}, 缺失={len(cat_summary['missing'])}, "
                    f"本次调用Qwen={cat_summary['qwen_invocations']}次"
                ),
                reused_cache=reused_cat,
            )

            # ==================== Step 2: Gemini 4 Hydrogen 脚本与分镜策划 ====================
            current_step = "2_script_plan"
            t_step = self._begin_step(current_step)
            if self.manifest_path.exists() and not replan:
                manifest = json.loads(self.manifest_path.read_text(encoding="utf-8"))
                if not self.pending_img_path.exists():
                    p_imgs = self._extract_pending_images_from_manifest(manifest)
                    self.pending_img_path.write_text(json.dumps(p_imgs, ensure_ascii=False, indent=2), encoding="utf-8")
                self._finish_step(
                    current_step,
                    t_step,
                    summary=f"复用已有分镜清单 (revision={manifest.get('revision', 1)}, 共 {len(manifest.get('shots', []))} 镜, 0 API调用)",
                    reused_cache=True,
                )
            else:
                req = self.state["request"]
                if not req.get("topic") and not req.get("script_json"):
                    raise ValueError("新任务必须提供 --topic 主题或 --script-json 脚本文件。")

                catalog_doc = json.loads(self.catalog_path.read_text(encoding="utf-8"))
                catalog_map = {a["asset_id"]: a for a in catalog_doc.get("assets", [])}
                approved = (req.get("creative_brief") or {}).get("approvedCopy") or {}
                retrieval_text = (req["topic"] or "") + "\n" + str(approved.get("fullText") or "\n".join(approved.get("paragraphs") or []))
                candidates = select_candidate_pool(catalog_doc, retrieval_text, max_candidates=45)

                if req.get("script_json"):
                    planner_provider = ImportedScriptPlannerAdapter(Path(req["script_json"]))
                else:
                    planner_provider = GeminiDirectorAdapter(catalog_map)

                plan_obj = planner_provider.plan_storyboard(
                    topic=req["topic"],
                    audience=req["audience"],
                    company_name=req["company_name"],
                    verified_facts=req["verified_facts"],
                    candidates=candidates,
                    ledger=self.ledger,
                    creative_brief=req.get("creative_brief"),
                    style_spec=req.get("style_spec"),
                    tenant_id=self.tenant_id,
                )
                manifest, pending_imgs = build_manifest_from_plan(
                    job_id=self.job_id,
                    raw_topic=req["topic"],
                    audience=req["audience"],
                    company_name=req["company_name"],
                    verified_facts=req["verified_facts"],
                    catalog_map=catalog_map,
                    plan_obj=plan_obj,
                    company_slug=req.get("company_slug", "company"),
                    creative_brief=req.get("creative_brief"),
                    style_spec=req.get("style_spec"),
                    audio_spec=req.get("audio_spec"),
                )
                if plan_obj.get("director"):
                    manifest["director"] = plan_obj["director"]
                self.manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
                self.pending_img_path.write_text(json.dumps(pending_imgs, ensure_ascii=False, indent=2), encoding="utf-8")
                self._finish_step(
                    current_step,
                    t_step,
                    summary=f"{(plan_obj.get('director') or {}).get('model', '导入脚本')} 新生成分镜清单: 短标题『{manifest['topic']['shortTitle']}』, 共 {len(manifest['shots'])} 镜, 需补图 {len(pending_imgs)} 张",
                    reused_cache=False,
                )

            # 人工审核节点 1：单独生成文案预览（plan_only）或开启了分镜预审卡点
            rev = int(manifest.get("revision", 1))
            if plan_only or (
                self.state["policy"].get("require_storyboard_review")
                and self.state["approvals"].get("storyboard_approved_revision") != rev
            ):
                self.state["status"] = "waiting_storyboard_review"
                self.log("review_gate", f"分镜脚本已生成并进入预览确认状态 (revision={rev})", "paused")
                self.save_state()
                return self.state

            # ==================== Step 3: 多通道自动 AI 场景图片补充 ====================
            current_step = "3_image_supplement"
            t_step = self._begin_step(current_step)
            # 始终从最新 manifest 提取待补图列表（确保网页端修改提示词或改为实拍镜头后立即生效）
            pending_items = self._extract_pending_images_from_manifest(manifest)
            self.pending_img_path.write_text(json.dumps(pending_items, ensure_ascii=False, indent=2), encoding="utf-8")

            img_cfg = self.state["request"].get("image_ai_config") or {}
            img_mgr = TieredImageSupplementManager(
                allow_paid_fallback=bool(
                    self.state["policy"].get("allow_paid_image_fallback", False)
                    or img_cfg.get("allowPaidFallback", False)
                ),
                preferred_provider=str(img_cfg.get("defaultProvider") or "hf_flux_free"),
                free_first=bool(img_cfg.get("freeFirstStrategy", True)),
                simulate_hf_exhausted=simulate_hf_exhausted,
                tenant_id=self.tenant_id,
            )
            img_res = img_mgr.fulfill_supplements(
                job_id=self.job_id,
                job_dir=self.job_dir,
                pending_items=pending_items,
                ledger=self.ledger,
                cancel_checker=self.check_cancelled,
                force_regenerate_files=force_regenerate_images,
            )

            # 将每张图片的调用通道与最新状态写回 manifest 对应分镜，供工作台透明展示
            item_by_shot = {it["shotId"]: it for it in pending_items}
            for s_item in manifest.get("shots", []):
                if s_item.get("aiImage") and s_item["shotId"] in item_by_shot:
                    p_info = item_by_shot[s_item["shotId"]]
                    if p_info.get("providerUsed"):
                        s_item["aiImage"]["lastProviderUsed"] = p_info["providerUsed"]
                    if p_info.get("generatedAt"):
                        s_item["aiImage"]["lastGeneratedAt"] = p_info["generatedAt"]
                    if p_info.get("lastError"):
                        s_item["aiImage"]["lastError"] = p_info["lastError"]
                    elif "lastError" in s_item["aiImage"]:
                        s_item["aiImage"].pop("lastError", None)
            self.manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

            if img_res["status"] == "waiting_images":
                msg = (
                    f"已完成 {len(img_res['completed_files'])} 张，待处理 {len(img_res['missing_items'])} 张；"
                    f"详情：{img_res['reason']}"
                )
                self._fail_step(current_step, t_step, msg, paused=True)
                self.state["status"] = "waiting_images"
                self.save_state()
                return self.state

            reused_all_imgs = len(img_res["generated_now"]) == 0
            self._finish_step(
                current_step,
                t_step,
                summary=(
                    f"无需 AI 补图（100% 真实实拍镜头）"
                    if len(pending_items) == 0
                    else (
                        f"全部 {len(img_res['completed_files'])} 张补充图就绪 "
                        f"(本次新生成 {len(img_res['generated_now'])} 张, 复用缓存 {len(img_res['completed_files']) - len(img_res['generated_now'])} 张)"
                    )
                ),
                reused_cache=reused_all_imgs,
            )

            # ==================== Step 4: 多音色/自定义配音与真实时间轴字幕 ====================
            current_step = "4_voiceover_captions"
            t_step = self._begin_step(current_step)
            ensure_public_bgm()
            pub_job_dir = PUBLIC_DIR / self.pub_rel_prefix
            pub_job_dir.mkdir(parents=True, exist_ok=True)

            fps = int(manifest["outputSpec"]["fps"])
            style_spec_mf = manifest.get("styleSpec") or {}
            trans_frames = (
                0
                if style_spec_mf.get("transitionType") == "cut"
                else int(
                    style_spec_mf.get("transitionFrames")
                    if style_spec_mf.get("transitionFrames") is not None
                    else manifest["outputSpec"]["transitionFrames"]
                )
            )
            trans_sec = trans_frames / fps
            pacing = style_spec_mf.get("pacing", "standard")
            from speech_direction import directed_audio_spec
            audio_spec = directed_audio_spec(manifest["audioSpec"], style_spec_mf, manifest.get("speechDirection"))
            shots = manifest["shots"]
            tts_adapter = EdgeYunjianTTSAdapter()

            vo_cache_hits = 0
            vo_generated = 0
            continuous = False
            if (audio_spec.get("ttsProvider") == "edge_tts" and audio_spec.get("eqPreset") == "natural"
                    and len(shots) > 1 and not any(s.get("customVoicePath") for s in shots)):
                from audio_remux import resolve_shot_transition_kind
                overlaps = [0 if resolve_shot_transition_kind(s, i == len(shots)-1, style_spec_mf) == "cut"
                            else trans_frames for i, s in enumerate(shots)]
                from continuous_voice import render_continuous
                fingerprint = sha256_short({
                    "version": "continuous-edge-v1", "voice": audio_spec["ttsVoice"],
                    "rate": audio_spec["ttsRate"], "fps": fps, "transition": overlaps,
                    "lines": [(s["shotId"], s["narrationText"], s.get("highlightKeywords")) for s in shots],
                })
                continuous = not force_shot and all(
                    (s.get("build") or {}).get("audioHash") == fingerprint
                    and (pub_job_dir / f"{s['shotId']}_{fingerprint}_vo.wav").is_file()
                    for s in shots)
                if continuous:
                    vo_cache_hits = len(shots)
                else:
                    self.check_cancelled()
                    continuous = render_continuous(shots, audio_spec, pub_job_dir, self.pub_rel_prefix,
                                                   fps, overlaps, fingerprint)
                    if continuous:
                        vo_generated = len(shots)
                    else:
                        self.log(current_step, "整段语音时间点无法准确匹配，保留同一音色分镜朗读。", "warning")
            for idx, shot in enumerate([] if continuous else shots):
                self.check_cancelled()
                sid = shot["shotId"]
                is_last = idx == len(shots) - 1
                force = force_shot == sid
                prev_build: Dict[str, Any] = shot.get("build") or {}

                custom_vp_str = shot.get("customVoicePath") or ""
                custom_vp = Path(custom_vp_str) if custom_vp_str else None
                custom_sig = (
                    f"{custom_vp.name}:{custom_vp.stat().st_mtime_ns}"
                    if (custom_vp and custom_vp.exists())
                    else ""
                )
                hl_kws = shot.get("highlightKeywords") or []

                hash_payload: Dict[str, Any] = {
                    "v": "hl_v2",
                    "provider": audio_spec.get("ttsProvider") or "edge_tts",
                    "geminiVoice": audio_spec.get("geminiTtsVoice") or "Kore",
                    "ttsVersion": "gemini-performance-v2",
                    "speechStyle": audio_spec.get("speechStyle"),
                    "text": shot["narrationText"],
                    "voice": audio_spec["ttsVoice"],
                    "rate": audio_spec["ttsRate"],
                    "eq": audio_spec["eqPreset"],
                }
                if hl_kws:
                    hash_payload["kws"] = hl_kws
                if custom_sig:
                    hash_payload["customVoice"] = custom_sig

                if audio_spec.get("ttsProvider") == "gemini_flash_lite_tts":
                    from speech_provider import read_tenant_tts_key
                    # Invalidate cached fallback audio when this company's key changes.
                    hash_payload["tenantTtsKeyVersion"] = sha256_short(read_tenant_tts_key(self.tenant_id))
                a_hash = sha256_short(hash_payload)
                vo_rel = f"{self.pub_rel_prefix}/{sid}_vo.wav"
                vo_abs = PUBLIC_DIR / vo_rel

                if not force and prev_build.get("audioHash") == a_hash and vo_abs.exists():
                    vo_dur = float(prev_build["voDurationSec"])
                    captions = prev_build["captions"]
                    vo_cache_hits += 1
                else:
                    vo_dur, captions = tts_adapter.synthesize_and_align(
                        text=shot["narrationText"],
                        out_wav=vo_abs,
                        voice=audio_spec["ttsVoice"],
                        rate=audio_spec["ttsRate"],
                        eq_preset=audio_spec["eqPreset"],
                        ledger=self.ledger,
                        shot_id=sid,
                        highlight_keywords=hl_kws,
                        custom_voice_path=custom_vp if (custom_vp and custom_vp.exists()) else None,
                        audio_spec=audio_spec,
                        tenant_id=self.tenant_id,
                    )
                    outcome = getattr(tts_adapter, "last_outcome", {})
                    shot.setdefault("build", {})["ttsOutcome"] = outcome
                    if outcome.get("fallbackReason"):
                        self.log(current_step, f"{sid}: {outcome['fallbackReason']}；已使用 Edge-TTS 兜底", "warning")
                    vo_generated += 1

                if pacing == "slow":
                    tail_pad = 0.88 if is_last else 0.68
                elif pacing == "fast":
                    tail_pad = 0.45 if is_last else 0.22
                else:
                    tail_pad = 0.65 if is_last else 0.42

                pref_trans_type = style_spec_mf.get("transitionType")
                eff_t_kind = (
                    "cut"
                    if (is_last or pref_trans_type == "cut")
                    else (pref_trans_type if (pref_trans_type and pref_trans_type != "mixed") else shot.get("transitionAfter", "fade"))
                )
                eff_trans_sec = 0.0 if eff_t_kind == "cut" else trans_sec

                shot_sec = vo_dur + tail_pad + eff_trans_sec
                dur_frames = int(math.ceil(shot_sec * fps))

                shot.setdefault("build", {})
                shot["build"]["audioHash"] = a_hash
                shot["build"]["voRelPath"] = vo_rel
                shot["build"]["voDurationSec"] = vo_dur
                shot["build"]["durationFrames"] = dur_frames
                shot["build"]["captions"] = captions

            self.manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
            self._finish_step(
                current_step,
                t_step,
                summary=f"共 {len(shots)} 镜配音与字幕就绪 (命中缓存 {vo_cache_hits} 镜, 新合成 {vo_generated} 镜)",
                reused_cache=(vo_generated == 0),
            )

            # ==================== Step 5: 实拍 avconvert 转码与本地 3D 视差动态处理 ====================
            current_step = "5_visual_prepare"
            t_step = self._begin_step(current_step)
            supp_dir = self.job_dir / "supplements"
            vis_cache_hits = 0
            vis_generated = 0

            for shot in shots:
                self.check_cancelled()
                sid = shot["shotId"]
                force = force_shot == sid
                build = shot["build"]
                dur_frames = int(build["durationFrames"])
                exact_clip_sec = round(dur_frames / fps + 0.15, 3)
                sk = shot["sourceKind"]

                lm_raw = shot.get("localMotion") or {}
                eff_motion_for_hash = lm_raw
                if sk == "ai_image":
                    _eng = style_spec_mf.get("imageMotionEffect") or lm_raw.get("engine") or "depth_3d_parallax"
                    _int = (
                        0.05
                        if _eng == "none"
                        else float(style_spec_mf.get("parallaxIntensity") or lm_raw.get("intensity", 0.42))
                    )
                    eff_motion_for_hash = {**lm_raw, "engine": _eng, "intensity": round(_int, 3)}

                v_hash = sha256_short({
                    "version": "selected-window-v2",
                    "sourceKind": sk,
                    "durFrames": dur_frames,
                    "realAsset": shot.get("realAsset"),
                    "aiImage": shot.get("aiImage"),
                    "localMotion": eff_motion_for_hash,
                })

                media_rel = f"{self.pub_rel_prefix}/{sid}_visual.mp4"
                media_abs = PUBLIC_DIR / media_rel
                before_rel = None
                after_rel = None

                if sk == "before_after_pair":
                    ai_img = shot["aiImage"]
                    b_src = supp_dir / ai_img["beforeFileName"]
                    a_src = supp_dir / ai_img["afterFileName"]
                    before_rel = f"{self.pub_rel_prefix}/{sid}_before.jpg"
                    after_rel = f"{self.pub_rel_prefix}/{sid}_after.jpg"
                    b_abs = PUBLIC_DIR / before_rel
                    a_abs = PUBLIC_DIR / after_rel
                    if not force and build.get("visualHash") == v_hash and b_abs.exists() and a_abs.exists():
                        vis_cache_hits += 1
                    else:
                        fit_and_harmonize_image(b_src, 1080, 1920, color_match="none", out_calibrated_jpg=b_abs)
                        fit_and_harmonize_image(
                            a_src, 1080, 1920, color_match=ai_img.get("colorMatch", "jiangnan_cyan_brick"), out_calibrated_jpg=a_abs
                        )
                        vis_generated += 1
                    media_rel = after_rel
                elif sk == "real_video":
                    ra = shot["realAsset"]
                    avail_dur = float(ra.get("trimDurationSec") or exact_clip_sec)
                    req_rate = float(ra.get("playbackRate", 1.0))
                    eff_rate = round(min(req_rate, max(0.55, avail_dur / max(0.5, exact_clip_sec))), 3)
                    if not force and build.get("visualHash") == v_hash and media_abs.exists():
                        vis_cache_hits += 1
                    else:
                        transcode_real_clip(
                            read_only_path=Path(ra["readOnlyPath"]),
                            out_mp4=media_abs,
                            start_sec=float(ra["trimStartSec"]),
                            target_out_dur_sec=exact_clip_sec,
                            source_duration_sec=avail_dur,
                            playback_rate=eff_rate,
                            is_hdr=bool(ra.get("isHdr", True)),
                            orientation=ra.get("orientation", "portrait"),
                            landscape_mode=ra.get("landscapeMode") or "pan_scan",
                            tenant_id=self.tenant_id,
                        )
                        vis_generated += 1
                elif sk == "ai_image":
                    ai_img = shot["aiImage"]
                    lm = shot.get("localMotion") or {}
                    src_img = supp_dir / ai_img["fileName"]
                    eff_engine = style_spec_mf.get("imageMotionEffect") or lm.get("engine") or "depth_3d_parallax"
                    eff_intensity = (
                        0.05
                        if eff_engine == "none"
                        else float(style_spec_mf.get("parallaxIntensity") or lm.get("intensity", 0.42))
                    )
                    force_regen_hit = bool(force_regenerate_images and ai_img["fileName"] in force_regenerate_images)
                    if not force and not force_regen_hit and build.get("visualHash") == v_hash and media_abs.exists():
                        vis_cache_hits += 1
                    else:
                        render_3d_parallax_clip(
                            src_img_path=src_img,
                            out_mp4=media_abs,
                            duration_sec=exact_clip_sec,
                            fps=fps,
                            camera_move=lm.get("cameraMove", "push_in"),
                            intensity=eff_intensity,
                            color_match=ai_img.get("colorMatch", "jiangnan_cyan_brick"),
                            sunlight_sweep=bool(lm.get("sunlightSweep", True)),
                        )
                        vis_generated += 1

                build["visualHash"] = v_hash
                build["mediaRelPath"] = media_rel
                build["beforeMediaRelPath"] = before_rel
                build["afterMediaRelPath"] = after_rel

            # 确保通用封面底图就绪（若全片均为实拍镜头无 AI 图，则从第 1 镜转码后 SDR 视频抽取清晰关键帧作为封面底图）
            cover_bg_rel = f"{self.pub_rel_prefix}/cover_bg.jpg"
            cover_bg_abs = PUBLIC_DIR / cover_bg_rel
            if vis_generated > 0 or not cover_bg_abs.exists():
                preferred_img = None
                for s in shots:
                    if s["sourceKind"] == "before_after_pair" and s["build"].get("afterMediaRelPath"):
                        preferred_img = PUBLIC_DIR / s["build"]["afterMediaRelPath"]
                        break
                    if s["sourceKind"] == "ai_image":
                        cand = supp_dir / s["aiImage"]["fileName"]
                        if cand.exists():
                            preferred_img = cand
                            break
                if preferred_img and preferred_img.exists():
                    fit_and_harmonize_image(
                        preferred_img, 1080, 1920, color_match="jiangnan_cyan_brick", out_calibrated_jpg=cover_bg_abs
                    )
                elif shots and shots[0]["build"].get("mediaRelPath"):
                    import subprocess as _sp

                    first_mp4 = PUBLIC_DIR / shots[0]["build"]["mediaRelPath"]
                    if first_mp4.exists():
                        cover_bg_abs.parent.mkdir(parents=True, exist_ok=True)
                        _sp.run(
                            [
                                "ffmpeg", "-y", "-ss", "0.8", "-i", str(first_mp4),
                                "-vframes", "1", "-q:v", "2", str(cover_bg_abs),
                            ],
                            check=False,
                            stdout=_sp.DEVNULL,
                            stderr=_sp.DEVNULL,
                        )
            manifest["outputSpec"]["cover"]["bgMediaRelPath"] = cover_bg_rel

            export_global_srt_and_copy(manifest, self.job_dir)
            if vis_generated > 0 or vo_generated > 0:
                manifest["updatedAt"] = datetime.now().isoformat()
                self.manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
                shutil.copy2(self.manifest_path, pub_job_dir / "manifest.json")

            self._finish_step(
                current_step,
                t_step,
                summary=f"共 {len(shots)} 镜画面处理就绪 (命中缓存 {vis_cache_hits} 镜, 新渲染切片 {vis_generated} 镜)",
                reused_cache=(vis_generated == 0),
            )

            # ==================== Step 6: Remotion 合成成片 / FFmpeg 极速音频重混 ====================
            current_step = "6_remotion_render"
            t_step = self._begin_step(current_step)
            composer = RemotionComposerAdapter(ENGINE_ROOT)
            render_sig = self._compute_render_signature(manifest)
            visual_sig = self._compute_visual_render_signature(manifest)
            step6_state = self.state["steps"][current_step]
            prev_sig = step6_state.get("input_signature")
            prev_visual_sig = step6_state.get("visual_signature")

            # 兼容历史已完成任务：若尚无 visual_signature，尝试从上次 Remotion props 反算视觉签名
            if prev_visual_sig is None:
                props_cache = self.job_dir / "cache" / "remotion_props.json"
                if props_cache.exists():
                    try:
                        prev_props = json.loads(props_cache.read_text(encoding="utf-8"))
                        prev_mf = prev_props.get("manifest") if isinstance(prev_props, dict) else None
                        if isinstance(prev_mf, dict) and prev_mf.get("shots"):
                            prev_visual_sig = self._compute_visual_render_signature(prev_mf)
                    except Exception:
                        prev_visual_sig = None

            existing_deliv = manifest.get("deliverables")

            cached_qa = None
            if not force_render and existing_deliv and vo_generated == 0 and vis_generated == 0:
                if prev_sig == render_sig:
                    try:
                        cached_qa = composer.verify_deliverables(existing_deliv, 0.1)
                    except Exception:
                        cached_qa = None

            can_reuse_render = cached_qa is not None
            if can_reuse_render:
                step6_state["visual_signature"] = visual_sig
                self._finish_step(
                    current_step,
                    t_step,
                    summary=f"分镜与包装参数未变更，直接复用已完成成片 ({existing_deliv['videoPath']})",
                    reused_cache=True,
                    signature=render_sig,
                )
            else:
                # 若仅音频参数变更（画面/字幕/封面/风格/时长签名完全一致），优先走 FFmpeg stream copy 极速音频重混
                fast_remux_done = False
                if (
                    not force_render
                    and vis_generated == 0
                    and existing_deliv
                    and existing_deliv.get("videoPath")
                    and prev_visual_sig is not None
                    and prev_visual_sig == visual_sig
                ):
                    existing_mp4 = Path(existing_deliv["videoPath"])
                    compat_ok, compat_reason, _ = check_fast_remux_compatibility(existing_mp4, manifest)
                    if compat_ok:
                        try:
                            remux_info = fast_remux_audio_mp4(existing_mp4, manifest)
                            updated_deliv = dict(existing_deliv)
                            updated_deliv["renderedAt"] = datetime.now().isoformat()
                            updated_deliv["renderMode"] = "ffmpeg_fast_remux"
                            manifest["deliverables"] = updated_deliv
                            self.manifest_path.write_text(
                                json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
                            )
                            step6_state["visual_signature"] = visual_sig
                            step6_state["render_mode"] = "ffmpeg_fast_remux"
                            self._finish_step(
                                current_step,
                                t_step,
                                summary=(
                                    f"FFmpeg 极速音频重混完成 ({remux_info['elapsedSec']}s, "
                                    f"视频轨 copy 零重编码 {remux_info['videoCodec']}/{remux_info['resolution']}, "
                                    f"音频 {remux_info['audioSampleRate']}Hz) -> {updated_deliv['videoPath']}"
                                ),
                                reused_cache=True,
                                signature=render_sig,
                            )
                            fast_remux_done = True
                        except Exception as remux_exc:
                            self.log(
                                current_step,
                                f"FFmpeg 极速音频重混异常，自动回退至 Remotion 管线: {remux_exc}",
                                "warning",
                            )
                    else:
                        self.log(
                            current_step,
                            f"现有成片不满足极速重混条件 ({compat_reason})，自动回退至 Remotion 完整渲染管线",
                            "info",
                        )

                if not fast_remux_done:
                    deliverables = composer.render_all(manifest, self.job_dir)
                    deliverables["renderMode"] = "remotion_full"
                    manifest["deliverables"] = deliverables
                    self.manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
                    step6_state["visual_signature"] = visual_sig
                    step6_state["render_mode"] = "remotion_full"
                    self._finish_step(
                        current_step,
                        t_step,
                        summary=f"Remotion 渲染导出完成 -> {deliverables['videoPath']}",
                        reused_cache=False,
                        signature=render_sig,
                    )

            # ==================== Step 7: 成片质检与最终状态归档 ====================
            current_step = "7_output_verify"
            t_step = self._begin_step(current_step)
            from audio_remux import compute_timeline_schedule
            expected = compute_timeline_schedule(manifest)["totalSec"]
            qa_report = cached_qa or composer.verify_deliverables(manifest["deliverables"], max(0.1, expected - 0.25))
            if abs(qa_report["duration_sec"] - expected) > 0.25:
                raise RuntimeError("成片与编排时长不一致，请重新合成。")
            self.state["qualityReport"] = qa_report
            self._finish_step(
                current_step,
                t_step,
                summary=(
                    f"质检通过：{qa_report['resolution']}, {qa_report['duration_sec']}s, "
                    f"{qa_report['size_mb']}MB, {qa_report['video_codec']}/{qa_report['audio_sample_rate']}Hz"
                ),
                reused_cache=can_reuse_render,
            )

            if (
                self.state["policy"].get("require_final_review")
                and self.state["approvals"].get("final_approved_revision") != rev
            ):
                self.state["status"] = "waiting_final_review"
                self.log("review_gate", f"成片已就绪，等待人工终审 (revision={rev}) -> 执行 approve --stage final 完成归档", "paused")
            else:
                self.state["status"] = "completed"
                self.log("orchestrator", f"任务 {self.job_id} 全流程圆满完成！(累计费用 ¥{self.ledger.spent_cny:.4f})", "completed")

            self.save_state()
            return self.state

        except TaskCancelledError as ce:
            self._fail_step(current_step, t_step, str(ce), paused=True)
            self.state["status"] = "cancelled"
            self.save_state()
            return self.state
        except (BudgetExceededError, DuplicateUnknownCallError) as be:
            self._fail_step(current_step, t_step, str(be), paused=True)
            self.state["status"] = "failed"
            self.save_state()
            raise
        except Exception as exc:
            self._fail_step(current_step, t_step, str(exc), paused=False)
            self.state["status"] = "failed"
            self.save_state()
            raise
