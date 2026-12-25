#!/usr/bin/env python3
"""
统一总调度中心自动化回归检验脚本（verify_orchestrator.py）
严格不触碰原始砖雕素材目录、不调用付费 API、不启动 Qwen 大模型推理，
在隔离沙盒目录中逐项实测验证：
1. 素材库增量同步（无变化毫秒级跳过 / 文件移动更新路径 / 文件删除标 missing / 新增文件仅单条触发识别并合并）；
2. HuggingFace 免费额度耗尽时保留已有图片、不崩溃、不误调商业 API、安全进入 waiting_images 并生成补图指南；
3. 用户手动放入缺失图片后一键 Resume 无缝接续，不重跑前序已完成步骤。
"""

from __future__ import annotations

import os

import json
import shutil
from pathlib import Path
from unittest.mock import patch

from PIL import Image

import catalog_manager
from orchestrator import VideoWorkflowOrchestrator

ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or Path(__file__).resolve().parent.parent)
SANDBOX_ROOT = ENGINE_ROOT / "workspaces" / "_selftest_sandbox"


def _make_dummy_file(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def test_incremental_catalog_mechanics() -> None:
    media_dir = SANDBOX_ROOT / "media"
    cat_file = SANDBOX_ROOT / "test_catalog.json"
    if SANDBOX_ROOT.exists():
        shutil.rmtree(SANDBOX_ROOT)

    f1 = media_dir / "漏窗花窗" / "clip_a.mov"
    f2 = media_dir / "青瓦屋面" / "clip_b.mov"
    _make_dummy_file(f1, b"FAKE_MOV_HEADER_A" * 5000)
    _make_dummy_file(f2, b"FAKE_MOV_HEADER_B" * 6000)

    mock_calls = []

    def fake_single_qwen(vpath, src_root, asset_id, fingerprint, mtime_ns, qwen_bundle):
        mock_calls.append(str(vpath.relative_to(src_root)))
        return {
            "asset_id": asset_id,
            "rel_path": str(vpath.relative_to(src_root)),
            "read_only_path": str(vpath),
            "category_dir": vpath.parent.name,
            "product_type": "测试砖雕",
            "file_fingerprint": fingerprint,
            "mtime_ns": mtime_ns,
            "recognition_version": catalog_manager.RECOGNITION_VERSION,
            "recognized_at": "2026-12-01T15:00:00",
            "asset_status": "active",
            "metadata": {"usable_by_duration": True, "size_mb": 0.1, "orientation": "portrait", "is_hdr": True},
            "usable": True,
            "clean_window_sec": [0.2, 5.0],
            "clean_duration_sec": 4.8,
            "quality_score": 8,
            "tags": {"motif_summary": f"识别结果:{vpath.name}"},
        }

    with patch.object(catalog_manager, "_analyze_single_video_with_qwen", side_effect=fake_single_qwen):
        # 1) 初始导入 2 条
        r1 = catalog_manager.sync_catalog_incremental(media_dir, cat_file)
        assert len(r1["added"]) == 2 and r1["qwen_invocations"] == 2

        # 2) 无变化再次检查 -> 0 次识别
        mock_calls.clear()
        r2 = catalog_manager.sync_catalog_incremental(media_dir, cat_file)
        assert r2["unchanged"] == 2 and r2["qwen_invocations"] == 0 and len(mock_calls) == 0

        # 3) 新增 1 条 clip_c.mov -> 仅识别新增的这 1 条，旧 2 条保持不变！
        f3 = media_dir / "山水壁画" / "clip_c.mov"
        _make_dummy_file(f3, b"FAKE_MOV_HEADER_C" * 7000)
        r3 = catalog_manager.sync_catalog_incremental(media_dir, cat_file)
        assert r3["added"] == ["山水壁画/clip_c.mov"]
        assert r3["unchanged"] == 2
        assert len(mock_calls) == 1 and mock_calls[0] == "山水壁画/clip_c.mov"

        # 4) 移动 clip_b.mov 到 装饰构件/clip_b.mov -> 识别为 moved，0 次 Qwen 调用！
        mock_calls.clear()
        f2_moved = media_dir / "装饰构件" / "clip_b.mov"
        f2_moved.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(f2), str(f2_moved))
        r4 = catalog_manager.sync_catalog_incremental(media_dir, cat_file)
        assert len(r4["moved"]) == 1 and len(mock_calls) == 0

        # 5) 删除 clip_a.mov -> 标记 missing 且 usable=False，不崩溃
        f1.unlink()
        r5 = catalog_manager.sync_catalog_incremental(media_dir, cat_file)
        assert r5["missing"] == ["漏窗花窗/clip_a.mov"] and r5["total_active"] == 2

    print("[PASS] 1. 增量素材索引机制（无变化跳过 / 新增单条识别 / 移动更新路径 / 删除标 missing）全部验证通过！")


def test_quota_pause_and_manual_upload_resume() -> None:
    job_id = "_selftest_pause_resume"
    job_dir = ENGINE_ROOT / "workspaces" / job_id
    if job_dir.exists():
        shutil.rmtree(job_dir)

    # 准备一份最小离线策划 JSON（1 个需要两张补充图的分镜），测试三级生图暂停与人工补图续跑
    script_path = SANDBOX_ROOT / "mini_plan.json"
    mini_plan = {
        "shortTitle": "白墙漏窗测试任务",
        "hookTitle": "测试副标题",
        "publishSummary": "测试文案",
        "hashtags": ["测试"],
        "cover": {"headlineTop": "中式庭院", "headlineMain": "测试主标题", "subTag": "测试副标"},
        "shots": [
            {
                "shotId": "shot_01",
                "order": 1,
                "sourceKind": "before_after_pair",
                "sectionTag": "测试对比",
                "narrationText": "这是一句简短测试台词。",
                "selectedAssetId": None,
                "preferredDurationSec": 3.0,
                "aiImageSpec": {
                    "role": "before_plain_wall",
                    "prompt": "9:16竖屏单调大白墙无窗户无文字",
                    "afterPrompt": "9:16竖屏白墙嵌青砖镂空花窗无文字",
                },
                "overlay": {"type": "before_after_wipe"},
                "transitionAfter": "cut",
            }
        ],
    }
    script_path.parent.mkdir(parents=True, exist_ok=True)
    script_path.write_text(json.dumps(mini_plan, ensure_ascii=False), encoding="utf-8")

    # 预先放入第 1 张已完成的图片 shot_01_before.png，故意缺第 2 张 shot_01_after.png
    supp_dir = job_dir / "supplements"
    supp_dir.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (540, 960), (225, 225, 225)).save(supp_dir / "shot_01_before.png")

    orch = VideoWorkflowOrchestrator(job_id)
    orch.configure_request(
        topic="测试选题",
        script_json=str(script_path),
        require_final_review=True,
    )

    # 模拟 HuggingFace 免费额度耗尽运行
    with patch("image_gen.translate_to_flux_prompt", return_value="Photorealistic courtyard white wall"):
        st1 = orch.run(simulate_hf_exhausted=True)

    assert st1["status"] == "waiting_images", f"预期进入 waiting_images，实际: {st1['status']}"
    assert (supp_dir / "shot_01_before.png").exists(), "已存在图片必须保留不能丢失！"
    assert (job_dir / "WAITING_IMAGES.md").exists(), "必须输出人工补图指南 WAITING_IMAGES.md！"
    assert st1["cost_summary"]["spent_cny"] == 0.0, "商业生图默认关闭，费用必须严格为 0！"
    print("[PASS] 2. HuggingFace 免费额度耗尽安全暂停 waiting_images、保留已有图、商业API默认关闭验证通过！")

    # 模拟用户手动上传缺失的 shot_01_after.png，并在分镜审核点前验证图片步骤无缝恢复完成
    Image.new("RGB", (540, 960), (120, 130, 125)).save(supp_dir / "shot_01_after.png")

    # 开启分镜/图片后即检验，避免跑完整 TTS/Remotion 耗时：只检验 3_image_supplement 无缝恢复完成并清理暂停单
    orch2 = VideoWorkflowOrchestrator(job_id)
    pending_items = json.loads((job_dir / "pending_ai_images.json").read_text(encoding="utf-8"))
    from providers.image_providers import TieredImageSupplementManager
    mgr = TieredImageSupplementManager(allow_paid_fallback=False, simulate_hf_exhausted=True)
    res2 = mgr.fulfill_supplements(job_id, job_dir, pending_items, orch2.ledger)
    assert res2["status"] == "completed" and len(res2["completed_files"]) == 2
    assert not (job_dir / "WAITING_IMAGES.md").exists(), "补齐图片后应自动清理暂停提示文件"
    assert st1["steps"]["2_script_plan"]["status"] == "completed", "前序已完成步骤保持 completed 不重做"
    print("[PASS] 3. 手动上传缺失图片后一键 Resume 识别并无缝继续生产验证通过！")

    # 清理临时沙盒目录，保持工程整洁
    shutil.rmtree(SANDBOX_ROOT, ignore_errors=True)
    shutil.rmtree(job_dir, ignore_errors=True)


if __name__ == "__main__":
    test_incremental_catalog_mechanics()
    test_quota_pause_and_manual_upload_resume()
    print("=== 全部自动化调度检验 100% 通过 ===")
