"""Offline checks of assisted form verification before operator handoff."""
import asyncio
import importlib.util
from pathlib import Path
from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location("bridge", Path(__file__).with_name("social-sau-bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, channel="chromium")
        try:
            page = await browser.new_page()
            html = ""
            async def route(request):
                await request.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
            await page.route("**/*", route)
            for platform in ("kuaishou", "xiaohongshu"):
                profile = ("https://www.kuaishou.com/profile/abc123" if platform == "kuaishou"
                           else "https://www.xiaohongshu.com/user/profile/abc123")
                editor = ('<label>描述</label><div contenteditable="true">园林<br>#话题</div>' if platform == "kuaishou"
                          else '<input placeholder="填写标题" value="园林"><p data-placeholder="输入正文描述" contenteditable="true">园林<br>#话题</p>')
                html = f'<header><a href="{profile}">测试账号</a></header>{editor}'
                await page.goto(bridge.DOMESTIC_URLS[platform])
                assert await bridge.check_domestic_form(platform, page, "abc123", "园林\n#话题") is None
                assert "文案" in await bridge.check_domestic_form(platform, page, "abc123", "园林\n其他内容")
                assert "账号" in await bridge.check_domestic_form(platform, page, "other", "园林\n#话题")
                if platform == "xiaohongshu":
                    await page.locator("input").fill("改动")
                    assert "标题" in await bridge.check_domestic_form(platform, page, "abc123", "园林\n#话题")
                print("PASS", platform, "form, multiline caption, identity and changes")
            for html in (
                '<section><label>作品描述：</label><div><div contenteditable="true"></div></div></section>',
                '<textarea placeholder="请输入视频描述"></textarea>',
                '<div contenteditable="true" data-placeholder="请输入描述"></div>',
            ):
                await page.set_content(html)
                editor = await bridge.kuaishou_caption_editor(page)
                assert editor is not None
                await editor.fill("园林\n#话题")
                assert await editor.evaluate("el => el.value || el.innerText") == "园林\n#话题"
            await page.set_content('<label>描述</label><label>作品描述</label>'
                                   '<div contenteditable="true"></div><div contenteditable="true"></div>')
            assert await bridge.kuaishou_caption_editor(page) is None
            await page.set_content('<div contenteditable="true" aria-label="标题"></div>')
            assert await bridge.kuaishou_caption_editor(page) is None
            print("PASS 快手描述区嵌套、占位符、歧义及标题拦截")
        finally:
            await browser.close()


asyncio.run(main())
