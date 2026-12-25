"""Offline checks for the read-only Channels inspection bridge."""
import asyncio
import importlib.util
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

spec = importlib.util.spec_from_file_location("social_bridge", Path(__file__).with_name("social-sau-bridge.py"))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


class InspectionTests(unittest.IsolatedAsyncioTestCase):
    async def test_read_only_lookup(self):
        browser = MagicMock()
        browser.new_context = AsyncMock(return_value="context")
        browser.close = AsyncMock()
        playwright = MagicMock()
        playwright.chromium.launch = AsyncMock(return_value=browser)
        manager = MagicMock()
        manager.__aenter__ = AsyncMock(return_value=playwright)
        manager.__aexit__ = AsyncMock(return_value=False)
        module = types.ModuleType("patchright.async_api")
        module.async_playwright = lambda: manager
        request = {"expectedExternalId": "channel-1", "caption": "测试文案",
                   "submittedAt": "2026-12-18T01:00:00.000Z", "publicVisibilityRequested": True}
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account.json"
            account.write_text("{}")
            with patch.dict(sys.modules, {"patchright.async_api": module}), patch.object(
                    bridge, "channels_work_snapshot", new_callable=AsyncMock, return_value={"state": "private"}) as snapshot:
                result = await bridge.inspect_channels_result(account, request)
                self.assertEqual(result, {"state": "private"})
                args = snapshot.await_args
                self.assertEqual(args.args[:3], ("context", "channel-1", "测试文案"))
                self.assertIs(args.kwargs["public_requested"], False)
                self.assertEqual(args.kwargs["latest_at"] - args.kwargs["submitted_at"], 1800)
                browser.close.assert_awaited_once()

    async def test_invalid_request_does_not_open_browser(self):
        module = types.ModuleType("patchright.async_api")
        module.async_playwright = MagicMock()
        with patch.dict(sys.modules, {"patchright.async_api": module}):
            self.assertEqual(await bridge.inspect_channels_result(Path("missing"), {"submittedAt": None}), {"state": "unknown"})
            module.async_playwright.assert_not_called()


if __name__ == "__main__":
    unittest.main()
