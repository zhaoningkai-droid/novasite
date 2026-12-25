"""Offline identity fixtures. No browser, account or network access."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('social_bridge', Path(__file__).with_name('social-sau-bridge.py'))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)
for platform, creator, profile in [
    ('kuaishou', 'https://cp.kuaishou.com/article/publish/video', 'https://www.kuaishou.com/profile/abc123'),
    ('xiaohongshu', 'https://creator.xiaohongshu.com/publish/publish', 'https://www.xiaohongshu.com/user/profile/abc123'),
]:
    assert bridge.domestic_profile_identity(platform, creator, [(profile, '测试昵称')]) == {
        'state': 'connected', 'externalId': 'abc123', 'nickname': '测试昵称'}
    assert bridge.domestic_profile_identity(platform, creator, [(profile, '个人主页')])['state'] == 'unknown'
    assert bridge.domestic_profile_identity(platform, creator, [(profile, '甲'), (profile + '2', '乙')])['state'] == 'unknown'
    assert bridge.domestic_profile_identity(platform, 'https://example.test/', [(profile, '测试昵称')])['state'] == 'unknown'
    assert bridge.domestic_profile_identity(platform, creator, [('https://example.test/profile/abc123', '测试昵称')])['state'] == 'unknown'
print('PASS domestic identity fixtures: unique, platform origin, ambiguous and unverified')

# Exercise the assisted browser boundary with fake pages only.
import asyncio
import os
import sys
import tempfile
import types
from unittest.mock import AsyncMock, MagicMock, patch


def exercise(platform, expected, enabled=True, ai=False):
    with tempfile.TemporaryDirectory() as directory:
        account = Path(directory) / 'account.json'
        video = Path(directory) / 'video.mp4'
        account.write_text('{}')
        video.write_bytes(b'fixture')
        creator = bridge.DOMESTIC_URLS[platform]
        profile = ('https://www.kuaishou.com/profile/abc123' if platform == 'kuaishou'
                   else 'https://www.xiaohongshu.com/user/profile/abc123')
        page = MagicMock()
        page.url = creator
        page.goto = AsyncMock()
        page.is_closed.return_value = True
        controls = {}
        def locator(selector):
            if selector not in controls:
                item = MagicMock()
                item.count = AsyncMock(return_value=1)
                item.evaluate_all = AsyncMock(return_value=[(profile, '测试账号')])
                item.click = AsyncMock()
                item.fill = AsyncMock()
                item.wait_for = AsyncMock()
                item.set_input_files = AsyncMock()
                item.locator.return_value = item
                controls[selector] = item
            return controls[selector]
        page.locator.side_effect = locator
        page.get_by_text.return_value = locator('description-label')
        page.keyboard.insert_text = AsyncMock()
        chooser = MagicMock()
        chooser.set_files = AsyncMock()
        async def chooser_value():
            return chooser
        class ChooserContext:
            @property
            def value(self):
                return chooser_value()
        class ChooserManager:
            async def __aenter__(self):
                self.chooser = ChooserContext()
                return self.chooser
            async def __aexit__(self, *args):
                return False
        page.expect_file_chooser.return_value = ChooserManager()
        context = MagicMock()
        context.new_page = AsyncMock(return_value=page)
        browser = MagicMock()
        browser.new_context = AsyncMock(return_value=context)
        browser.close = AsyncMock()
        playwright = MagicMock()
        playwright.chromium.launch = AsyncMock(return_value=browser)
        class PlaywrightManager:
            async def __aenter__(self):
                return playwright
            async def __aexit__(self, *args):
                return False
        module = types.ModuleType('patchright.async_api')
        module.async_playwright = PlaywrightManager
        parent = types.ModuleType('patchright')
        parent.__path__ = []
        env = {'SOCIAL_SAU_ALLOW_PUBLISH': 'true',
               'SOCIAL_DOMESTIC_PUBLISH_ENABLED': 'true' if enabled else 'false'}
        with patch.dict(sys.modules, {'patchright': parent, 'patchright.async_api': module}), patch.dict(os.environ, env), \
                patch.object(bridge, 'domestic_first_frame_cover', AsyncMock(return_value=False)), \
                patch.object(bridge, 'wait_domestic_verification', AsyncMock()), \
                patch.object(bridge, 'wait_domestic_editor', AsyncMock()):
            result = asyncio.run(bridge.domestic_assisted_publish(platform, account, {
                'file': str(video), 'caption': '测试文案', 'expectedExternalId': expected,
                'assisted': True, 'aiGenerated': ai}))
        uploads = sum(x.set_input_files.await_count for x in controls.values()) + chooser.set_files.await_count
        clicks = sum(x.click.await_count for x in controls.values())
        if enabled and expected == 'abc123':
            assert result['state'] == 'unknown' and uploads == 1
            # Only the upload trigger or text editor may be clicked.
            assert clicks == 1
        else:
            assert result['state'] == 'failed' and uploads == 0 and clicks == 0
        return result


for platform in ('kuaishou', 'xiaohongshu'):
    exercise(platform, 'abc123')
    exercise(platform, 'different')
    exercise(platform, 'abc123', enabled=False)
    exercise(platform, 'abc123', ai=True)
print('PASS assisted browser fixtures: identity, one upload, no publish click, disabled and AI handoff')
