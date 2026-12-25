#!/usr/bin/env python3
"""
NovaSite AI 云剪 — 网络实景素材检索与无水印导入工具（net_media_collector.py）
职责：
1. search 模式：按关键词检索抖音（复用本地 DouK-Downloader 已授权 Cookie）或 B站（免登录 yt-dlp）候选视频，
   返回标题、时长、封面图、来源平台与下载地址元数据，供用户在 NovaSite 后台人工筛选；
2. import 模式：将用户人工勾选的视频（或直接粘贴的抖音/B站链接）无水印下载到当前企业私有隔离目录，
   自动规范化为纯净无音轨 H.264 MP4（最长截前 18 秒避免超大原片占满磁盘），并抽取首帧缩略图。
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

ENGINE_ROOT = Path(__file__).resolve().parent.parent
TOOLS_ROOT = ENGINE_ROOT.parent / "tools"
DY_TOOL_DIR = TOOLS_ROOT / "TikTokDownloader"
DY_PYTHON = DY_TOOL_DIR / ".venv" / "bin" / "python"


def safe_slug(text: str, max_len: int = 22) -> str:
    s = re.sub(r"[#＃@].*?(?=\s|$)", "", text or "")
    s = re.sub(r"[^\w\u4e00-\u9fa5]+", "", s).strip()
    return s[:max_len] or "素材"


def search_bilibili(keyword: str, limit: int = 8) -> Dict[str, Any]:
    """通过 yt-dlp 免登录检索 B站公开视频候选列表"""
    n = max(1, min(int(limit), 12))
    cmd = [
        "yt-dlp",
        f"bilisearch{n}:{keyword}",
        "--dump-json",
        "--skip-download",
        "--no-warnings",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=45, check=False)
    items: List[Dict[str, Any]] = []
    seen = set()
    for line in (res.stdout or "").splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            obj = json.loads(line)
        except Exception:
            continue
        vid = str(obj.get("id") or "").split("_p")[0]
        if not vid or vid in seen:
            continue
        dur = float(obj.get("duration") or 0)
        if dur < 5 or dur > 1800:
            continue
        seen.add(vid)
        items.append({
            "platform": "bilibili",
            "id": vid,
            "title": str(obj.get("title") or "").strip()[:80],
            "durationSec": round(dur, 1),
            "coverUrl": str(obj.get("thumbnail") or ""),
            "pageUrl": f"https://www.bilibili.com/video/{vid}",
            "downloadUrls": [f"https://www.bilibili.com/video/{vid}"],
            "author": str(obj.get("uploader") or ""),
        })
        if len(items) >= n:
            break
    return {"ok": True, "platform": "bilibili", "items": items}


def search_douyin(keyword: str, limit: int = 8) -> Dict[str, Any]:
    """调用本地已安装的 DouK-Downloader 检索抖音候选视频（复用本地扫码授权 Cookie）"""
    if not DY_PYTHON.exists():
        return {
            "ok": False,
            "platform": "douyin",
            "needLogin": True,
            "message": "本机尚未安装 DouK-Downloader 工具环境。",
            "items": [],
        }

    settings_file = DY_TOOL_DIR / "Volume" / "settings.json"
    if not settings_file.exists():
        return {
            "ok": False,
            "platform": "douyin",
            "needLogin": True,
            "message": "尚未配置抖音登录态，请先扫码登录抖音后再搜索。",
            "items": [],
        }
    try:
        cfg = json.loads(settings_file.read_text(encoding="utf-8"))
        if not str(cfg.get("cookie") or "").strip():
            return {
                "ok": False,
                "platform": "douyin",
                "needLogin": True,
                "message": "抖音登录态为空，请先完成扫码登录后再搜索。",
                "items": [],
            }
    except Exception:
        pass

    n = max(1, min(int(limit), 12))
    py_snippet = r"""
import asyncio, json, sys
from src.application import TikTokDownloader
from src.interface import Search
from src.record import BaseLogger

kw = sys.argv[1]
limit = int(sys.argv[2])

async def run():
    async with TikTokDownloader() as app:
        app.logger = BaseLogger
        await app.check_settings(False)
        s = Search(app.parameter, keyword=kw, channel=1, pages=1, count=max(limit + 5, 12))
        raw_list = await s.run()
        out = []
        seen = set()
        if isinstance(raw_list, list):
            for it in raw_list:
                aweme = it.get("aweme_info") or it
                if not isinstance(aweme, dict):
                    continue
                vid = str(aweme.get("aweme_id") or "")
                if not vid or vid in seen:
                    continue
                video = aweme.get("video") or {}
                dur_ms = int(video.get("duration") or 0)
                if dur_ms < 5000:
                    continue
                urls = [u for u in ((video.get("play_addr") or {}).get("url_list") or []) if isinstance(u, str) and u.startswith("http")]
                if not urls:
                    continue
                cover_list = ((video.get("cover") or {}).get("url_list") or [])
                seen.add(vid)
                out.append({
                    "platform": "douyin",
                    "id": vid,
                    "title": str(aweme.get("desc") or "").replace("\n", " ").strip()[:80],
                    "durationSec": round(dur_ms / 1000.0, 1),
                    "coverUrl": cover_list[0] if cover_list else "",
                    "pageUrl": f"https://www.douyin.com/video/{vid}",
                    "downloadUrls": urls[:3],
                    "author": str((aweme.get("author") or {}).get("nickname") or ""),
                })
                if len(out) >= limit:
                    break
        print("__JSON_RESULT__" + json.dumps({"ok": True, "platform": "douyin", "items": out}, ensure_ascii=False))

asyncio.run(run())
"""
    res = subprocess.run(
        [str(DY_PYTHON), "-c", py_snippet, keyword, str(n)],
        cwd=str(DY_TOOL_DIR),
        capture_output=True,
        text=True,
        timeout=50,
        check=False,
    )
    for line in (res.stdout or "").splitlines():
        if line.startswith("__JSON_RESULT__"):
            data = json.loads(line[len("__JSON_RESULT__"):])
            if not data.get("items"):
                data["message"] = "未检索到匹配的抖音视频（若多次为空，可能是抖音登录态已过期，请重新扫码）。"
            return data

    err_tail = ((res.stderr or "") + "\n" + (res.stdout or "")).strip()[-240:]
    return {
        "ok": False,
        "platform": "douyin",
        "needLogin": True,
        "message": f"抖音检索失败（可能登录态过期或触发风控）：{err_tail}",
        "items": [],
    }


def _normalize_and_thumb(raw_mp4: Path, out_mp4: Path, thumb_jpg: Path, max_sec: int = 20) -> None:
    """统一转为无音轨、H.264 兼容性最佳的纯净 MP4 并抽取首帧缩略图"""
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    thumb_jpg.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(raw_mp4),
            "-t", str(max_sec),
            "-an",
            "-c:v", "libx264", "-crf", "20", "-preset", "fast",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            str(out_mp4),
        ],
        check=True,
        timeout=90,
    )
    for seek in ("1.5", "0"):
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-ss", seek, "-i", str(out_mp4),
                "-vframes", "1", "-vf", "scale=480:-2", "-q:v", "4",
                str(thumb_jpg),
            ],
            check=False,
            timeout=15,
        )
        if thumb_jpg.exists() and thumb_jpg.stat().st_size > 512:
            break


def import_video_to_tenant(
    platform: str,
    target_dir: Path,
    title: str,
    video_id: str,
    download_urls: List[str],
    page_url: str = "",
    max_sec: int = 20,
) -> Dict[str, Any]:
    """将单条网络视频无水印下载到指定企业私有目录并生成首帧缩略图"""
    target_dir.mkdir(parents=True, exist_ok=True)
    thumbs_dir = target_dir / ".thumbs"
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    prefix = "net_dy" if platform == "douyin" else "net_bili" if platform == "bilibili" else "net_web"
    ts = int(time.time() * 1000)
    short_id = re.sub(r"[^a-zA-Z0-9]", "", video_id)[-8:] or str(ts)[-6:]
    final_name = f"{prefix}_{ts}_{safe_slug(title)}_{short_id}.mp4"
    final_mp4 = target_dir / final_name
    raw_mp4 = target_dir / f".raw_{ts}_{short_id}.mp4"
    thumb_jpg = thumbs_dir / f"{final_name}.jpg"

    try:
        if platform == "douyin" and download_urls:
            # 复用 DouK-Downloader 虚拟环境中的 curl_cffi 直接拉取无水印视频流
            dl_snippet = r"""
import json, sys
from pathlib import Path
from curl_cffi import requests as creq

urls = json.loads(sys.argv[1])
out_path = Path(sys.argv[2])
settings_path = Path(sys.argv[3])
cookie = ""
if settings_path.exists():
    try:
        cookie = json.loads(settings_path.read_text(encoding="utf-8")).get("cookie", "")
    except Exception:
        cookie = ""
headers = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Referer": "https://www.douyin.com/",
    "Cookie": cookie,
}
for u in urls:
    try:
        r = creq.get(u, headers=headers, timeout=45, impersonate="chrome")
        if r.status_code == 200 and len(r.content) > 80000:
            out_path.write_bytes(r.content)
            print("DL_OK")
            sys.exit(0)
    except Exception:
        continue
sys.exit(1)
"""
            r = subprocess.run(
                [
                    str(DY_PYTHON),
                    "-c",
                    dl_snippet,
                    json.dumps(download_urls),
                    str(raw_mp4),
                    str(DY_TOOL_DIR / "Volume" / "settings.json"),
                ],
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
            if r.returncode != 0 or not raw_mp4.exists():
                raise RuntimeError("抖音无水印视频流下载失败（链接可能已失效，请重新搜索）")
        else:
            src_url = page_url or (download_urls[0] if download_urls else "")
            if not src_url:
                raise RuntimeError("缺少有效的视频链接地址")
            r = subprocess.run(
                [
                    "yt-dlp",
                    "--no-playlist",
                    "-f",
                    "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080]/best",
                    "--merge-output-format",
                    "mp4",
                    "-o",
                    str(raw_mp4),
                    src_url,
                ],
                capture_output=True,
                text=True,
                timeout=120,
                check=False,
            )
            if r.returncode != 0 or not raw_mp4.exists():
                raise RuntimeError(f"视频下载失败: {r.stderr.strip()[-200:]}")

        _normalize_and_thumb(raw_mp4, final_mp4, thumb_jpg, max_sec=max_sec)
        size_mb = round(final_mp4.stat().st_size / (1024 * 1024), 2)
        return {
            "ok": True,
            "fileName": final_name,
            "path": str(final_mp4),
            "sizeMb": size_mb,
            "hasThumbnail": thumb_jpg.exists(),
        }
    finally:
        raw_mp4.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="NovaSite 网络实景素材检索与导入工具")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_search = sub.add_parser("search")
    p_search.add_argument("--platform", choices=["douyin", "bilibili"], required=True)
    p_search.add_argument("--keyword", required=True)
    p_search.add_argument("--limit", type=int, default=8)

    p_imp = sub.add_parser("import")
    p_imp.add_argument("--platform", choices=["douyin", "bilibili", "url"], required=True)
    p_imp.add_argument("--target-dir", required=True)
    p_imp.add_argument("--title", default="网络素材")
    p_imp.add_argument("--video-id", default="")
    p_imp.add_argument("--page-url", default="")
    p_imp.add_argument("--download-urls-json", default="[]")
    p_imp.add_argument("--max-sec", type=int, default=20)

    args = parser.parse_args()
    if args.cmd == "search":
        res = (
            search_douyin(args.keyword, args.limit)
            if args.platform == "douyin"
            else search_bilibili(args.keyword, args.limit)
        )
        print(json.dumps(res, ensure_ascii=False))
    elif args.cmd == "import":
        urls = json.loads(args.download_urls_json or "[]")
        res = import_video_to_tenant(
            platform=args.platform,
            target_dir=Path(args.target_dir),
            title=args.title,
            video_id=args.video_id,
            download_urls=urls if isinstance(urls, list) else [],
            page_url=args.page_url,
            max_sec=args.max_sec,
        )
        print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
