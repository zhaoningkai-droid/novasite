"""Offline regression for the observed declaration dialog and publication settings."""
import asyncio
import importlib.util
from pathlib import Path
from unittest.mock import patch
from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location("bridge", Path(__file__).with_name("social-sau-bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

FORM = """
<style>.semi-radio-addon {pointer-events:none}</style>
<input id="title" value="样例">
<div id="caption" contenteditable="true">样例&#8203;</div>
<button id="entry" onclick="document.querySelector('#modal').hidden=false">请选择自主声明</button>
<button onclick="throw Error('wrong confirmation')">确定</button>
<div role="dialog" id="modal" hidden><div class="semi-modal-content">
请选择声明类型（单选）
<label class="semi-radio"><input type="radio" name="type"><span class="semi-radio-addon">内容由AI生成</span></label>
<label class="semi-radio"><input type="radio" name="type"><span class="semi-radio-addon">内容为转载信息</span></label>
<button onclick="document.querySelector('#entry').textContent='内容由AI生成'; document.querySelector('#modal').hidden=true">确定</button>
</div></div>
<label><input name="privacy" type="radio" checked>公开</label>
<label><input name="privacy" type="radio">私密</label>
<label><input name="time" type="radio" checked>立即发布</label>
<label><input name="time" type="radio">定时发布</label>
"""


async def check_full_form(context):
    page = await context.new_page()
    visits = []
    profile = "<p>演示账号</p><p>抖音号：fixture</p>"
    form = FORM.replace('id="title"', 'id="title" placeholder="填写作品标题"').replace(
        'id="caption"', 'id="caption" class="zone-container"')
    form += """<input type="file"><p>重新上传</p>
        <button id="send" onclick="this.textContent+='!'">发布</button>"""

    redirect = False
    async def fixture(route):
        visits.append(route.request.url)
        if redirect and route.request.url.endswith("/upload"):
            return await route.fulfill(status=200, content_type="text/html",
                body="<script>setTimeout(()=>location.replace('https://example.invalid/creator-micro/content/upload-form'),50)</script>")
        body = profile if route.request.url.endswith("/home") else form
        await route.fulfill(status=200, content_type="text/html; charset=utf-8", body=body)

    await page.route("**/*", fixture)
    video = {"name": "fixture.mp4", "mimeType": "video/mp4", "buffer": b"simulation"}
    request = {"expectedExternalId": "other", "aiGenerated": True, "dryRun": True}

    async def attempt(seconds):
        return await bridge.publish_douyin_page(page, request, video, "测试", "测试 #话题", seconds)

    result = await attempt(5)
    assert result.get("definitelyNotSubmitted") and "不一致" in result["reason"], result
    assert all(url.endswith("/home") for url in visits)
    request["expectedExternalId"] = "fixture"
    original_profile = profile
    profile += "<p>抖音号：other</p>"
    result = await attempt(5)
    assert result.get("definitelyNotSubmitted") and "未能读取" in result["reason"], result
    assert all(url.endswith("/home") for url in visits)
    profile = original_profile.replace("抖音号：", "抖音号:")
    redirect = True
    result = await attempt(5)
    assert result.get("definitelyNotSubmitted") and "地址异常" in result["reason"], result
    assert await page.locator('input[type=file]').evaluate("input=>input.files.length") == 0
    redirect = False
    result = await attempt(6)
    assert result["state"] == "ready", result
    assert await page.locator("#send").inner_text() == "发布"
    assert await page.locator("#entry").inner_text() == "内容由AI生成"
    print("PASS 同一离线页面核对身份、模拟选片、填表、声明与按钮检查，身份不符时不进上传页")
    # Change the form exactly when the no-click button check finishes.
    locator_type = type(page.locator("#send"))
    native_click = locator_type.click
    async def finish_trial(locator, *args, **kwargs):
        value = await native_click(locator, *args, **kwargs)
        if kwargs.get("trial"):
            await page.evaluate(change)
        return value

    with patch.object(locator_type, "click", finish_trial):
        for change, expected in [
            ("document.querySelector('#caption').innerText='改动'", "文案"),
            ("document.querySelectorAll('[name=privacy]')[1].checked=true", "公开"),
            ("document.querySelectorAll('[name=time]')[1].checked=true", "立即发布"),
            ("document.querySelector('#entry').innerText='请选择自主声明'", "声明"),
            ("document.querySelector('#send').disabled=true", "发布按钮"),
        ]:
            result = await attempt(6)
            assert result.get("definitelyNotSubmitted") and expected in result["reason"], (expected, result)
            assert await page.locator("#send").inner_text() == "发布"
    print("PASS 按钮试运行结束时文案、范围、时间、声明或按钮变化均停止")
    original = form
    form = original.replace("重新上传", "上传中")
    result = await attempt(1)
    assert result.get("definitelyNotSubmitted") and not result["retryable"], result
    assert result["reason"] == "未点击发布，等待超时：上传视频", result
    assert await page.locator("#send").inner_text() == "发布"
    form = original
    request["dryRun"] = False
    result = await attempt(3)
    assert result["state"] == "unknown" and "提交后等待超时" in result["reason"], result
    assert await page.locator("#send").inner_text() == "发布!"
    print("PASS 模拟上传卡住时零点击，模拟提交后超时只点击一次并保持待核实")
    await page.close()


async def check_first_frame_cover(context):
    page = await context.new_page()
    video = Path(__file__).resolve().parents[1] / "tests/fixtures/social-manual/sample.mp4"
    await page.set_content("<button>发布</button>")
    assert await bridge.set_douyin_first_frame_cover(page, video) is False
    await page.set_content("""
      <button onclick="document.querySelector('.dy-creator-content-modal').hidden=false">编辑封面</button>
      <div class="dy-creator-content-modal" hidden>
        <span>设置竖封面</span>
        <div class="semi-upload"><span class="semi-upload-drag-area-main-text">上传封面</span>
        <input type="file" class="semi-upload-hidden-input" onchange="document.body.dataset.coverName=this.files[0].name"></div>
        <button onclick="this.parentElement.hidden=true">完成</button>
      </div>
      <button id="publish">发布</button>
    """)
    assert await bridge.set_douyin_first_frame_cover(page, video) is True
    cover_name = await page.locator("body").get_attribute("data-cover-name")
    assert cover_name == "first-frame.jpg", repr(cover_name)
    assert await page.locator("#publish").inner_text() == "发布"
    await page.set_content("""
      <button onclick="document.querySelector('.dy-creator-content-modal').hidden=false">编辑封面</button>
      <div class="dy-creator-content-modal" hidden><input type="file"></div>
    """)
    try:
        await bridge.set_douyin_first_frame_cover(page, video)
        raise AssertionError("missing cover input must stop")
    except ValueError:
        pass
    await page.close()
    print("PASS 首帧提取并填入模拟封面入口；无入口交给平台，入口异常停止")


async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(offline=True, service_workers="block")
            await check_first_frame_cover(context)
            await check_full_form(context)
            page = await context.new_page()
            # Mock all navigation at the browser boundary, including the profile origin.
            await page.route("**/*", lambda route: route.fulfill(status=200, content_type="text/html", body="<p>载入中</p>"))
            await page.goto("https://creator.douyin.com/creator-micro/home")
            assert await bridge.douyin_login_state(page) == "unknown"
            await page.set_content("<p>扫码登录</p>")
            assert await bridge.douyin_login_state(page) == "expired"
            await page.set_content("<p hidden>手机号登录</p><p>抖音号：mock</p>")
            assert await bridge.douyin_login_state(page) == "profile"
            print("PASS 离线模拟登录失效、首页已登录与加载不确定")
            await page.goto("https://channels.weixin.qq.com/platform/post/create")
            assert await bridge.channels_session_state(page) == "unknown"
            await page.set_content('<button>保存草稿</button>')
            assert await bridge.channels_session_state(page) == "unknown"
            await page.set_content('<button>保存草稿</button><div class="input-editor">视频描述</div>')
            assert await bridge.channels_session_state(page) == "logged-in"
            await page.set_content('<div class="login-qrcode-wrap">登录</div><button>保存草稿</button><div class="input-editor">视频描述</div>')
            assert await bridge.channels_session_state(page) == "expired"
            await page.goto("https://example.invalid/platform/post/create")
            await page.set_content('<button>保存草稿</button><div class="input-editor">视频描述</div>')
            assert await bridge.channels_session_state(page) == "unknown"
            print("PASS 视频号离线页面识别、扫码提示优先、非平台地址拒绝")
            await page.set_content(FORM)
            async def check():
                return await bridge.check_douyin_form(page, page.locator("#caption"),
                    page.locator("#title"), "样例", "样例", True)
            assert "声明" in await check()
            await bridge.select_douyin_ai_declaration(page)
            assert await check() is None
            print("PASS 声明回填、同名确认按钮隔离、零宽字符")
            await page.set_content(FORM.replace('<label class="semi-radio">',
                """<label class="semi-radio" onclick="event.preventDefault();this.classList.add('semi-radio-checked')">""", 1))
            await bridge.select_douyin_ai_declaration(page)
            assert not await page.locator(".semi-radio-checked input").is_checked()
            assert await check() is None
            print("PASS 实页 Semi 选中标签与原生输入状态不一致时确认并复核回填")
            await page.get_by_label("私密").check()
            assert "公开" in await check()
            await page.get_by_label("公开").check()
            await page.get_by_label("定时发布").check()
            assert "立即发布" in await check()
            print("PASS 公开和立即发布仅可见但未选中时阻止提交")
            await page.get_by_label("立即发布").check()
            await page.locator("#caption").fill("其他")
            assert "文案" in await check()
            await page.locator("#title").fill("其他")
            assert "标题" in await check()
            print("PASS 文案与标题变更分别定位")
            await page.set_content("""
                <div><label data-checked="true"><input type="checkbox" checked><span>公开 </span></label>
                <label data-checked="false"><input type="checkbox"><span>仅自己可见 </span></label></div>
                <div><label data-checked="true"><input type="checkbox" checked><span>立即发布 </span></label></div>""")
            assert await bridge.selected_option(page,"公开")
            assert await bridge.selected_option(page,"立即发布")
            await page.get_by_label("仅自己可见").check()
            assert not await bridge.selected_option(page,"公开")
            await page.get_by_label("立即发布").uncheck()
            assert not await bridge.selected_option(page,"立即发布")
            print("PASS 实页复选框仅在页面和底层唯一选中时通过")
            for marker in ("验证码", "确认发布", "请设置封面", "请选择自主声明", "审核中", "发布失败", "上传失败", "发布成功", ""):
                await page.set_content("""
                    <div hidden>验证码</div><p hidden></p>
                    <div contenteditable="true"><span>验证码 发布成功 审核中</span></div>
                    <button onclick="this.textContent+='!';
                      const toast=document.querySelector('p'); toast.hidden=false;
                      setTimeout(()=>toast.hidden=true,350)">发布</button>""")
                await page.locator("p").evaluate("(el,text)=>el.textContent=text",marker)
                button = page.locator("button")
                result = await bridge.observe_douyin_submission(page, button, timeout=700)
                assert await button.inner_text() == "发布!"
                assert not await page.locator("p").is_visible()
                assert result["state"] == "unknown"
                assert ("页面未跳转" in result["reason"]) == (not marker), result
                assert ("安全验证" in result["reason"]) == (marker == "验证码")
            print("PASS 八种短暂提示及无回执场景只点击一次，全部保留待核实")
            await page.set_content("""<button onclick="location.href='https://creator.douyin.com/creator-micro/content/manage?test=1'">发布</button>""")
            result = await bridge.observe_douyin_submission(page,page.locator("button"),timeout=2000)
            assert result["state"] == "unknown" and "已跳转" in result["reason"], result
            print("PASS 模拟跳转作品管理仍需核对作品")
            await page.goto("https://creator.douyin.com/creator-micro/content/upload")
            await page.set_content("""<button onclick="this.disabled=true;
                document.querySelector('p').hidden=false;
                setTimeout(()=>document.querySelector('p').hidden=true,400);
                setTimeout(()=>location.href='https://creator.douyin.com/creator-micro/content/manage?mock=1',1200)">发布</button>
                <p hidden>接收短信验证码</p>""")
            from io import StringIO
            from contextlib import redirect_stdout
            output = StringIO()
            with redirect_stdout(output):
                result = await asyncio.wait_for(bridge.observe_douyin_submission(
                    page,page.locator("button"),timeout=100,assisted=True),timeout=5)
            assert output.getvalue().splitlines() == ["NOVASITE_SOCIAL_VERIFICATION_REQUIRED", "NOVASITE_SOCIAL_VERIFICATION_CLEARED"]
            assert result["state"] == "unknown" and "已跳转" in result["reason"], result
            print("PASS 辅助发布仅通知本人验证，跳转后仍待核实")
        finally:
            await browser.close()


if __name__ == "__main__":
    asyncio.run(run())
