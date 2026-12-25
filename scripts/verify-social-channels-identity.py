"""Offline identity checks. All browser navigation is intercepted."""
import asyncio
import importlib.util
from pathlib import Path
from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location("bridge", Path(__file__).with_name("social-sau-bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

async def run():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(offline=True, service_workers="block")
            page = await context.new_page()
            await page.route("**/*", lambda route: route.fulfill(status=200, content_type="text/html", body=""))
            await page.goto("https://channels.weixin.qq.com/platform/post/create")
            form = '<button>保存草稿</button><div class="input-editor">视频描述</div>'
            await page.set_content(form + '<p>视频号ID：fixture_123</p><p>视频号昵称：测试账号</p>')
            assert await bridge.read_channels_identity(page) == {
                "state":"connected", "externalId":"fixture_123", "nickname":"测试账号"}
            await page.set_content(form + '<div contenteditable="true"><p>视频号ID：fake</p><p>视频号昵称：伪造</p></div>')
            assert (await bridge.read_channels_identity(page))["state"] == "unknown"
            await page.set_content(form + '<p>视频号ID：one</p><p>视频号ID：two</p><p>视频号昵称：测试</p>')
            assert (await bridge.read_channels_identity(page))["state"] == "unknown"
            await page.set_content(form + '<div class="login-qrcode-wrap">扫码</div><p>视频号ID：one</p><p>视频号昵称：测试</p>')
            assert (await bridge.read_channels_identity(page))["state"] == "expired"
            await page.goto("https://example.invalid/platform/post/create")
            await page.set_content(form + '<p>视频号ID：one</p><p>视频号昵称：测试</p>')
            assert (await bridge.read_channels_identity(page))["state"] == "unknown"
            # The direct editor route is an empty shell. Only client navigation from home mounts it.
            visits = []
            async def platform_fixture(route):
                url = route.request.url
                visits.append(url)
                if url == "https://channels.weixin.qq.com/platform":
                    body = """<button class="weui-desktop-btn" onclick="
                        history.pushState({}, '', '/platform/post/create');
                        document.body.innerHTML='<p>视频号ID：fixture_123</p><p>视频号昵称：测试账号</p><iframe src=/micro/content/post/create></iframe>';
                        ">发表视频</button>"""
                elif url == "https://channels.weixin.qq.com/micro/content/post/create":
                    body = form + '<input type="file" accept="video/*">'
                else:
                    body = "<p>空编辑器</p>"
                await route.fulfill(status=200, content_type="text/html; charset=utf-8", body=body)
            await page.unroute("**/*")
            await page.route("**/*", platform_fixture)
            assert await bridge.open_channels_editor(page) == "logged-in"
            assert visits[0] == "https://channels.weixin.qq.com/platform"
            assert "https://channels.weixin.qq.com/micro/content/post/create" in visits
            assert (await bridge.channels_draft_readiness(page))["state"] == "ready"
            editor_frame = page.frames[-1]
            assert await editor_frame.locator('input[type=file]').evaluate("el => el.files.length") == 0
            await editor_frame.locator('input[type=file]').evaluate("el => el.accept = 'image/*'")
            assert (await bridge.channels_draft_readiness(page))["state"] == "unavailable"
            await editor_frame.locator('input[type=file]').evaluate("el => el.accept = 'video/*'")
            await editor_frame.locator('input[type=file]').evaluate("el => el.after(el.cloneNode())")
            assert (await bridge.channels_draft_readiness(page))["state"] == "unavailable"

            assert (await bridge.read_channels_identity(page))["externalId"] == "fixture_123"
            await page.goto("https://channels.weixin.qq.com/platform")
            await page.set_content('<button class="weui-desktop-btn">发表视频</button><p>视频号ID：home_123</p><p>视频号昵称：首页账号</p>')
            assert (await bridge.read_channels_identity(page, home=True))["state"] == "unknown"
            card = '<div class="finder-card finder-info"><h2 class="finder-nickname">首页账号</h2><span class="finder-uniq-id">home_123</span></div>'
            await page.set_content('<button class="weui-desktop-btn">发表视频</button>' + card)
            assert await bridge.read_channels_identity(page, home=True) == {
                "state":"connected", "externalId":"home_123", "nickname":"首页账号"}
            await page.set_content('<button class="weui-desktop-btn">发表视频</button>' + card + card)
            assert (await bridge.read_channels_identity(page, home=True))["state"] == "unknown"
            await page.set_content('<button class="weui-desktop-btn">发表视频</button>' + card.replace('home_123','invalid id'))
            assert (await bridge.read_channels_identity(page, home=True))["state"] == "unknown"
            await page.goto("https://channels.weixin.qq.com/platform/post/create")
            assert await bridge.channels_session_state(page) == "unknown"
            print("PASS 首页客户端入口加载同源编辑器，直达空页面不误判登录")
            print("PASS 视频号身份、编辑区伪造、重复身份、扫码及外站离线验证")
        finally:
            await browser.close()

asyncio.run(run())
