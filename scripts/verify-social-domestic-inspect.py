"""Offline creator-page fixtures based on the documented Xiaohongshu card structure."""
import asyncio
import importlib.util
import os
import json
from unittest.mock import AsyncMock, MagicMock, patch
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from patchright.async_api import async_playwright

spec = importlib.util.spec_from_file_location("bridge", Path(__file__).with_name("social-sau-bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


async def main():
    now = datetime(2026, 12, 18, 20, 10, tzinfo=ZoneInfo("Asia/Shanghai"))

    page_mock = MagicMock()
    page_mock.url = 'https://creator.xiaohongshu.com/publish/publish'
    page_mock.goto = AsyncMock()
    page_mock.locator.return_value.wait_for = AsyncMock()
    with patch.object(bridge, 'domestic_page_identity', new_callable=AsyncMock,
                      return_value={'state':'unknown'}) as probe:
        assert await bridge.xiaohongshu_inspect_identity(page_mock) == {'state':'unknown'}
        probe.assert_awaited_once_with('xiaohongshu', page_mock)
    page_mock.url = 'https://creator.xiaohongshu.com/login'
    with patch.object(bridge, 'domestic_page_identity', new_callable=AsyncMock) as probe:
        assert await bridge.xiaohongshu_inspect_identity(page_mock) == {'state':'expired'}
        probe.assert_not_awaited()
    print('PASS 小红书核实只发起一次身份检查，登录失效时停止')
    for reason, message in [('account-menu-unavailable','账号菜单无法读取'),
                            ('account-response-unavailable','页面未返回账号信息'),
                            ('account-name-unverified','昵称与账号信息未能相互核实')]:
        with patch.object(bridge, 'wait_kuaishou_form_identity', new_callable=AsyncMock,
                          return_value={'state':'unknown','reason':reason}):
            assert await bridge.check_domestic_form('kuaishou', page_mock, '123', '测试文案') == '账号身份无法核实：' + message
    print('PASS 快手上传后身份复核提示具体失败步骤')
    for nickname, expected in [('测试账号','connected'),('其他账号','unknown')]:
        probe_page = MagicMock()
        probe_page.goto = AsyncMock()
        probe_page.close = AsyncMock()
        editor_page = MagicMock()
        editor_page.is_closed.return_value = False
        editor_page.context.new_page = AsyncMock(return_value=probe_page)
        with patch.object(bridge, 'domestic_navigation_identity', new_callable=AsyncMock,
                          return_value={'state':'unknown','reason':'account-response-unavailable','visibleNickname':'测试账号'}), \
             patch.object(bridge, 'observe_kuaishou_identity'), \
             patch.object(bridge, 'kuaishou_current_identity', new_callable=AsyncMock,
                          return_value={'state':'connected','externalId':'123','nickname':nickname}):
            result = await bridge.wait_kuaishou_form_identity(editor_page, attempts=1)
            assert result['state'] == expected
            probe_page.close.assert_awaited_once()
    print('PASS 快手同一浏览会话复核昵称，换号时拦截')

    def card(title="测试标题", time=now, tag=""):
        return (f'<article class="note-card"><span class="note-card__title">{title}</span>'
                f'<span class="note-card__time">{time:%Y-%m-%d %H:%M}</span>'
                f'<span class="note-card__tag">{tag}</span></article>')

    content = ""
    async def route(request):
        assert request.request.method == "GET"
        await request.fulfill(status=200, content_type="text/html; charset=utf-8", body=content)

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, channel="chromium")
        try:
            page = await browser.new_page()
            await page.route("**/*", route)
            for cards, expected in [
                (card(), "matched"),
                (card(tag="审核中"), "pending"),
                (card(tag="未通过"), "review-failed"),
                (card() * 2, "unknown"),
                (card(time=now - timedelta(hours=1)), "unknown"),
                (card(title="其他标题"), "unknown"),
            ]:
                content = ('<div class="tab-item tab-item--active">已发布</div>'
                           '<div class="tab-item" onclick="document.querySelectorAll(\'.tab-item\').forEach(e=>e.classList.remove(\'tab-item--active\'));this.classList.add(\'tab-item--active\')">全部 1</div>'
                           + cards)
                result = await bridge.inspect_xiaohongshu_cards(page, "测试标题", now.timestamp())
                assert result == expected, (result, expected)
            print("PASS 小红书只读列表切换、匹配、审核、失败、重复、时间及标题过滤")
            content = ('<div class="tab-item tab-item--active">已发布</div>'
                       '<div class="tab-item" onclick="document.querySelectorAll(\'.tab-item\').forEach(e=>e.classList.remove(\'tab-item--active\'));this.classList.add(\'tab-item--active\')">全部 1</div>'
                       + card().replace('</article>', '<a href="https://www.xiaohongshu.com/explore/abc123">作品</a></article>'))
            result = await bridge.inspect_xiaohongshu_cards(page, '测试标题', now.timestamp(), include_url=True)
            assert result == {'state':'matched','candidateUrl':'https://www.xiaohongshu.com/explore/abc123'}, result
            content = content.replace('测试标题', '其他标题')
            result = await bridge.inspect_xiaohongshu_cards(page, '测试标题', now.timestamp(), include_url=True)
            assert result == {'state':'unknown','reason':'title-not-found'}, result
            content += ('<div style="height:1800px"></div><script>window.addEventListener("scroll", () => {'
                        'if (!window.loaded) { window.loaded = true; document.body.insertAdjacentHTML("beforeend", '
                        + json.dumps(card().replace('</article>', '<a href="https://www.xiaohongshu.com/explore/lazy123">作品</a></article>'))
                        + '); } });</script>')
            result = await bridge.inspect_xiaohongshu_cards(page, '测试标题', now.timestamp(), include_url=True)
            assert result == {'state':'matched','candidateUrl':'https://www.xiaohongshu.com/explore/lazy123'}, result
            print('PASS 小红书滚动加载后找到候选作品')
            assert bridge.domestic_inspect_identity_error({'state':'unknown'}, '123') == 'identity-unverified'
            assert bridge.domestic_inspect_identity_error({'state':'connected','externalId':'456'}, '123') == 'identity-mismatch'
            assert bridge.domestic_inspect_identity_error({'state':'connected','externalId':'123'}, '123') is None
            print('PASS 小红书区分身份暂不可读、换号、原账号及列表未找到作品')
            def kuaishou_card(title="测试标题", time=now, tag="已发布"):
                return (f'<article class="video-item"><span class="video-item__detail__row__title">{title}</span>'
                        f'<span class="video-item__detail__row__date">{time:%Y-%m-%d %H:%M}</span>'
                        f'<span class="video-item__detail__row__status">{tag}</span></article>')
            for content, expected in [
                (kuaishou_card(), "matched"),
                (kuaishou_card(tag="审核中"), "pending"),
                (kuaishou_card(tag="未通过"), "review-failed"),
                (kuaishou_card(tag="私密"), "private"),
                (kuaishou_card() * 2, "unknown"),
                (kuaishou_card(time=now - timedelta(hours=1)), "unknown"),
                (kuaishou_card(title="其他标题"), "unknown"),
            ]:
                result = await bridge.inspect_kuaishou_cards(page, "测试标题", now.timestamp())
                assert result == expected, (result, expected)
            print("PASS 快手只读列表匹配、审核、失败、私密、重复、时间及标题过滤")
            content = kuaishou_card().replace('</article>', '<a href="https://www.kuaishou.com/short-video/abc123">作品</a></article>')
            result = await bridge.inspect_kuaishou_cards(page, '测试标题', now.timestamp(), include_url=True)
            assert result == {'state':'matched','candidateUrl':'https://www.kuaishou.com/short-video/abc123'}, result
            values = [{'title':'测试标题','time':now.strftime('%Y-%m-%d %H:%M'),
                       'links':['https://evil.example/short-video/abc123','https://www.kuaishou.com/short-video/abc123']}]
            assert bridge.domestic_card_result(values,'测试标题',now.timestamp(),None,'kuaishou')['candidateUrl'].endswith('/abc123')
            assert 'candidateUrl' not in bridge.domestic_card_result(values*2,'测试标题',now.timestamp(),None,'kuaishou')
            values[0]['links'] = ['https://www.kuaishou.com.evil.example/short-video/abc123']
            assert 'candidateUrl' not in bridge.domestic_card_result(values,'测试标题',now.timestamp(),None,'kuaishou')
            print('PASS 候选链接只取唯一匹配卡片，拒绝外站和重复作品')
            for cards, reason in [
                ([], 'card-fields-unrecognized'),
                ([{'title':'其他标题'}], 'title-not-found'),
                ([{'title':'测试标题','time':'刚刚'}], 'time-unrecognized'),
                ([{'title':'测试标题','time':(now-timedelta(hours=1)).strftime('%Y-%m-%d %H:%M')}], 'time-outside-window'),
                ([{'title':'测试标题','time':now.strftime('%Y-%m-%d %H:%M')}] * 2, 'multiple-matches'),
            ]:
                assert bridge.domestic_card_diagnostic(cards,'测试标题',now.timestamp(),None,'kuaishou') == {
                    'state':'unknown','reason':reason}
            print('PASS 快手核实区分标题、时间、字段和重复匹配，且不返回其他作品信息')
            assert bridge.kuaishou_inspect_identity_error({'state':'unknown'}, '123') == 'identity-unverified'
            assert bridge.kuaishou_inspect_identity_error({'state':'connected','externalId':'456'}, '123') == 'identity-mismatch'
            assert bridge.kuaishou_inspect_identity_error({'state':'connected','externalId':'123'}, '123') is None
            await page.set_content('<button class="user-info-dpd">账号</button><div class="user-info-popper"><span class="user-name">测试账号</span></div>')
            page._novasite_kuaishou_identity = {'identity':None}
            assert (await bridge.kuaishou_current_identity(page))['reason'] == 'account-response-unavailable'
            page._novasite_kuaishou_identity['identity'] = {'state':'connected','externalId':'123','nickname':'其他账号'}
            assert (await bridge.kuaishou_current_identity(page))['reason'] == 'account-name-unverified'
            page._novasite_kuaishou_identity['identity']['nickname'] = '测试账号'
            assert (await bridge.kuaishou_current_identity(page))['externalId'] == '123'
            await page.set_content('<p>无账号菜单</p>')
            assert (await bridge.kuaishou_current_identity(page))['reason'] == 'account-menu-unavailable'
            print('PASS 快手区分身份暂不可读、明确换号及原账号')
            late = now + timedelta(minutes=38)
            values = [{"title":"测试标题", "time":late.strftime("%Y-%m-%d %H:%M"), "tags":[]}]
            assert bridge.domestic_card_candidate(values, "测试标题", now.timestamp(), late.timestamp()) == "matched"
            assert bridge.domestic_card_candidate(values, "测试标题", now.timestamp(), (late-timedelta(minutes=1)).timestamp()) == "unknown"
            print("PASS 人工等待超过 30 分钟的候选与结束时间边界")
            target = '00000000-0000-4000-8000-000000000001'
            with patch.dict(os.environ, {'SOCIAL_WORKER_MODE':'scheduled', 'SOCIAL_WORKER_ENABLED':'true',
                                         'SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED':'true'}):
                assert bridge.domestic_confirmed_submit_allowed({'workbenchConfirmedTargetId':target,'publicVisibilityRequested':True})
                assert not bridge.domestic_confirmed_submit_allowed({'workbenchConfirmedTargetId':target,'publicVisibilityRequested':False})
                assert not bridge.domestic_confirmed_submit_allowed({'workbenchConfirmedTargetId':'bad','publicVisibilityRequested':True})
                os.environ['SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED'] = 'false'
                assert not bridge.domestic_confirmed_submit_allowed({'workbenchConfirmedTargetId':target,'publicVisibilityRequested':True})
            print('PASS 工作台限定提交开关、执行模式和公开确认校验')
            with patch.dict(os.environ, {'SOCIAL_WORKER_MODE':'manual', 'SOCIAL_WORKER_TARGET_IDS':target,
                                         'SOCIAL_DOMESTIC_CONFIRMED_SUBMIT_TARGET_IDS':target}):
                assert bridge.domestic_confirmed_submit_allowed({'confirmedTargetId':target,'publicVisibilityRequested':True})
                assert not bridge.domestic_confirmed_submit_allowed({'confirmedTargetId':target,'publicVisibilityRequested':False})
                assert not bridge.domestic_confirmed_submit_allowed({'confirmedTargetId':'bad','publicVisibilityRequested':True})
                await page.set_content('''<label><input type="radio" name="visibility" checked>公开</label>
                    <label><input type="checkbox">内容由AI生成</label>
                    <button data-clicks="0" onclick="this.dataset.clicks=Number(this.dataset.clicks)+1;document.querySelector('#notice').hidden=false">发布</button>
                    <div id="notice" hidden>发布成功</div>''')
                result = await bridge.submit_domestic_confirmed(page, True)
                assert result['state'] == 'published' and result['platformAck'] and result['publicVisibilityConfirmed']
                assert await page.get_by_role('button',name='发布').get_attribute('data-clicks') == '1'
                assert await page.get_by_role('checkbox',name='内容由AI生成').is_checked()
                await page.set_content('''<label><input type="radio" checked>公开</label>
                    <button data-clicks="0" onclick="this.dataset.clicks=Number(this.dataset.clicks)+1">发布</button>
                    <div id="notice" hidden>发布成功</div>''')
                async def finish_verification(platform, current_page, expected, settle=True, after_submit=False):
                    assert (platform, expected, settle, after_submit) == ('xiaohongshu', '123', False, True)
                    await current_page.locator('#notice').evaluate('el => el.hidden=false')
                with patch.object(bridge, 'wait_domestic_verification', side_effect=finish_verification) as verification:
                    result = await bridge.submit_domestic_confirmed(page, False, 'xiaohongshu', '123')
                    assert result['state'] == 'published'
                    verification.assert_awaited_once()
                assert await page.get_by_role('button',name='发布').get_attribute('data-clicks') == '1'
                print('PASS 发布后验证继续原任务且不重复点击')
                await page.set_content('''<div role="dialog">短信验证</div><div id="ack" hidden>发布成功</div>
                    <script>setTimeout(()=>{document.querySelector('[role=dialog]').hidden=true;
                    document.querySelector('#ack').hidden=false},100)</script>''')
                with patch.object(bridge, 'domestic_navigation_identity', new_callable=AsyncMock) as identity:
                    await bridge.wait_domestic_verification('xiaohongshu',page,'123',settle=False,after_submit=True)
                    identity.assert_not_awaited()
                print('PASS 验证后成功页无需重新读取编辑器身份')
                await page.set_content('''<label><input type="radio" checked>公开</label>
                    <button id="publish" data-clicks="0" onclick="this.dataset.clicks=Number(this.dataset.clicks)+1;setTimeout(()=>document.querySelector('.ant-modal-confirm-centered').hidden=false,300)">发布</button>
                    <div class="ant-modal-confirm-centered" hidden>是否确认发布？
                      <button class="ant-btn-primary" data-clicks="0" onclick="this.dataset.clicks=Number(this.dataset.clicks)+1;document.querySelector('#notice').hidden=false">确定</button>
                    </div><div id="notice" hidden>发布成功</div>''')
                result = await bridge.submit_domestic_confirmed(page, False)
                assert result['state'] == 'published'
                assert await page.locator('#publish').get_attribute('data-clicks') == '1'
                assert await page.locator('.ant-btn-primary').get_attribute('data-clicks') == '1'
                print('PASS 延迟出现的快手确认弹窗仅确认一次')
                await page.set_content('''<label><input type="radio" checked>公开</label>
                    <button id="publish" data-clicks="0" onclick="this.dataset.clicks=Number(this.dataset.clicks)+1;
                      setTimeout(()=>{const n=document.querySelector('#notice');n.hidden=false;setTimeout(()=>n.hidden=true,100)},100)">发布</button>
                    <div id="notice" hidden>发布成功</div>''')
                result = await bridge.submit_domestic_confirmed(page, False)
                assert result['state'] == 'published' and await page.locator('#publish').get_attribute('data-clicks') == '1'
                print('PASS 短暂平台回执从点击前开始观察')
                await page.set_content('''<div class="ant-modal-confirm-centered">是否删除视频？
                    <button onclick="window.deleted=true">确定</button></div>''')
                assert not await bridge.confirm_domestic_publish_dialog(page)
                assert not await page.evaluate('Boolean(window.deleted)')
                await page.set_content('<button data-clicks="0" onclick="this.dataset.clicks=1">发布</button>')
                result = await bridge.submit_domestic_confirmed(page, False)
                assert result['definitelyNotSubmitted'] and await page.get_by_role('button',name='发布').get_attribute('data-clicks') == '0'
                await page.set_content('''<div class="ant-select" onclick="document.querySelector('.ant-select-item-option').hidden=false">
                    <span class="ant-select-selection-item">私密</span></div>
                    <div class="ant-select-item-option" hidden onclick="document.querySelector('.ant-select-selection-item').textContent='公开'">公开</div>''')
                assert await bridge.ensure_domestic_public(page)
                for html, expected in [
                    ('<div><span>权限设置</span><span>公开可见</span></div>', True),
                    ('<div class="permission-select">公开可见<svg></svg></div>', True),
                    ('<div role="listbox"><div class="permission-select">公开可见<svg></svg></div></div>', False),
                    ('<div contenteditable="true"><span>权限设置</span><span>公开</span></div>', False),
                    ('<div><span>权限设置</span><span>仅自己可见</span></div>', False),
                ]:
                    await page.set_content(html)
                    assert await bridge.ensure_domestic_public(page) == expected, html
                await page.set_content('''<label><input type="radio" name="visibility" checked>公开</label>
                    <button data-clicks="0" onclick="this.dataset.clicks=1;document.querySelector('#notice').hidden=false">发布</button>
                    <div id="notice" hidden>发布成功</div>''')
                result = await bridge.submit_domestic_confirmed(page, True)
                assert result['state'] == 'published'
                assert await page.get_by_role('button',name='发布').get_attribute('data-clicks') == '1'
                await page.set_content('''<label><input type="radio" name="visibility" checked>公开</label>
                    <span>请选择自主声明</span><button data-clicks="0" onclick="this.dataset.clicks=1">发布</button>''')
                result = await bridge.submit_domestic_confirmed(page, True)
                assert result['definitelyNotSubmitted']
                assert await page.get_by_role('button',name='发布').get_attribute('data-clicks') == '0'
                await page.set_content('''<label><input type="radio" name="visibility" checked>公开</label>
                    <nav><span>发布</span></nav><div data-clicks="0" onclick="this.dataset.clicks=1;document.querySelector('#notice').hidden=false">发布</div>
                    <div id="notice" hidden>发布成功</div>''')
                result = await bridge.submit_domestic_confirmed(page, False)
                assert result['state'] == 'published'
                assert await page.locator('[data-clicks]').get_attribute('data-clicks') == '1'
            print('PASS 限定授权、公开范围、AI 声明与单次发布按钮')
        finally:
            await browser.close()


asyncio.run(main())
