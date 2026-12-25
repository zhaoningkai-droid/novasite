"""Offline browser checks for read-only Douyin work candidate matching."""
import asyncio
import importlib.util
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location("bridge", Path(__file__).with_name("social-sau-bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


async def main():
    now = datetime.now(ZoneInfo("Asia/Shanghai")).replace(second=0, microsecond=0)
    def card(title, time, status=""):
        return (f'<article class="creator-work-card-abc"><button class="creator-work-card__title-abc">{title}</button>'
                f'<div class="creator-work-card__publish-abc">{time:%Y年%m月%d日 %H:%M} {status}</div></article>')
    html = ""
    async def route(request):
        await request.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, channel="chromium")
        try:
            page = await browser.new_page()
            await page.route("**/*", route)
            for html, expected in [
                (card("测试标题", now), "matched"),
                (card("测试标题", now, "私密"), "private"),
                (card("测试标题", now, "审核中"), "pending"),
                (card("测试标题", now, "发布失败"), "review-failed"),
                (card("测试标题", now) * 2, "unknown"),
                (card("测试标题", now - timedelta(hours=1)), "unknown"),
                (card("其他标题", now), "unknown"),
            ]:
                result = await bridge.inspect_douyin_cards(page, "测试标题", now.timestamp())
                assert result == expected, (result, expected)
            print("PASS 抖音只读候选匹配、私密、审核、失败、重复、时间及标题过滤")
        finally:
            await browser.close()


asyncio.run(main())
