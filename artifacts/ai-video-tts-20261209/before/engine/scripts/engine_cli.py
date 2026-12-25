#!/usr/bin/env python3
"""
novasite-video-engine 统一命令行入口（engine_cli.py）
主打总控命令：
  run       -> 一条命令自动跑完（增量同步素材库 -> 编导 -> 三级生图 -> 配音字幕 -> 转码视差 -> Remotion合成 -> 质检）
  resume    -> 从暂停（waiting_images / 审核节点）或失败步骤原地继续执行，绝不重做已完成内容
  status    -> 查看任务各步骤状态、耗时、缓存命中与 AI 调用费用账本
  approve   -> 通过人工审核节点（--stage storyboard | final）并可自动续跑
  cancel    -> 安全取消任务
  edit-shot -> 单镜头局部修改（改口播或换实拍镜头），修改后执行 run/resume 自动只重算受影响部分
  scan      -> 单独触发实拍目录毫秒级增量索引检查（默认无需手动跑，run 已自动包含）
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from catalog_manager import sync_catalog_incremental
from engine_config import (
    ENGINE_ROOT,
    get_job_workspace_dir,
    get_tenant_catalog_path,
)
from orchestrator import VideoWorkflowOrchestrator

PY_BIN = Path(sys.executable)


def _print_status_summary(state: dict) -> None:
    print("\n================ 任务调度状态总览 ================")
    print(f"任务 ID   : {state['job_id']}")
    print(f"当前状态  : {state['status']}")
    cost = state.get("cost_summary") or {}
    print(
        f"费用账本  : 已花费 ¥{cost.get('spent_cny', 0.0):.4f} / 预算上限 ¥{cost.get('max_budget_cny', 0.0):.2f} "
        f"(累计调用记录 {cost.get('total_calls', 0)} 条)"
    )
    print("步骤明细  :")
    for key, info in state.get("steps", {}).items():
        cache_tag = " [复用缓存]" if info.get("reused_cache") else ""
        print(
            f"  - {key:<22} | {info['status']:<10} | {info.get('duration_sec', 0.0):>6.2f}s{cache_tag} | {info.get('summary') or info.get('error') or ''}"
        )
    print("==================================================\n")


def cmd_run(args: argparse.Namespace) -> None:
    orch = VideoWorkflowOrchestrator(args.job, tenant_id=args.tenant_id)
    orch.configure_request(
        topic=args.topic,
        audience=args.audience,
        company_name=args.company,
        source_dir=args.source,
        script_json=args.script_json,
        max_budget_cny=args.max_budget,
        allow_paid_images=True if args.allow_paid_images else None,
        require_storyboard_review=True if args.review_storyboard else None,
        require_final_review=True if args.review_final else None,
        clear_unknown_holds=args.clear_hold,
    )
    st = orch.run(
        replan=args.replan,
        force_shot=args.force_shot,
        force_render=args.force_render,
        simulate_hf_exhausted=args.simulate_hf_exhausted,
    )
    _print_status_summary(st)


def cmd_resume(args: argparse.Namespace) -> None:
    orch = VideoWorkflowOrchestrator(args.job, tenant_id=args.tenant_id)
    orch.configure_request(
        max_budget_cny=args.max_budget,
        allow_paid_images=True if args.allow_paid_images else None,
        clear_unknown_holds=args.clear_hold,
    )
    st = orch.run()
    _print_status_summary(st)


def cmd_status(args: argparse.Namespace) -> None:
    orch = VideoWorkflowOrchestrator(args.job, tenant_id=args.tenant_id)
    _print_status_summary(orch.state)
    if args.json:
        print(json.dumps(orch.state, ensure_ascii=False, indent=2))


def cmd_approve(args: argparse.Namespace) -> None:
    orch = VideoWorkflowOrchestrator(args.job, tenant_id=args.tenant_id)
    orch.approve_stage(args.stage)
    if not args.no_resume:
        st = orch.run()
        _print_status_summary(st)


def cmd_cancel(args: argparse.Namespace) -> None:
    orch = VideoWorkflowOrchestrator(args.job, tenant_id=args.tenant_id)
    orch.cancel()
    _print_status_summary(orch.state)


def cmd_scan(args: argparse.Namespace) -> None:
    cat_path = get_tenant_catalog_path(args.tenant_id)
    src_p = Path(args.source) if args.source else None
    if args.reset and src_p:
        subprocess.run([str(PY_BIN), str(ENGINE_ROOT / "scripts" / "build_catalog.py"), "--source", str(src_p), "--reset"], check=True)
    else:
        res = sync_catalog_incremental(src_p, cat_path, dry_run=args.dry_run, tenant_id=args.tenant_id)
        print(json.dumps(res, ensure_ascii=False, indent=2))


def cmd_edit_shot(args: argparse.Namespace) -> None:
    job_dir = get_job_workspace_dir(args.job, tenant_id=args.tenant_id)
    cat_path = get_tenant_catalog_path(args.tenant_id)
    manifest_path = job_dir / "manifest.json"
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    target = next((s for s in manifest["shots"] if s["shotId"] == args.shot), None)
    if not target:
        raise ValueError(f"未找到分镜: {args.shot}")

    if args.text:
        target["narrationText"] = args.text
    if args.asset_id:
        with open(cat_path, "r", encoding="utf-8") as cf:
            cat = json.load(cf)
        cmap = {a["asset_id"]: a for a in cat.get("assets", [])}
        if args.asset_id not in cmap:
            raise ValueError(f"素材库中不存在 asset_id={args.asset_id}")
        chosen = cmap[args.asset_id]
        c_start, c_end = chosen["clean_window_sec"]
        target["sourceKind"] = "real_video"
        target["realAsset"] = {
            "assetId": args.asset_id,
            "readOnlyPath": chosen["read_only_path"],
            "trimStartSec": args.start_sec if args.start_sec is not None else c_start,
            "trimDurationSec": round(max(1.5, c_end - c_start), 2),
            "playbackRate": 1.0,
            "isHdr": chosen["metadata"]["is_hdr"],
            "orientation": chosen["metadata"]["orientation"],
        }
    elif args.start_sec is not None and target.get("realAsset"):
        target["realAsset"]["trimStartSec"] = args.start_sec

    manifest["revision"] = int(manifest.get("revision", 1)) + 1
    manifest["updatedAt"] = datetime.now().isoformat()
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"已局部更新 {args.shot} (revision={manifest['revision']})，执行 `npm run engine -- run --job {args.job}` 将仅增量重算改动项。")


# 保留底层独立子命令兼容旧脚本调用
def cmd_plan_legacy(args: argparse.Namespace) -> None:
    cmd = [
        str(PY_BIN), str(ENGINE_ROOT / "scripts" / "planner.py"),
        "--job", args.job, "--topic", args.topic, "--audience", args.audience, "--company", args.company,
    ]
    if args.script_json:
        cmd.extend(["--script-json", args.script_json])
    subprocess.run(cmd, check=True)


def cmd_generate_images_legacy(args: argparse.Namespace) -> None:
    cmd = [str(PY_BIN), str(ENGINE_ROOT / "scripts" / "image_gen.py"), "--job", args.job]
    if args.force:
        cmd.append("--force")
    subprocess.run(cmd, check=True)


def cmd_prepare_legacy(args: argparse.Namespace) -> None:
    cmd = [str(PY_BIN), str(ENGINE_ROOT / "scripts" / "prepare_job.py"), "--job", args.job]
    if args.force_shot:
        cmd.extend(["--force-shot", args.force_shot])
    subprocess.run(cmd, check=True)


def cmd_render_legacy(args: argparse.Namespace) -> None:
    orch = VideoWorkflowOrchestrator(args.job)
    st = orch.run(force_render=True)
    _print_status_summary(st)


def cmd_worker(args: argparse.Namespace) -> None:
    cmd = [str(PY_BIN), str(ENGINE_ROOT / "scripts" / "worker_daemon.py"), "--url", args.url]
    if args.once:
        cmd.append("--once")
    subprocess.run(cmd, check=True)


def main() -> None:
    p = argparse.ArgumentParser(prog="novasite-video-engine")
    sub = p.add_subparsers(dest="cmd", required=True)

    # 1. 统一总调度入口 run
    p_run = sub.add_parser("run", help="一条命令自动执行从素材同步到成片导出的完整工作流")
    p_run.add_argument("--job", required=True, help="任务 ID")
    p_run.add_argument("--tenant-id", help="企业租户 ID（用于多企业物理隔离）")
    p_run.add_argument("--topic", help="视频选题（首次创建时必填，续跑已完成或暂停任务可省略）")
    p_run.add_argument("--audience", help="目标受众")
    p_run.add_argument("--company", help="企业名")
    p_run.add_argument("--source", help="只读实拍素材目录")
    p_run.add_argument("--script-json", help="可选：导入现成策划 JSON")
    p_run.add_argument("--max-budget", type=float, help="单任务付费上限（元）")
    p_run.add_argument("--allow-paid-images", action="store_true", help="显式授权开启国内商业备用生图通道")
    p_run.add_argument("--review-storyboard", action="store_true", help="分镜生成后暂停等待人工审核")
    p_run.add_argument("--review-final", action="store_true", help="成片导出后标记等待人工终审")
    p_run.add_argument("--replan", action="store_true", help="强制重新策划脚本")
    p_run.add_argument("--force-shot", help="强制重做指定分镜 ID")
    p_run.add_argument("--force-render", action="store_true", help="强制重新合成最终视频")
    p_run.add_argument("--clear-hold", action="store_true", help="人工确认解除未知计费阻断")
    p_run.add_argument("--simulate-hf-exhausted", action="store_true", help=argparse.SUPPRESS)
    p_run.set_defaults(func=cmd_run)

    # 2. 断点续跑入口 resume
    p_res = sub.add_parser("resume", help="在补充图片或额度恢复后，从中断位置一键继续")
    p_res.add_argument("--job", required=True)
    p_res.add_argument("--tenant-id", help="企业租户 ID")
    p_res.add_argument("--max-budget", type=float)
    p_res.add_argument("--allow-paid-images", action="store_true")
    p_res.add_argument("--clear-hold", action="store_true")
    p_res.set_defaults(func=cmd_resume)

    # 3. 状态与账本查看 status
    p_st = sub.add_parser("status", help="查看任务步骤状态与费用账本")
    p_st.add_argument("--job", required=True)
    p_st.add_argument("--tenant-id", help="企业租户 ID")
    p_st.add_argument("--json", action="store_true")
    p_st.set_defaults(func=cmd_status)

    # 4. 人工审核放行 approve
    p_app = sub.add_parser("approve", help="审核放行分镜或成片节点")
    p_app.add_argument("--job", required=True)
    p_app.add_argument("--tenant-id", help="企业租户 ID")
    p_app.add_argument("--stage", required=True, choices=["storyboard", "final"])
    p_app.add_argument("--no-resume", action="store_true")
    p_app.set_defaults(func=cmd_approve)

    # 5. 任务取消 cancel
    p_can = sub.add_parser("cancel", help="安全取消任务")
    p_can.add_argument("--job", required=True)
    p_can.add_argument("--tenant-id", help="企业租户 ID")
    p_can.set_defaults(func=cmd_cancel)

    # 6. 单分镜编辑 edit-shot
    p_edit = sub.add_parser("edit-shot")
    p_edit.add_argument("--job", required=True)
    p_edit.add_argument("--tenant-id", help="企业租户 ID")
    p_edit.add_argument("--shot", required=True)
    p_edit.add_argument("--text")
    p_edit.add_argument("--asset-id")
    p_edit.add_argument("--start-sec", type=float)
    p_edit.set_defaults(func=cmd_edit_shot)

    # 7. 增量扫描与底层兼容入口
    p_scan = sub.add_parser("scan")
    p_scan.add_argument("--source", default=os.getenv("BRICK_SOURCE_READONLY", ""))
    p_scan.add_argument("--tenant-id", help="企业租户 ID")
    p_scan.add_argument("--reset", action="store_true")
    p_scan.add_argument("--dry-run", action="store_true")
    p_scan.set_defaults(func=cmd_scan)

    p_plan = sub.add_parser("plan")
    p_plan.add_argument("--job", required=True)
    p_plan.add_argument("--topic", required=True)
    p_plan.add_argument("--audience", default="别墅业主、精品民宿主、庭院美学爱好者")
    p_plan.add_argument("--company", default="德信古建")
    p_plan.add_argument("--script-json")
    p_plan.set_defaults(func=cmd_plan_legacy)

    p_img = sub.add_parser("generate-images")
    p_img.add_argument("--job", required=True)
    p_img.add_argument("--force", action="store_true")
    p_img.set_defaults(func=cmd_generate_images_legacy)

    p_prep = sub.add_parser("prepare")
    p_prep.add_argument("--job", required=True)
    p_prep.add_argument("--force-shot")
    p_prep.set_defaults(func=cmd_prepare_legacy)

    p_ren = sub.add_parser("render")
    p_ren.add_argument("--job", required=True)
    p_ren.set_defaults(func=cmd_render_legacy)

    p_wrk = sub.add_parser("worker", help="启动连接 NovaSite 的 AI 云剪守护进程")
    p_wrk.add_argument("--url", default=os.getenv("NOVASITE_URL", "http://127.0.0.1:3100"))
    p_wrk.add_argument("--once", action="store_true", help="领取并处理一条排队任务后退出")
    p_wrk.set_defaults(func=cmd_worker)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
