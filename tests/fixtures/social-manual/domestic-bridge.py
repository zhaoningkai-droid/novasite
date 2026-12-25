"""Isolated E2E adapter. All browser requests are intercepted; no real accounts are used."""
import asyncio
import importlib.util
import json
import sys
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import patch

from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location('bridge', Path(__file__).resolve().parents[3] / 'scripts/social-sau-bridge.py')
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


async def run(request):
    platform = request['platform']
    identity = 'ks123' if platform == 'kuaishou' else 'xhs123'
    profile = ('https://www.kuaishou.com/profile/' if platform == 'kuaishou'
               else 'https://www.xiaohongshu.com/user/profile/') + identity
    controls = ("""<button class="_upload-btn" onclick="document.querySelector('input').click()">上传</button>
        <input type="file" hidden><label>描述</label><div contenteditable="true"></div>
        <section><span>封面设置</span></section><div><div onclick="document.querySelector('.ant-modal').style.display='block'">封面</div></div>
        <div role="document" class="ant-modal" style="display:none"><button>上传封面</button>
        <input type="file" accept="image/*"><button onclick="this.parentElement.style.display='none'">确认</button></div>"""
        if platform == 'kuaishou' else
        """<div class="upload-content"><input class="upload-input" type="file" hidden></div>
        <input placeholder="填写标题"><p data-placeholder="输入正文描述" contenteditable="true"></p>
        <div class="upload-cover" onclick="document.querySelector('.d-modal').style.display='block'">封面</div>
        <div class="d-modal" style="display:none"><button>上传封面</button>
        <input type="file" accept="image/*"><button onclick="this.parentElement.style.display='none'">确定</button></div>""")
    html = f"""<!doctype html><html><head><meta charset="utf-8"></head><body>
        <header><a href="{profile}">测试账号</a></header>{controls}
        <button id="publish" data-clicks="0" onclick="this.dataset.clicks=Number(this.dataset.clicks)+1">发布</button>
        </body></html>"""
    handoff = asyncio.Event()
    observed, tasks = [], []
    def emit(message, **kwargs):
        print(message, flush=True)
        if message.startswith('NOVASITE_SOCIAL_STAGE=handoff'):
            handoff.set()

    async with async_playwright() as playwright:
        class BrowserProxy:
            def __init__(self, browser):
                self.browser = browser

            async def new_context(self, **kwargs):
                context = await self.browser.new_context(**kwargs)
                async def intercept(route):
                    if route.request.url == bridge.DOMESTIC_URLS[platform]:
                        await route.fulfill(status=200, content_type='text/html', body=html)
                    else:
                        await route.abort()
                await context.route('**/*', intercept)
                async def observe(page):
                    await asyncio.wait_for(handoff.wait(), 30)
                    data = await page.evaluate("""() => ({
                        video: document.querySelector('input[type=file]:not([accept])').files.length,
                        cover: document.querySelector('input[accept*=image]').files.length,
                        caption: document.querySelector('[contenteditable=true]').innerText,
                        clicks: Number(document.querySelector('#publish').dataset.clicks)
                    })""")
                    observed.append(data)
                    await page.close()
                if request['action'] == 'publish':
                    context.on('page', lambda page: tasks.append(asyncio.create_task(observe(page))))
                return context

            def is_connected(self):
                return self.browser.is_connected()

            async def close(self):
                await self.browser.close()

        class ChromiumProxy:
            async def launch(self, **kwargs):
                kwargs['headless'] = True
                return BrowserProxy(await playwright.chromium.launch(**kwargs))

        class PlaywrightProxy:
            chromium = ChromiumProxy()

        @asynccontextmanager
        async def offline_playwright():
            yield PlaywrightProxy()

        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / 'account.json'
            account.write_text('{"cookies":[],"origins":[]}')
            with patch('patchright.async_api.async_playwright', offline_playwright), \
                    patch.object(bridge, 'print', emit, create=True):
                if request['action'] == 'identity':
                    return await bridge.domestic_identity(platform, account)
                if request['action'] != 'publish':
                    raise ValueError('Unsupported test action')
                result = await bridge.domestic_assisted_publish(platform, account, request)
                if tasks:
                    await asyncio.gather(*tasks)
                assert observed == [{'video': 1, 'cover': 1, 'caption': request['caption'], 'clicks': 0}], observed
                return result


result = asyncio.run(run(json.loads(sys.argv[1])))
print('NOVASITE_SOCIAL_RESULT=' + json.dumps(result, ensure_ascii=False), flush=True)
