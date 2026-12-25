"""Offline browser test of assisted connectors. All platform requests are intercepted."""
import asyncio
import importlib.util
import os
import shutil
import sys
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location('bridge', Path(__file__).with_name('social-sau-bridge.py'))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


async def check(platform, ai=False, fail_cover=False, no_cover=False, verify=False, mismatch=False, delayed=False, finish_request=False, repair=False, review_mismatch=False, cancel_review=False, nested_caption=False, identity_review=False, cancel_identity=False):
    profile = ('https://www.kuaishou.com/profile/abc123' if platform == 'kuaishou'
               else 'https://www.xiaohongshu.com/user/profile/abc123')
    controls = ("""<button class="_upload-btn" onclick="document.querySelector('input').click()">上传</button>
        <input type="file" hidden><label>描述</label><div contenteditable="true"></div>"""
        if platform == 'kuaishou' else
        """<div class="upload-content"><input class="upload-input" type="file" hidden></div>
        <input placeholder="填写标题"><p data-placeholder="输入正文描述" contenteditable="true"></p>""")
    if platform == 'kuaishou' and nested_caption:
        controls = """<button class="_upload-btn" onclick="document.querySelector('input').click()">上传</button>
        <input type="file" hidden><section><label>作品描述：</label><div><div contenteditable="true"></div></div></section>"""
    cover = ("""<section><span>封面设置</span></section><div><div id="cover" onclick="document.querySelector('.ant-modal').style.display='block'">设置</div></div>
        <div role="document" class="ant-modal" style="display:none"><button>上传封面</button>
        <input type="file" accept="image/*"><button onclick="this.parentElement.style.display='none';document.querySelector('#cover').dataset.completed=this.parentElement.querySelector('input').files.length">确认</button></div>"""
        if platform == 'kuaishou' else
        """<div id="cover" class="upload-cover" onclick="document.querySelector('.d-modal').style.display='block'">设置封面</div>
        <div class="d-modal" style="display:none"><button>上传封面</button><input type="file" accept="image/*">
        <button onclick="this.parentElement.style.display='none';document.querySelector('#cover').dataset.completed=this.parentElement.querySelector('input').files.length">确定</button></div>""")
    if no_cover:
        cover = '<div id="cover"></div>'
    change_identity = "document.querySelector('header a').href='" + profile.replace('abc123', 'other') + "';" if mismatch else ''
    reveal = "document.querySelectorAll('[contenteditable],input[placeholder]').forEach(e=>e.style.display='block');" if delayed else ''
    show = "setTimeout(()=>document.querySelector('#challenge').style.display='block',1500)" if delayed else "document.querySelector('#challenge').style.display='block'"
    hide_editor = "document.querySelectorAll('[contenteditable],input[placeholder]').forEach(e=>e.style.display='none');" if delayed else ''
    challenge = f"""<div role="dialog" id="challenge" style="display:none">请完成验证
        <button id="verify-done" onclick="{change_identity}{reveal}document.querySelector('#challenge').style.display='none'">完成验证</button></div>
        <script>{hide_editor}document.querySelector('input[type=file]').addEventListener('change',()=>{{{show}}})</script>""" if verify else ''
    html = f"""<!doctype html><html><head><meta charset="utf-8"></head><body><header><a href="{profile}">测试账号</a></header>
        {controls}{cover}{challenge}<button id="publish" data-clicks="0" onclick="this.dataset.clicks=Number(this.dataset.clicks)+1">发布</button>
        </body></html>"""
    observed = []
    tasks = []
    stages = []
    handoff = asyncio.Event()
    review = asyncio.Event()
    verification_required = asyncio.Event()
    def capture_stage(message, **kwargs):
        stages.append(message)
        if message.startswith('NOVASITE_SOCIAL_STAGE=handoff'):
            handoff.set()
        if message in ('NOVASITE_SOCIAL_STAGE=review-form', 'NOVASITE_SOCIAL_STAGE=review-identity'):
            review.set()
        if message == 'NOVASITE_SOCIAL_VERIFICATION_REQUIRED':
            verification_required.set()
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
                    try:
                        if identity_review:
                            await asyncio.wait_for(review.wait(), timeout=15)
                            assert not page.is_closed() and not handoff.is_set()
                            if cancel_identity:
                                import signal
                                os.kill(os.getpid(), signal.SIGUSR1)
                                return
                        if repair:
                            await asyncio.wait_for(review.wait(), timeout=15)
                            assert not page.is_closed() and not handoff.is_set()
                            if cancel_review:
                                import signal
                                os.kill(os.getpid(), signal.SIGUSR1)
                                return
                            if review_mismatch:
                                await page.locator('header a').evaluate("(el) => el.href = el.href.replace('abc123','other')")
                                return
                            await page.locator('[contenteditable=true]').fill('园林 #话题')
                        if verify:
                            await asyncio.wait_for(verification_required.wait(), timeout=15)
                            # Simulated operator action in the intercepted local page only.
                            await page.locator('#verify-done').click()
                            if mismatch:
                                observed.append(await page.evaluate("""() => ({
                                    profile: document.querySelector('header a').href,
                                    caption: document.querySelector('[contenteditable=true]')?.textContent,
                                    clicks: Number(document.querySelector('#publish').dataset.clicks)
                                })"""))
                                return
                        await asyncio.wait_for(handoff.wait(), timeout=20)
                        if finish_request:
                            import signal
                            await asyncio.sleep(1.5)
                            assert not page.is_closed(), "handoff closed before operator request"
                        observed.append(await page.evaluate("""() => ({
                            file: document.querySelector('input[type=file]').files.length,
                            clicks: Number(document.querySelector('#publish').dataset.clicks),
                            cover: Number(document.querySelector('#cover').dataset.completed || 0),
                            caption: document.querySelector('[contenteditable=true]')?.textContent,
                            title: document.querySelector('input[placeholder]')?.value
                        })"""))
                        if finish_request:
                            os.kill(os.getpid(), signal.SIGUSR1)
                    finally:
                        if not mismatch and not finish_request and not review_mismatch and not cancel_review:
                            await page.close()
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

        original_wait = bridge.wait_domestic_verification
        original_check = bridge.check_domestic_form
        first_check = True
        async def check_form(platform, page, expected, caption):
            nonlocal first_check
            if identity_review and first_check:
                first_check = False
                return '账号身份无法核实'
            if repair and first_check:
                first_check = False
                await page.locator('[contenteditable=true]').fill('错误文案')
            return await original_check(platform, page, expected, caption)
        async def short_wait(platform, page, expected, settle=True):
            return await original_wait(platform, page, expected, attempts=2 if mismatch else 180, settle=settle)

        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / 'account.json'
            account.write_text('{"cookies":[],"origins":[]}')
            video = Path(directory) / 'fixture.mp4'
            if fail_cover:
                video.write_bytes(b'invalid video fixture')
            else:
                shutil.copyfile(Path(__file__).resolve().parent.parent / 'tests/fixtures/social-manual/sample.mp4', video)
            with patch('patchright.async_api.async_playwright', offline_playwright), \
                    patch.object(bridge, 'print', capture_stage, create=True), \
                    patch.object(bridge, 'wait_domestic_verification', short_wait), \
                    patch.object(bridge, 'check_domestic_form', check_form), patch.dict(os.environ, {
                'SOCIAL_SAU_ALLOW_PUBLISH': 'true', 'SOCIAL_DOMESTIC_PUBLISH_ENABLED': 'true'
            }):
                result = await bridge.domestic_assisted_publish(platform, account, {
                    'file': str(video), 'caption': '园林 #话题', 'expectedExternalId': 'abc123', 'assisted': True,
                    'aiGenerated': ai
                })
            if not mismatch and '辅助窗口异常' in result.get('reason', ''):
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
                raise AssertionError(result)
            await asyncio.gather(*tasks)
    if cancel_identity:
        assert result['state'] == 'unknown' and '已结束辅助窗口' in result['reason'], result
        assert review.is_set() and not handoff.is_set(), stages
        print('PASS', platform, 'identity review cancelled without handoff')
        return
    if cancel_review:
        assert result['state'] == 'unknown' and '已结束辅助窗口' in result['reason'], result
        assert review.is_set() and not handoff.is_set(), stages
        print('PASS', platform, 'review cancelled without handoff')
        return
    if review_mismatch:
        assert result['state'] == 'unknown' and '账号与计划不一致' in result['reason'], result
        assert review.is_set() and not handoff.is_set(), stages
        print('PASS', platform, 'account changed during form review; no handoff')
        return
    if mismatch:
        assert result['state'] == 'unknown' and '等待安全验证' in result['reason'], result
        assert observed and 'other' in observed[0]['profile'] and observed[0]['caption'] == '' and observed[0]['clicks'] == 0, observed
        assert 'NOVASITE_SOCIAL_VERIFICATION_REQUIRED' in stages and 'NOVASITE_SOCIAL_VERIFICATION_CLEARED' not in stages, stages
        assert not handoff.is_set()
        print('PASS', platform, 'changed account after verification stops before caption and handoff')
        return
    assert result['state'] == 'unknown', result
    assert len(observed) == 1 and observed[0]['file'] == 1 and observed[0]['clicks'] == 0, observed
    assert observed[0]['caption'] == '园林 #话题' and observed[0]['cover'] == (0 if fail_cover or no_cover else 1), observed
    suffix = '-cover' if fail_cover else '-default-cover' if no_cover else ''
    assert stages[-1] == ('NOVASITE_SOCIAL_STAGE=' + ('handoff-ai' if ai else 'handoff') + suffix), stages
    assert review.is_set() == (repair or identity_review), stages
    assert stages.count('NOVASITE_SOCIAL_VERIFICATION_REQUIRED') == (1 if verify else 0), stages
    assert stages.count('NOVASITE_SOCIAL_VERIFICATION_CLEARED') == (1 if verify else 0), stages
    if platform == 'xiaohongshu':
        assert observed[0]['title'] == '园林 #话题', observed
    print('PASS', platform, 'local browser: upload, caption, zero publish clicks;',
          'cover failure warning' if fail_cover else 'default cover warning' if no_cover else 'first-frame cover')


async def check_preparation_failure():
    """A failed navigation is safe to retry; an attempted upload stays ambiguous."""
    with tempfile.TemporaryDirectory() as directory:
        account = Path(directory) / 'account.json'
        account.write_text('{"cookies":[],"origins":[]}')
        video = Path(directory) / 'video.mp4'
        video.write_bytes(b'fixture')
        for platform in ('kuaishou', 'xiaohongshu'):
            for upload_attempted in (False, True) if platform == 'xiaohongshu' else (False,):
                page = MagicMock()
                page.goto = AsyncMock(side_effect=None if upload_attempted else RuntimeError('navigation'))
                page.locator.return_value.set_input_files = AsyncMock(side_effect=RuntimeError('upload'))
                browser = MagicMock()
                browser.new_context = AsyncMock(return_value=MagicMock(new_page=AsyncMock(return_value=page)))
                browser.close = AsyncMock()
                playwright = MagicMock()
                playwright.chromium.launch = AsyncMock(return_value=browser)

                @asynccontextmanager
                async def offline_playwright():
                    yield playwright

                with patch('patchright.async_api.async_playwright', offline_playwright), \
                    patch.object(bridge, 'domestic_page_identity', AsyncMock(return_value={
                        'state': 'connected', 'externalId': 'abc123'
                    })), patch.dict(os.environ, {
                    'SOCIAL_SAU_ALLOW_PUBLISH': 'true', 'SOCIAL_DOMESTIC_PUBLISH_ENABLED': 'true'
                }):
                    result = await bridge.domestic_assisted_publish(platform, account, {
                        'file': str(video), 'caption': '测试', 'expectedExternalId': 'abc123', 'assisted': True
                    })
                if upload_attempted:
                    assert result['state'] == 'unknown' and not result.get('definitelyNotSubmitted'), result
                else:
                    assert result['state'] == 'failed' and result['definitelyNotSubmitted'], result
        playwright = MagicMock()
        playwright.chromium.launch = AsyncMock(side_effect=RuntimeError('browser unavailable'))
        @asynccontextmanager
        async def unavailable_browser():
            yield playwright
        with patch('patchright.async_api.async_playwright', unavailable_browser), patch.dict(os.environ, {
            'SOCIAL_SAU_ALLOW_PUBLISH': 'true', 'SOCIAL_DOMESTIC_PUBLISH_ENABLED': 'true'
        }):
            result = await bridge.domestic_assisted_publish('kuaishou', account, {
                'file': str(video), 'caption': '测试', 'expectedExternalId': 'abc123', 'assisted': True
            })
        assert result['state'] == 'failed' and result['definitelyNotSubmitted'], result
    print('PASS pre-upload failure is retryable by operator; attempted upload remains unknown')


async def check_xiaohongshu_paragraphs():
    html = """<!doctype html><meta charset="utf-8">
      <input placeholder="填写标题" value="园林 #话题">
      <div class="tiptap ProseMirror" contenteditable="true">
        <p data-placeholder="输入正文描述">园林 <a class="tiptap-topic"
          data-topic='{"name":"话题"}'>#话题<span class="content-hide">[话题]#</span></a></p>
        <p>第二段<br>第三行</p>
      </div>"""
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            page = await browser.new_page()
            await page.route('**/*', lambda route: route.abort())
            await page.set_content(html)
            with patch.object(bridge, 'domestic_navigation_identity', AsyncMock(return_value={
                'state': 'connected', 'externalId': 'abc123'
            })):
                caption = '园林 #话题\n第二段\n第三行'
                assert await bridge.check_domestic_form('xiaohongshu', page, 'abc123', caption) is None
                await page.locator('a.tiptap-topic').evaluate(
                    """el => el.setAttribute('data-topic', JSON.stringify({name:'其他话题'}))""")
                assert await bridge.check_domestic_form('xiaohongshu', page, 'abc123', caption) == '发布文案与计划不一致'
        finally:
            await browser.close()
    print('PASS 小红书多段正文、隐藏话题标签和话题变更校验')


async def check_xiaohongshu_topic_selection():
    html = r"""<!doctype html><meta charset="utf-8">
      <div class="tiptap ProseMirror" contenteditable="true" style="min-height:80px"><p><br></p></div><div id="suggestions"></div>
      <script>
      const editor = document.querySelector('[contenteditable]'), list = document.querySelector('#suggestions');
      window.picks = [];
      editor.addEventListener('input', () => {
        list.replaceChildren();
        const selection = window.getSelection(), node = selection.anchorNode;
        const match = node?.textContent?.slice(0, selection.anchorOffset).match(/#[^\s#]+$/u);
        if (!match) return;
        const tag = match[0], row = document.createElement('div');
        row.className = 'item';
        const name = document.createElement('span'), detail = document.createElement('span');
        name.textContent = tag; detail.textContent = ['#园林','#建筑'].includes(tag) ? '1万浏览' : '新建话题';
        row.append(name, detail); list.append(row);
        row.onmousedown = e => e.preventDefault();
        row.onclick = () => {
          window.picks.push(tag); list.dataset.picks = JSON.stringify(window.picks);
          const range = document.createRange();
          range.setStart(node, selection.anchorOffset - tag.length); range.setEnd(node, selection.anchorOffset);
          range.deleteContents();
          const link = document.createElement('a');
          link.className = 'tiptap-topic'; link.dataset.topic = JSON.stringify({name:tag.slice(1)});
          link.contentEditable = 'false'; link.textContent = tag;
          const hidden = document.createElement('span'); hidden.className = 'content-hide';
          hidden.textContent = '[话题]#'; link.append(hidden);
          range.insertNode(link);
          const space = document.createTextNode('\u00a0'); link.after(space);
          range.setStartAfter(space); range.collapse(true);
          selection.removeAllRanges(); selection.addRange(range); list.replaceChildren();
        };
      });
      editor.addEventListener('keydown', e => { if(e.key === 'Escape') list.replaceChildren(); });
      </script>"""
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            page = await browser.new_page()
            await page.route('**/*', lambda route: route.abort())
            await page.set_content(html)
            editor = await bridge.xiaohongshu_editor(page)
            await bridge.fill_xiaohongshu_caption(page, editor, '园林 #园林 #建筑 #新话题')
            import json
            picks = json.loads(await page.locator('#suggestions').get_attribute('data-picks') or '[]')
            assert picks == ['#园林','#建筑'], (picks, await page.locator('body').inner_text())
            assert (await bridge.read_xiaohongshu_caption(editor)).strip() == '园林 #园林 #建筑 #新话题'
            assert await editor.locator('a.tiptap-topic').count() == 2
            second = await browser.new_page()
            await second.route('**/*', lambda route: route.abort())
            await second.set_content(html)
            second_editor = await bridge.xiaohongshu_editor(second)
            await bridge.fill_xiaohongshu_caption(second, second_editor, '园林 #园林\n第二段 #建筑')
            actual = await bridge.read_xiaohongshu_caption(second_editor)
            assert isinstance(actual, str) and [line.rstrip() for line in actual.strip().split('\n')] == [
                '园林 #园林', '第二段 #建筑'], (actual, await second_editor.inner_html())
        finally:
            await browser.close()
    print('PASS 小红书仅选择唯一已有话题，保留新话题原文')


async def check_kuaishou_current_account():
    """Exercise the observed creator-menu response without contacting the platform."""
    import json
    html = """<meta charset="utf-8"><div class="user-info-dpd" onclick="document.querySelector('.user-info-popper').hidden=false">账号</div>
      <div class="user-info-popper" hidden><div class="user-name">测试账号</div></div>
      <script>fetch('/rest/v2/creator/pc/authority/account/current').then(r=>r.json()).then(()=>window.loaded=true)</script>"""
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        try:
            page = await browser.new_page()
            async def route(request):
                url = request.request.url
                if url.endswith('/account/current'):
                    await request.fulfill(json={'data':{'userId':'fixture123','userName':'测试账号'}})
                elif url.endswith('/other'):
                    await request.fulfill(content_type='text/html',body='<p>其他页面</p>')
                else:
                    await request.fulfill(content_type='text/html',body=html)
            await page.route('**/*',route)
            bridge.observe_kuaishou_identity(page)
            await page.goto('https://cp.kuaishou.com/article/publish/video')
            await page.wait_for_function('window.loaded === true')
            await asyncio.sleep(0.2)
            identity = await bridge.domestic_navigation_identity('kuaishou',page)
            assert identity == {'state':'connected','externalId':'fixture123','nickname':'测试账号'}, (identity, page._novasite_kuaishou_identity)
            await page.locator('.user-name').evaluate("(e)=>e.textContent='其他账号'")
            assert (await bridge.domestic_navigation_identity('kuaishou',page))['state'] == 'unknown'
            await page.goto('https://cp.kuaishou.com/other')
            assert page._novasite_kuaishou_identity['identity'] is None
        finally:
            await browser.close()
    print('PASS 快手当前账号响应、昵称不一致拦截、导航清除旧身份')


async def check_kuaishou_editor_identity_delay():
    """Model a full editor navigation followed by a delayed account response."""
    html = """<meta charset="utf-8"><div class="user-info-dpd" onclick="document.querySelector('.user-info-popper').hidden=false">账号</div>
      <div class="user-info-popper" hidden><div class="user-name">测试账号</div></div>
      <label>描述</label><textarea placeholder="请输入视频描述">园林</textarea>
      <script>fetch('/rest/v2/creator/pc/authority/account/current')</script>"""
    current_id = 'fixture123'
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        try:
            page = await browser.new_page()
            async def route(request):
                if request.request.url.endswith('/account/current'):
                    await asyncio.sleep(0.8)
                    await request.fulfill(json={'data':{'userId':current_id,'userName':'测试账号'}})
                else:
                    await request.fulfill(content_type='text/html; charset=utf-8',body=html)
            await page.route('**/*', route)
            bridge.observe_kuaishou_identity(page)
            await page.goto('https://cp.kuaishou.com/article/publish/video', wait_until='domcontentloaded')
            assert (await bridge.domestic_navigation_identity('kuaishou', page))['state'] == 'unknown'
            assert await bridge.check_domestic_form('kuaishou', page, 'fixture123', '园林') is None
            current_id = 'other'
            await page.goto('https://cp.kuaishou.com/article/publish/video?editor=1', wait_until='domcontentloaded')
            assert await bridge.check_domestic_form('kuaishou', page, 'fixture123', '园林') == '账号与计划不一致'
            await page.locator('.user-name').evaluate("el => el.textContent='其他账号'")
            assert (await bridge.wait_kuaishou_form_identity(page, attempts=2, interval=0.01))['state'] == 'unknown'
            with patch.object(bridge, 'wait_kuaishou_form_identity', AsyncMock(return_value={'state':'unknown'})):
                assert await bridge.check_domestic_form('kuaishou', page, 'fixture123', '园林') == '账号身份无法核实'
        finally:
            await browser.close()
    print('PASS 快手编辑页延迟身份响应、换号及昵称不一致拦截')


async def check_xiaohongshu_current_account():
    """The editor has no profile link; the account probe must preserve it."""
    response = {'success':True,'data':{'userId':'fixture123','userName':'测试账号'}}
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        try:
            context = await browser.new_context()
            async def route(request):
                if request.request.url.endswith('/api/galaxy/user/info'):
                    await request.fulfill(json=response)
                elif '/new/note-manager' in request.request.url:
                    await request.fulfill(content_type='text/html',body="<script>fetch('/api/galaxy/user/info')</script>")
                else:
                    await request.fulfill(content_type='text/html',body='<main>发布编辑器</main>')
            await context.route('**/*',route)
            page = await context.new_page()
            await page.goto('https://creator.xiaohongshu.com/publish/publish')
            identity = await bridge.domestic_navigation_identity('xiaohongshu',page)
            assert identity == {'state':'connected','externalId':'fixture123','nickname':'测试账号'}, identity
            assert len(context.pages) == 1 and '/publish/publish' in page.url
            response = {'success':False,'data':{'userId':'fixture123','userName':'测试账号'}}
            assert (await bridge.domestic_navigation_identity('xiaohongshu',page))['state'] == 'unknown'
            response = {'success':True,'data':{'userId':'fixture123'}}
            assert (await bridge.domestic_navigation_identity('xiaohongshu',page))['state'] == 'unknown'
            assert len(context.pages) == 1
            assert bridge.xiaohongshu_identity_response({'success':True,'data':{'userId':'../bad','userName':'测试'}})['state'] == 'unknown'
        finally:
            await browser.close()
    print('PASS 小红书账号响应、失败及缺字段拦截、编辑页保留和探测页关闭')


async def main():
    if '--kuaishou-caption-only' in sys.argv:
        await check('kuaishou', nested_caption=True, no_cover=True)
        return
    if '--identity-only' in sys.argv:
        await check_kuaishou_current_account()
        await check_kuaishou_editor_identity_delay()
        await check_xiaohongshu_current_account()
        return
    if '--identity-review-only' in sys.argv:
        for platform in ('kuaishou', 'xiaohongshu'):
            await check(platform, identity_review=True, no_cover=True)
            await check(platform, identity_review=True, cancel_identity=True, no_cover=True)
        return
    if '--topics-only' in sys.argv:
        await check_xiaohongshu_topic_selection()
        return
    if '--caption-only' in sys.argv:
        await check_xiaohongshu_paragraphs()
        return
    if '--preparation-only' in sys.argv:
        await check_preparation_failure()
        return
    for platform in ('kuaishou', 'xiaohongshu'):
        if '--repair-only' in sys.argv:
            await check(platform, repair=True)
            await check(platform, repair=True, review_mismatch=True)
            await check(platform, repair=True, cancel_review=True)
            continue
        if '--handoff-only' in sys.argv:
            await check(platform, no_cover=True, finish_request=True)
            continue
        if '--late-only' in sys.argv:
            await check(platform, verify=True, delayed=True)
            continue
        await check(platform)
        await check(platform, ai=True)
        await check(platform, ai=True, fail_cover=True)
        await check(platform, no_cover=True)
        await check(platform, verify=True)
        await check(platform, verify=True, mismatch=True)
        await check(platform, verify=True, delayed=True)


asyncio.run(main())
