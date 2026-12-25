"""Offline browser contract for the video-channel adapter. No external navigation."""
import asyncio
import importlib.util
import tempfile
import sys
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location("bridge", Path(__file__).with_name("social-sau-bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(offline=True, service_workers="block")
            page = await context.new_page()
            mode = "normal"
            home_visits = 0
            async def route_fixture(route):
                nonlocal home_visits
                url = route.request.url
                if url == "https://channels.weixin.qq.com/platform":
                    home_visits += 1
                    identity = "other_456" if mode == "identity-change" and home_visits > 1 else "fixture_123"
                    html = """<div class="finder-card finder-info"><h2 class="finder-nickname">测试账号</h2><span class="finder-uniq-id">IDENTITY</span></div>
                    <a class="finder-ui-desktop-menu__sub__link" href="/platform/post/list">视频</a>
                    <button class="weui-desktop-btn" onclick="history.pushState({},'', '/platform/post/create');
                    document.body.innerHTML='<iframe src=/micro/content/post/create></iframe>'">发表视频</button>""".replace("IDENTITY", identity)
                elif url == "https://channels.weixin.qq.com/micro/content/post/create":
                    html = """<div class="input-editor" contenteditable="true"></div>
                    <input placeholder="填写短标题有机会获得更多流量">
                    <input type="file" accept="video/*">
                    <button id="label-picker" onclick="document.querySelector('#ai-option').hidden=false">选择视频标注</button>
                    <button id="ai-option" hidden onclick="document.querySelector('#label-picker').textContent=this.textContent;this.hidden=true">含AI生成内容</button>
                    <button>保存草稿</button><button id="publish" disabled
                    onclick="this.dataset.clicked=String(Number(this.dataset.clicked||0)+1);localStorage.setItem('submitted','1');afterSubmit()">发表</button>
                    <script>function afterSubmit() {
                      const mode=MODE;
                      if (mode==='post-verify') {
                        document.body.insertAdjacentHTML('beforeend','<div class=weui-desktop-dialog__wrp>实名验证</div>');
                        setTimeout(()=>document.querySelector('.weui-desktop-dialog__wrp').remove(),1500);
                      }
                      if (mode==='post-error') {
                        setTimeout(()=>document.body.insertAdjacentHTML('beforeend','<div class="status-msg error">发表失败</div>'),500);
                      } else if (mode!=='no-ack') {
                        setTimeout(()=>document.body.insertAdjacentHTML('beforeend','<div role=alert>发表成功</div>'),2200);
                      }
                    }
                    document.querySelector('[type=file]').onchange=()=>{
                      document.querySelector('#publish').disabled=false;
                      if (MODE==='error') document.body.insertAdjacentHTML('beforeend','<div class=status-msg><span class=error></span></div><div class=\"status-msg error\">上传失败</div>');
                      if (MODE==='switch') document.body.insertAdjacentHTML('beforeend','<div class=changeAccount-dialog>切换账号</div>');
                      if (MODE==='verify') {
                        document.body.insertAdjacentHTML('beforeend','<div class=weui-desktop-dialog__wrp>实名验证</div>');
                        setTimeout(()=>document.querySelector('.weui-desktop-dialog__wrp').remove(),1200);
                      }
                    }</script>""".replace("MODE", repr(mode))
                elif url == "https://channels.weixin.qq.com/platform/post/list":
                    if mode == "list-unavailable":
                        await route.abort()
                        return
                    stamp = datetime.now(ZoneInfo("Asia/Shanghai")).strftime("%Y年%m月%d日 %H:%M")
                    work = f"""<div class="post-feed-item"><div class="post-title">江南园林介绍视频 #砖雕</div>
                    <span>{stamp}</span>{'审核中' if mode == 'pending' else '审核失败' if mode == 'review-failed' else ''}<div class="opr-item-wrap"><div class="opr-item" onclick="openVisibility()">图标</div>可见权限</div></div>"""
                    if mode == "duplicate":
                        work += work
                    html = """<div class="post-list-body"><div>暂无视频</div></div>
                    <script>function openVisibility() {
                      const isPrivate = MODE === 'private' && !localStorage.getItem('madePublic');
                      const dialog = document.createElement('div');
                      dialog.className='weui-desktop-dialog__wrp';
                      dialog.innerHTML='<span>'+(isPrivate?'设为公开可见':'设为仅自己可见')+'</span><button>确定</button>';
                      document.body.appendChild(dialog);
                      dialog.querySelector('button').onclick=()=>{
                        if(isPrivate) {
                          localStorage.setItem('madePublic','1');
                          const notice=document.createElement('div');notice.textContent='已设为公开可见';document.body.appendChild(notice);
                        }
                        dialog.remove();
                      };
                    }</script>
                    <script>if(localStorage.getItem('submitted') && MODE !== 'post-error') {
                      document.querySelector('.post-list-body').innerHTML=WORK;
                    }</script>""".replace("MODE", repr(mode)).replace("WORK", repr(work))
                else:
                    raise AssertionError("Unexpected browser destination")
                await route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
            await context.route("**/*", route_fixture)
            with tempfile.NamedTemporaryFile(suffix=".mp4") as video:
                video.write(b"offline fixture only")
                video.flush()
                request = {"expectedExternalId":"fixture_123", "dryRun":True, "aiGenerated":True}
                if "--verify-only" not in sys.argv:
                    result = await bridge.publish_channels_page(page,{**request,"expectedExternalId":"other"},video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["definitelyNotSubmitted"] and "身份" in result["reason"], result
                    assert await page.locator("iframe").count() == 0
                    result = await bridge.publish_channels_page(page,{**request,"selectOptionalAiDeclaration":True},video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["state"] == "ready", result
                    frame = page.frames[-1]
                    assert await frame.locator("input[type=file]").evaluate("el=>el.files.length") == 1
                    assert await frame.locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 0
                    assert await frame.locator("#label-picker").inner_text() == "含AI生成内容"
                    result = await bridge.publish_channels_page(page,request,
                        video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["state"] == "ready", result
                    frame = page.frames[-1]
                    assert await frame.locator("#label-picker").inner_text() == "选择视频标注"
                    assert await frame.locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 0
                    mode = "error"
                    result = await bridge.publish_channels_page(page,request,video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["definitelyNotSubmitted"] and "上传失败" in result["reason"], result
                    mode = "switch"
                    result = await bridge.publish_channels_page(page,request,video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["definitelyNotSubmitted"] and "账号切换" in result["reason"], result
                    assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 0
                    mode = "identity-change"
                    home_visits = 0
                    result = await bridge.publish_channels_page(page,{**request,"dryRun":False},video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["definitelyNotSubmitted"] and "身份" in result["reason"], result
                    assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 0
                    mode = "list-unavailable"
                    result = await bridge.publish_channels_page(page,{**request,"dryRun":False},video.name,
                        "江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["definitelyNotSubmitted"] and "作品列表" in result["reason"], result
                    assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 0
                await page.goto("https://channels.weixin.qq.com/platform")
                await page.evaluate("localStorage.removeItem('submitted')")
                mode = "post-verify"
                result = await bridge.publish_channels_page(page,{**request,"dryRun":False},video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                assert result["state"] == "published" and result["platformAck"] is True and result["visibilityVerified"] is True, result
                clicks = await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)")
                assert clicks == 1, (result, clicks)
                await page.frames[-1].locator("[role=alert]").evaluate("el=>el.remove()")
                result = await bridge.wait_channels_submission(page, timeout=1)
                assert result["state"] == "unknown", result
                await page.frames[-1].evaluate("""() => {
                  document.body.insertAdjacentHTML('beforeend','<div class=weui-desktop-dialog__wrp>实名验证</div>');
                  setTimeout(() => {
                    document.querySelector('.weui-desktop-dialog__wrp').remove();
                    document.body.insertAdjacentHTML('beforeend','<div role=alert>发表成功</div>');
                  }, 1100);
                }""")
                result = await bridge.wait_channels_submission(page, timeout=0.2, verification_timeout=3)
                assert result["state"] == "published", result
                assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 1
                await page.evaluate("localStorage.removeItem('submitted')")
                mode = "private"
                result = await bridge.publish_channels_page(page,{**request,"dryRun":False},video.name,
                    "江南园林介绍视频","江南园林介绍视频 #砖雕")
                assert result["state"] == "unknown" and "仅自己可见" in result["reason"], result
                assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 1
                await page.evaluate("localStorage.removeItem('submitted')")
                result = await bridge.publish_channels_page(page,{**request,"dryRun":False,"publicVisibilityRequested":True},video.name,
                    "江南园林介绍视频","江南园林介绍视频 #砖雕")
                assert result["state"] == "published" and result["visibilityVerified"] is True, result
                assert await page.evaluate("localStorage.getItem('madePublic')") == "1"
                assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 1
                await page.evaluate("localStorage.removeItem('submitted')")
                mode = "no-ack"
                wait_submission = bridge.wait_channels_submission
                async def short_wait(page):
                    return await wait_submission(page, timeout=0.3)
                bridge.wait_channels_submission = short_wait
                try:
                    result = await bridge.publish_channels_page(page,{**request,"dryRun":False},video.name,
                        "江南园林介绍视频","江南园林介绍视频 #砖雕")
                    assert result["state"] == "published" and result["visibilityVerified"] is True, result
                    assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 1
                finally:
                    bridge.wait_channels_submission = wait_submission
                await page.evaluate("localStorage.removeItem('submitted')")
                mode = "duplicate"
                result = await bridge.publish_channels_page(page,{**request,"dryRun":False,"publicVisibilityRequested":True},video.name,
                    "江南园林介绍视频","江南园林介绍视频 #砖雕")
                assert result["state"] == "unknown", result
                assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 1
                await page.evaluate("localStorage.removeItem('submitted')")
                mode = "pending"
                result = await bridge.publish_channels_page(page,{**request,"dryRun":False,"publicVisibilityRequested":True},video.name,
                    "江南园林介绍视频","江南园林介绍视频 #砖雕")
                assert result["state"] == "unknown" and "审核中" in result["reason"], result
                await page.evaluate("localStorage.removeItem('submitted')")
                mode = "review-failed"
                result = await bridge.publish_channels_page(page,{**request,"dryRun":False,"publicVisibilityRequested":True},video.name,
                    "江南园林介绍视频","江南园林介绍视频 #砖雕")
                assert result["state"] == "unknown" and "审核或发表失败" in result["reason"], result
                await page.evaluate("localStorage.removeItem('submitted')")
                mode = "post-error"
                result = await bridge.publish_channels_page(page,{**request,"dryRun":False},
                    video.name,"江南园林介绍视频","江南园林介绍视频 #砖雕")
                assert result["state"] == "unknown" and "平台提示发表失败" in result["reason"], result
                assert await page.frames[-1].locator("#publish").evaluate("el=>Number(el.dataset.clicked||0)") == 1
                print("PASS 视频号模拟身份校验、上传失败、本人验证、单次提交、私密拦截、授权公开与回查、重复匹配、审核中及无回执待核实")
        finally:
            await browser.close()

asyncio.run(run())
