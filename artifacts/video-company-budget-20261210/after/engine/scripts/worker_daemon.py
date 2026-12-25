#!/usr/bin/env python3
"""
NovaSite「AI 云剪」本地/远程 Worker 守护进程（worker_daemon.py）
职责：
1. 通过 Bearer 密钥向 NovaSite `/api/video-worker/claim` 轮询领取排队任务（PostgreSQL 租约锁防并发重入）；
2. 将 NovaSite 下发的企业隔离 ID（tenant_id）、企业核实资料、产品与知识库依据、网页上传原片同步至本地引擎；
3. 后台线程每 12 秒发送心跳与实时 7 步状态/费用账本；若检测到网页端点击「取消」，立即触发本地安全中止；
4. 任务完成后将成片路径、3:4 独立封面、SRT 字幕、发布文案及企业最新视觉素材索引快照回写至 `/api/video-worker/complete`。
"""

from __future__ import annotations

import argparse
import json
import os
import signal
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional

from dotenv import load_dotenv

from catalog_manager import sync_catalog_incremental
from engine_config import ENGINE_ROOT, get_tenant_catalog_path
from orchestrator import TaskCancelledError, VideoWorkflowOrchestrator

load_dotenv(ENGINE_ROOT / ".env")


def _http_post_json(url: str, secret: str, payload: Dict[str, Any], timeout: int = 30) -> Dict[str, Any]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "Authorization": f"Bearer {secret}",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def build_catalog_snapshot(catalog_path: Path) -> Optional[Dict[str, Any]]:
    """将引擎完整 catalog.json 提炼为前端工作台所需的轻量索引摘要"""
    if not catalog_path.exists():
        return None
    try:
        doc = json.loads(catalog_path.read_text(encoding="utf-8"))
        items = []
        for a in doc.get("assets", []):
            if a.get("asset_status") == "missing":
                continue
            meta = a.get("metadata") or {}
            tags = a.get("tags") or {}
            kfs = a.get("keyframes") or []
            w_val = int(meta.get("width") or 0)
            h_val = int(meta.get("height") or 0)
            items.append({
                "asset_id": a.get("asset_id", ""),
                "rel_path": a.get("rel_path", ""),
                "category_dir": a.get("category_dir", "默认分类"),
                "product_type": a.get("product_type", "实拍素材"),
                "usable": bool(a.get("usable", True)),
                "clean_window_sec": a.get("clean_window_sec") or [0.0, float(meta.get("duration_sec") or 3.0)],
                "clean_duration_sec": float(a.get("clean_duration_sec") or meta.get("duration_sec") or 3.0),
                "quality_score": float(a.get("quality_score") or 8.0),
                "orientation": meta.get("orientation") or "portrait",
                "duration_sec": float(meta.get("duration_sec") or 0.0),
                "width": w_val,
                "height": h_val,
                "resolution": f"{w_val}×{h_val}" if (w_val and h_val) else "",
                "size_mb": float(meta.get("size_mb") or 0.0),
                "fps_raw": str(meta.get("fps_raw") or ""),
                "is_hdr": bool(meta.get("is_hdr", False)),
                "keyframe_count": len(kfs),
                "motif_summary": tags.get("motif_summary") or a.get("product_type") or "",
                "camera_motion": tags.get("camera_motion") or (a.get("opencv") or {}).get("camera_motion") or "平稳镜头",
                "color_finish": tags.get("color_finish") or "",
            })
        usable_cnt = sum(1 for x in items if x["usable"])
        return {
            "totalAssets": len(items),
            "usableAssets": usable_cnt,
            "lastSyncedAt": datetime.now().isoformat(),
            "items": items,
        }
    except Exception as exc:
        print(f"[worker] 生成素材快照告警: {exc}", flush=True)
        return None


def probe_video_metrics(video_path: Path) -> Dict[str, Any]:
    """轻量读取成片时长、文件体积与分辨率"""
    if not video_path.exists():
        return {}
    size_mb = round(video_path.stat().st_size / (1024 * 1024), 2)
    out: Dict[str, Any] = {"sizeMb": size_mb}
    try:
        cmd = [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height:format=duration",
            "-of",
            "json",
            str(video_path),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=8, check=False)
        if res.returncode == 0 and res.stdout:
            info = json.loads(res.stdout)
            streams = info.get("streams") or []
            if streams:
                w = streams[0].get("width")
                h = streams[0].get("height")
                if w and h:
                    out["resolution"] = f"{w}×{h}"
            dur = (info.get("format") or {}).get("duration")
            if dur:
                out["durationSec"] = round(float(dur), 2)
    except Exception:
        pass
    return out


class NovaSiteVideoWorker:
    def __init__(self, base_url: str, secret: str, worker_node: Optional[str] = None):
        self.base_url = base_url.rstrip("/")
        self.secret = secret
        self.worker_node = worker_node or f"{socket.gethostname()}-pid{os.getpid()}"

    def process_one(self) -> bool:
        """尝试领取并执行一条排队任务；若领取到任务返回 True，队列空闲返回 False"""
        claim_url = f"{self.base_url}/api/video-worker/claim"
        resp = _http_post_json(
            claim_url,
            self.secret,
            {"workerNode": self.worker_node, "pid": os.getpid()},
        )
        claimed = resp.get("claimed")
        if not claimed:
            return False

        lease_owner = claimed["leaseOwner"]
        project = claimed["project"]
        tenant = claimed["tenant"]
        tenant_settings = claimed.get("tenantSettings") or {}
        merged_facts = claimed.get("mergedVerifiedFacts") or []
        uploaded_paths = claimed.get("uploadedFootagePaths") or []

        project_id = project["id"]
        job_code = project["jobCode"]
        tenant_id = tenant["id"]
        action = project.get("queuedAction") or "run"
        force_shot_id = project.get("forceShotId")

        print(
            f"\n[worker] 已领取任务 project={project_id} job={job_code} tenant={tenant['slug']}(#{tenant_id}) action={action}",
            flush=True,
        )

        orch = VideoWorkflowOrchestrator(job_code, tenant_id=tenant_id)

        # 若网页端已编辑分镜（数据库 revision >= 本地磁盘 revision），以数据库最新分镜为准写入工作区
        db_manifest = project.get("manifest") or {}
        if isinstance(db_manifest, dict) and db_manifest.get("shots"):
            should_sync_mf = True
            if orch.manifest_path.exists():
                try:
                    disk_mf = json.loads(orch.manifest_path.read_text(encoding="utf-8"))
                    if int(db_manifest.get("revision", 1)) < int(disk_mf.get("revision", 1)):
                        should_sync_mf = False
                except Exception:
                    should_sync_mf = True
            if should_sync_mf:
                orch.manifest_path.write_text(
                    json.dumps(db_manifest, ensure_ascii=False, indent=2), encoding="utf-8"
                )

        # 同步人工审核放行记录
        db_wf = project.get("workflowState") or {}
        db_approvals = (db_wf.get("approvals") if isinstance(db_wf, dict) else None) or {}
        if db_approvals.get("storyboard_approved_revision") is not None:
            orch.state["approvals"]["storyboard_approved_revision"] = db_approvals[
                "storyboard_approved_revision"
            ]
        if project.get("approvedRevision") is not None:
            orch.state["approvals"]["final_approved_revision"] = project["approvedRevision"]

        # 仅改风格/换音乐/重渲/重算单镜/重试生图时，不再被“分镜初审门控”拦截，直接直通合成成片
        bypass_storyboard_gate = action in ("remux_audio", "force_render", "retry_images", "regenerate_image") or bool(
            force_shot_id
        )
        effective_require_sb_review = False if bypass_storyboard_gate else bool(project.get("requireStoryboardReview"))

        orch.configure_request(
            topic=project.get("topicPrompt") or "",
            audience=project.get("targetAudience") or "目标行业采购商与终端业主",
            company_slug=tenant.get("slug") or "company",
            company_name=tenant.get("name") or "",
            verified_facts=merged_facts,
            source_dir=tenant_settings.get("sourceDir") or "",
            extra_media_files=uploaded_paths,
            creative_brief=project.get("creativeBrief") or {},
            style_spec=project.get("styleSpec") or {},
            audio_spec=project.get("audioSpec") or {},
            image_ai_config=tenant_settings.get("imageAIConfig") or {},
            max_budget_cny=0.0 if tenant.get("slug") == "dexin-gujian" else 3.0,
            allow_paid_images=bool(project.get("allowPaidImages")),
            require_storyboard_review=effective_require_sb_review,
            require_final_review=bool(project.get("requireFinalReview")),
        )

        stop_hb = threading.Event()

        def _heartbeat_loop() -> None:
            hb_url = f"{self.base_url}/api/video-worker/heartbeat"
            while not stop_hb.wait(12.0):
                try:
                    hb_res = _http_post_json(
                        hb_url,
                        self.secret,
                        {
                            "projectId": project_id,
                            "leaseOwner": lease_owner,
                            "workerNode": self.worker_node,
                            "pid": os.getpid(),
                            "workflowState": orch.state,
                            "spentCny": orch.ledger.spent_cny,
                        },
                    )
                    if not hb_res.get("alive", True):
                        print(f"[worker] 检测到平台租约失效或网页端取消任务 ({job_code})，触发安全中止…", flush=True)
                        orch.cancel()
                        break
                except Exception as hb_exc:
                    print(f"[worker] 心跳上报告警: {hb_exc}", flush=True)

        hb_thread = threading.Thread(target=_heartbeat_loop, daemon=True)
        hb_thread.start()

        final_status = "completed"
        last_error: Optional[str] = None

        try:
            if action == "sync_catalog":
                raw_src = (tenant_settings.get("sourceDir") or "").strip()
                sync_catalog_incremental(
                    source_root=Path(raw_src) if raw_src else None,
                    catalog_path=get_tenant_catalog_path(tenant_id),
                    tenant_id=tenant_id,
                    extra_files=[Path(p) for p in uploaded_paths if p],
                )
                final_status = "completed"
            elif action == "plan_only":
                st = orch.run(replan=True, plan_only=True)
                final_status = st["status"]
            elif action == "replan":
                st = orch.run(replan=True, plan_only=bool(project.get("requireStoryboardReview")))
                final_status = st["status"]
            elif action == "retry_images":
                st = orch.run()
                final_status = st["status"]
            elif action == "regenerate_image":
                regen_files = []
                if force_shot_id and orch.manifest_path.exists():
                    mf_tmp = json.loads(orch.manifest_path.read_text(encoding="utf-8"))
                    for s_it in mf_tmp.get("shots", []):
                        if s_it.get("shotId") == force_shot_id:
                            ai_obj = s_it.get("aiImage") or {}
                            for k in ("beforeFileName", "afterFileName", "fileName"):
                                if ai_obj.get(k) and ai_obj[k] not in regen_files:
                                    regen_files.append(ai_obj[k])
                st = orch.run(force_shot=force_shot_id, force_regenerate_images=regen_files)
                final_status = st["status"]
            elif action == "remux_audio":
                # 仅更新音频/剪辑风格并重合成最终成片：不重扫素材、不重调 Gemini 4 Hydrogen、不重生图片
                st = orch.run()
                final_status = st["status"]
            elif action == "force_render":
                st = orch.run(force_render=True)
                final_status = st["status"]
            else:
                st = orch.run(force_shot=force_shot_id)
                final_status = st["status"]

            if final_status == "failed":
                # 提取最后一个失败步骤的错误信息
                for s_info in orch.state.get("steps", {}).values():
                    if s_info.get("error"):
                        last_error = s_info["error"]
        except TaskCancelledError as ce:
            final_status = "cancelled"
            last_error = str(ce)
        except Exception as exc:
            final_status = "failed"
            last_error = str(exc)
            print(f"[worker] 任务执行异常 ({job_code}): {exc}", flush=True)
        finally:
            stop_hb.set()
            hb_thread.join(timeout=2.0)

        # 汇总产物与最新分镜清单回传至 NovaSite
        final_manifest: Dict[str, Any] = {}
        if orch.manifest_path.exists():
            try:
                final_manifest = json.loads(orch.manifest_path.read_text(encoding="utf-8"))
            except Exception:
                final_manifest = {}

        mf_deliv = final_manifest.get("deliverables") or {}
        existing_deliv = project.get("deliverables") or {}
        deliverables: Dict[str, Any] = dict(existing_deliv)

        video_path_str = mf_deliv.get("videoPath") or ""
        cover_path_str = mf_deliv.get("cover3x4Path") or ""
        srt_path_str = mf_deliv.get("srtPath") or ""
        copy_path_str = mf_deliv.get("copywritingPath") or ""

        if video_path_str and Path(video_path_str).exists():
            deliverables["videoUrl"] = video_path_str
            deliverables.update(probe_video_metrics(Path(video_path_str)))
        if cover_path_str and Path(cover_path_str).exists():
            deliverables["coverUrl"] = cover_path_str
        if mf_deliv.get("renderedAt"):
            deliverables["renderedAt"] = mf_deliv["renderedAt"]

        short_title = (final_manifest.get("topic") or {}).get("shortTitle") or project.get("shortTitle") or ""
        revision = int(final_manifest.get("revision") or project.get("revision") or 1)
        catalog_snapshot = build_catalog_snapshot(orch.catalog_path)

        # 若任务被网页端主动取消，平台状态已变成 cancelled，此时 complete 若返回 409 LEASE_LOST 属正常现象
        complete_url = f"{self.base_url}/api/video-worker/complete"
        try:
            _http_post_json(
                complete_url,
                self.secret,
                {
                    "projectId": project_id,
                    "leaseOwner": lease_owner,
                    "finalStatus": final_status,
                    "shortTitle": short_title,
                    "revision": revision,
                    "manifest": final_manifest if final_manifest else None,
                    "workflowState": orch.state,
                    "deliverables": deliverables,
                    "srtPath": srt_path_str,
                    "copywritingPath": copy_path_str,
                    "spentCny": orch.ledger.spent_cny,
                    "lastError": last_error,
                    "catalogSnapshot": catalog_snapshot,
                },
                timeout=30,
            )
            print(
                f"[worker] 已回写任务结果 job={job_code} status={final_status} rev=v{revision} spent=¥{orch.ledger.spent_cny:.4f}",
                flush=True,
            )
        except urllib.error.HTTPError as he:
            err_body = he.read().decode("utf-8", errors="ignore")
            print(f"[worker] complete 响应状态 {he.code}: {err_body}", flush=True)

        return True

    def serve_forever(self, poll_interval_sec: float = 3.0) -> None:
        stop_event = threading.Event()

        def _handle_stop_signal(signum: int, _frame: Any) -> None:
            print(f"\n[worker] 收到退出信号 ({signum})，正在安全停止…", flush=True)
            stop_event.set()

        signal.signal(signal.SIGTERM, _handle_stop_signal)
        signal.signal(signal.SIGINT, _handle_stop_signal)

        print(
            f"[worker] NovaSite AI 云剪 Worker 已启动 -> 监听 {self.base_url} (节点: {self.worker_node}, PID: {os.getpid()})",
            flush=True,
        )
        while not stop_event.is_set():
            try:
                worked = self.process_one()
                if not worked:
                    stop_event.wait(poll_interval_sec)
            except urllib.error.URLError as ue:
                print(f"[worker] 等待 NovaSite 服务就绪 ({ue.reason})…", flush=True)
                stop_event.wait(max(3.0, poll_interval_sec))
            except KeyboardInterrupt:
                print("\n[worker] 收到退出信号，Worker 已安全停止。", flush=True)
                break
            except Exception as exc:
                print(f"[worker] 轮询循环异常: {exc}", flush=True)
                stop_event.wait(max(3.0, poll_interval_sec))
        print("[worker] Worker 已退出。", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="NovaSite AI 云剪 Worker 守护进程")
    parser.add_argument(
        "--url",
        default=os.getenv("NOVASITE_URL", "http://127.0.0.1:3100"),
        help="NovaSite 服务根地址",
    )
    parser.add_argument(
        "--secret",
        default=os.getenv("VIDEO_WORKER_SECRET", "novasite-local-video-worker-secret-2026"),
        help="Worker 通信密钥",
    )
    parser.add_argument("--node", default=None, help="自定义节点标识")
    parser.add_argument("--once", action="store_true", help="仅检查并处理一条排队任务后立即退出")
    parser.add_argument("--interval", type=float, default=2.5, help="空闲轮询间隔秒数")
    args = parser.parse_args()

    worker = NovaSiteVideoWorker(base_url=args.url, secret=args.secret, worker_node=args.node)
    if args.once:
        worked = worker.process_one()
        if not worked:
            print("[worker] 当前队列无待执行任务。", flush=True)
        return
    worker.serve_forever(poll_interval_sec=args.interval)


if __name__ == "__main__":
    main()
