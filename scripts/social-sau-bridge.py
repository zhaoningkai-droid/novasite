"""Local SAU bridge. One JSON request on stdin, one result marker on stdout.
Run only from a trusted, pinned SAU virtual environment. Never return session contents.
"""
import asyncio
import json
import os
import re
import sys
import time
from pathlib import Path


def channels_url(url):
    from urllib.parse import urlsplit
    parsed = urlsplit(url)
    return parsed if parsed.scheme == "https" and parsed.hostname == "channels.weixin.qq.com" else None


async def channels_session_state(page):
    url = channels_url(page.url)
    if not url:
        return "unknown"
    for frame in page.frames:
        from urllib.parse import urlsplit
        frame_url = urlsplit(frame.url)
        if frame_url.scheme == "https" and frame_url.hostname == "open.weixin.qq.com" and "qrconnect" in frame_url.path:
            return "expired"
        if frame != page.main_frame and not channels_url(frame.url):
            continue
        qr = frame.locator("div.login-qrcode-wrap:visible, div.qrcode-wrap:visible, img.qrcode:visible")
        if await qr.count() or await frame.get_by_text("微信扫码登录 视频号助手", exact=True).filter(visible=True).count():
            return "expired"
    if url.path == "/platform/post/create":
        draft_count = editor_count = 0
        for frame in page.frames:
            if not channels_url(frame.url):
                continue
            draft_count += await frame.get_by_role("button", name="保存草稿", exact=True).filter(visible=True).count()
            editor_count += await frame.locator("div.input-editor:visible").count()
        if draft_count == 1 and editor_count == 1:
            return "logged-in"
    return "unknown"


async def open_channels_editor(page, navigate=True):
    """Use the platform's client-side entry. Direct loading can leave an empty editor."""
    if navigate:
        await page.goto("https://channels.weixin.qq.com/platform", wait_until="domcontentloaded", timeout=45000)
    for _ in range(60):
        if not channels_url(page.url):
            return "unknown"
        status = await channels_session_state(page)
        if status == "expired":
            return status
        if status == "logged-in":
            return status
        entry = page.locator("button.weui-desktop-btn", has_text="发表视频").filter(visible=True)
        if await entry.count() == 1:
            await entry.click(timeout=5000)
            break
        await asyncio.sleep(0.5)
    else:
        return "unknown"
    for _ in range(60):
        status = await channels_session_state(page)
        if status != "unknown":
            return status
        await asyncio.sleep(0.5)
    return "unknown"


async def check_channels_session(account_file):
    from patchright.async_api import async_playwright
    if not account_file.is_file():
        return {"state": "expired"}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file))
            page = await context.new_page()
            return {"state": await open_channels_editor(page)}
        finally:
            await browser.close()


async def channels_draft_readiness(page):
    """Inspect controls only. Never select a file or click a save/publish button."""
    status = await channels_session_state(page)
    if status != "logged-in":
        return {"state": "unavailable", "reason": "登录或编辑器尚未就绪"}
    video_inputs = 0
    for frame in page.frames:
        if not channels_url(frame.url):
            continue
        for field in await frame.locator('input[type="file"]').all():
            accept = (await field.get_attribute("accept") or "").lower()
            if not accept or "video" in accept or ".mp4" in accept:
                video_inputs += 1
    if video_inputs != 1:
        return {"state": "unavailable", "reason": "未找到唯一的视频上传入口"}
    labels = []
    for frame in page.frames:
        if not channels_url(frame.url):
            continue
        picker = frame.get_by_text("选择视频标注", exact=True).filter(visible=True)
        if await picker.count() == 1:
            await picker.click()
            options = frame.get_by_text(re.compile(r"^.{0,15}(?:AI|人工智能).{0,15}$", re.I)).filter(visible=True)
            labels.extend(await options.all_inner_texts())
    return {"state": "ready", "reason": "已找到视频上传、描述和保存草稿入口；尚未上传或保存",
            "aiLabelOptions": sorted(set(labels))}


async def check_channels_draft(account_file):
    from patchright.async_api import async_playwright
    if not account_file.is_file():
        return {"state": "unavailable", "reason": "请先登录视频号"}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file))
            page = await context.new_page()
            status = await open_channels_editor(page)
            if status != "logged-in":
                return {"state": "unavailable", "reason": "视频号登录失效" if status == "expired" else "编辑器未加载"}
            return await channels_draft_readiness(page)
        finally:
            await browser.close()


async def read_channels_identity(page, home=False):
    """Only accept explicit, unique platform identity labels on an authenticated page."""
    status = await channels_session_state(page)
    if home:
        url = channels_url(page.url)
        entry = page.locator("button.weui-desktop-btn", has_text="发表视频").filter(visible=True)
        if status == "expired":
            return {"state": status}
        if not url or url.path.rstrip("/") != "/platform" or await entry.count() != 1:
            return {"state": "unknown"}
        # The live homepage renders the identity as separate fields in its account card.
        # Restrict reads to that card so captions and the account-switch dialog cannot supply identity.
        card = page.locator(".finder-card.finder-info").filter(visible=True)
        if await card.count() == 1:
            identifier = card.locator(".finder-uniq-id").filter(visible=True)
            nickname = card.locator("h2.finder-nickname").filter(visible=True)
            if await identifier.count() != 1 or await nickname.count() != 1:
                return {"state": "unknown"}
            external_id = (await identifier.inner_text()).strip()
            name = (await nickname.inner_text()).strip()
            if re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", external_id) and 0 < len(name) <= 100:
                return {"state": "connected", "externalId": external_id, "nickname": name}
            return {"state": "unknown"}
        return {"state": "unknown"}
    elif status != "logged-in":
        return {"state": status}
    # The editor can contain user-controlled text. Read only outside editable regions.
    labels = page.locator("body *:not(script):not(style):not([contenteditable]):not([contenteditable] *)")
    ids = await page.get_by_text(re.compile(r"^视频号\s*ID[：:]\s*[A-Za-z0-9_.-]+$", re.I)).and_(labels).filter(visible=True).all_inner_texts()
    names = await page.get_by_text(re.compile(r"^视频号(?:名称|昵称)[：:]\s*\S+")).and_(labels).filter(visible=True).all_inner_texts()
    ids = set(x.strip() for x in ids)
    names = set(x.strip() for x in names)
    if len(ids) != 1 or len(names) != 1:
        return {"state": "unknown"}
    identifier = re.fullmatch(r"视频号\s*ID[：:]\s*([A-Za-z0-9_.-]+)", ids.pop(), re.I)
    name = re.fullmatch(r"视频号(?:名称|昵称)[：:]\s*(.+)", names.pop())
    if not identifier or not name or len(name.group(1).strip()) > 100:
        return {"state": "unknown"}
    return {"state": "connected", "externalId": identifier.group(1), "nickname": name.group(1).strip()}


async def channels_identity(account_file):
    from patchright.async_api import async_playwright
    if not account_file.is_file():
        return {"state": "expired"}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file))
            page = await context.new_page()
            status = await open_channels_editor(page)
            if status != "logged-in":
                return {"state": status}
            result = await read_channels_identity(page)
            if result["state"] == "connected":
                return result
            # The platform can render account information on the home header only.
            await page.goto("https://channels.weixin.qq.com/platform", wait_until="domcontentloaded", timeout=45000)
            for _ in range(40):
                result = await read_channels_identity(page, home=True)
                if result["state"] != "unknown":
                    return result
                await asyncio.sleep(0.5)
            return result
        finally:
            await browser.close()


async def channels_editor_frame(page):
    if await channels_session_state(page) != "logged-in":
        return None
    frames = []
    for frame in page.frames:
        if channels_url(frame.url) and await frame.locator("div.input-editor:visible").count() == 1:
            frames.append(frame)
    return frames[0] if len(frames) == 1 else None


async def select_channels_ai_label(frame):
    """Use the platform's optional video label picker when a declaration was requested."""
    selected = frame.get_by_text("含AI生成内容", exact=True).filter(visible=True)
    picker = frame.get_by_text("选择视频标注", exact=True).filter(visible=True)
    if await picker.count() != 1:
        return False
    await picker.click()
    if await selected.count() != 1:
        return False
    await selected.click()
    return await selected.count() == 1 and await picker.count() == 0


async def recheck_channels_identity(context, expected_id):
    """Check the live account in a separate tab without losing the uploaded form."""
    tab = await context.new_page()
    try:
        await tab.goto("https://channels.weixin.qq.com/platform", wait_until="domcontentloaded", timeout=45000)
        for _ in range(40):
            identity = await read_channels_identity(tab, home=True)
            if identity["state"] != "unknown":
                return identity.get("state") == "connected" and identity.get("externalId") == expected_id
            await asyncio.sleep(0.5)
        return False
    finally:
        await tab.close()


async def channels_success_notice(page):
    for frame in page.frames:
        if not channels_url(frame.url):
            continue
        try:
            notices = frame.locator(
                ".weui-desktop-toast:visible, .weui-desktop-tips:visible, "
                ".status-msg:visible, [role=alert]:visible"
            )
            for notice in await notices.all():
                if re.fullmatch(r"(?:发表成功|发布成功|视频发表成功|视频发布成功)[！!。]?",
                                (await notice.inner_text(timeout=1000)).strip()):
                    return True
        except Exception:
            continue
    return False


async def channels_work_snapshot(context, expected_id, caption, previous=None, submitted_at=None, public_requested=False, latest_at=None):
    """Read the account's video list without submitting a work.

    A new, unique, recent exact-caption row and the platform's visibility dialog
    are required. An inaccessible or ambiguous list cannot prove publication.
    Visibility changes require the separate explicit public_requested flag.
    """
    from datetime import datetime
    from zoneinfo import ZoneInfo
    tab = await context.new_page()
    try:
        await tab.goto("https://channels.weixin.qq.com/platform", wait_until="domcontentloaded", timeout=45000)
        identity = {"state": "unknown"}
        for _ in range(60):
            identity = await read_channels_identity(tab, home=True)
            if identity["state"] != "unknown":
                break
            await asyncio.sleep(0.5)
        if identity.get("state") != "connected" or identity.get("externalId") != expected_id:
            return None
        await tab.locator("a.finder-ui-desktop-menu__sub__link").first.hover(timeout=10000)
        video = tab.locator("a").filter(has_text=re.compile(r"^视频$"), visible=True)
        for _ in range(20):
            if await video.count() == 1:
                break
            await asyncio.sleep(0.25)
        else:
            return None
        await video.click(timeout=10000)
        await tab.wait_for_url("https://channels.weixin.qq.com/platform/post/list", timeout=10000)
        if not channels_url(tab.url) or channels_url(tab.url).path != "/platform/post/list":
            return None
        rows = tab.locator(".post-feed-item")
        empty = tab.get_by_text("暂无视频", exact=True).filter(visible=True)
        for _ in range(60):
            if await rows.count() or await empty.count() == 1:
                break
            await asyncio.sleep(0.5)
        else:
            return None
        normalize = lambda value: re.sub(r"\s+", " ", value).strip()
        matches = []
        for row in await rows.all():
            title = row.locator(".post-title")
            if await title.count() != 1 or normalize(await title.inner_text()) != normalize(caption):
                continue
            text = await row.inner_text()
            stamp = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})", text)
            if not stamp:
                return None
            try:
                moment = datetime(*map(int, stamp.groups()), tzinfo=ZoneInfo("Asia/Shanghai"))
            except ValueError:
                return None
            matches.append((moment.timestamp(), row))
        fingerprints = [stamp for stamp, _ in matches]
        if previous is None:
            return {"fingerprints": fingerprints}
        if submitted_at is None:
            return None
        fresh = [(stamp, row) for stamp, row in matches
                 if stamp >= int(submitted_at // 60) * 60 and stamp <= datetime.now().timestamp() + 120
                 and (latest_at is None or stamp <= latest_at)
                 and stamp not in previous]
        if len(fresh) != 1:
            return None
        row = fresh[0][1]
        row_text = await row.inner_text()
        if any(label in row_text for label in ("审核失败", "发表失败", "发布失败")):
            return {"state": "review-failed"}
        if "审核中" in row_text:
            return {"state": "pending"}
        await row.hover(timeout=10000)
        control = row.locator(".opr-item-wrap").filter(has_text="可见权限")
        if await control.count() != 1 or await control.locator(".opr-item").count() != 1:
            return None
        await control.locator(".opr-item").click(timeout=5000)
        # Opening this dialog is read-only. Its confirmation would change visibility.
        async def visibility_dialog_state():
            dialog = tab.locator(".weui-desktop-dialog__wrp:visible")
            public = dialog.get_by_text("设为仅自己可见", exact=True)
            private = dialog.get_by_text("设为公开可见", exact=True)
            for _ in range(20):
                if await dialog.count() == 1 and await public.count() == 1 and await private.count() == 0:
                    return "public"
                if await dialog.count() == 1 and await private.count() == 1 and await public.count() == 0:
                    return "private"
                await asyncio.sleep(0.25)
            return None
        state = await visibility_dialog_state()
        if state != "private" or public_requested is not True:
            return {"state": state} if state else None
        # The workbench explicitly confirmed public publication for this target.
        # Only the uniquely matched, newly created work may be changed.
        dialog = tab.locator(".weui-desktop-dialog__wrp:visible").filter(has_text="设为公开可见")
        confirm = dialog.get_by_text("确定", exact=True)
        if await dialog.count() != 1 or await confirm.count() != 1:
            return None
        await confirm.click(timeout=5000)
        await dialog.wait_for(state="hidden", timeout=10000)
        notice = tab.get_by_text("已设为公开可见", exact=True).filter(visible=True)
        await notice.wait_for(state="visible", timeout=5000)
        if await notice.count() != 1:
            return None
        # Reopen the same work's dialog to verify the resulting permission.
        await row.hover(timeout=10000)
        await control.locator(".opr-item").click(timeout=5000)
        return {"state": "public"} if await visibility_dialog_state() == "public" else None
    except Exception:
        return None
    finally:
        await tab.close()


async def inspect_channels_result(account_file, request):
    """Read-only advisory lookup. Never request a visibility change."""
    from datetime import datetime
    from patchright.async_api import async_playwright
    expected = request.get("expectedExternalId")
    caption = request.get("caption")
    try:
        submitted = datetime.fromisoformat(request["submittedAt"].replace("Z", "+00:00"))
        if submitted.tzinfo is None or not isinstance(expected, str) or not expected or not isinstance(caption, str) or not caption.strip():
            return {"state": "unknown"}
        stamp = submitted.timestamp()
    except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
        return {"state": "unknown"}
    if not account_file.is_file():
        return {"state": "expired"}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        try:
            context = await browser.new_context(storage_state=str(account_file))
            result = await channels_work_snapshot(context, expected, caption, previous=[],
                submitted_at=stamp, public_requested=False, latest_at=stamp + 1800)
            return {"state": (result or {}).get("state", "unknown")}
        finally:
            await browser.close()


async def inspect_douyin_cards(page, title, submitted_at):
    """Read candidate cards only. A title match is never a publication receipt."""
    from datetime import datetime
    from zoneinfo import ZoneInfo
    from urllib.parse import urlsplit
    await page.goto("https://creator.douyin.com/creator-micro/content/manage",
                    wait_until="domcontentloaded", timeout=45000)
    cards = page.locator('article[class*="creator-work-card-"]')
    await cards.first.wait_for(state="visible", timeout=20000)
    url = urlsplit(page.url)
    if url.scheme != "https" or url.netloc != "creator.douyin.com" or not url.path.startswith("/creator-micro/content/manage"):
        return "unknown"
    matches = []
    normalize = lambda value: re.sub(r"\s+", " ", value).strip()
    for card in await cards.all():
        heading = card.locator('button[class*="creator-work-card__title-"]')
        published = card.locator('[class*="creator-work-card__publish-"]')
        if await heading.count() != 1 or await published.count() != 1:
            continue
        if normalize(await heading.inner_text()) != normalize(title):
            continue
        label = await published.inner_text()
        stamp = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})", label)
        if not stamp:
            continue
        try:
            moment = datetime(*map(int, stamp.groups()), tzinfo=ZoneInfo("Asia/Shanghai")).timestamp()
        except ValueError:
            continue
        if int(submitted_at // 60) * 60 <= moment <= min(submitted_at + 1800, datetime.now().timestamp() + 120):
            matches.append(label)
    if len(matches) != 1:
        return "unknown"
    label = matches[0]
    if "私密" in label:
        return "private"
    if "审核中" in label:
        return "pending"
    if "审核失败" in label or "发布失败" in label:
        return "review-failed"
    return "matched"


async def inspect_douyin_result(account_file, request):
    from datetime import datetime
    from patchright.async_api import async_playwright
    try:
        submitted = datetime.fromisoformat(request["submittedAt"].replace("Z", "+00:00"))
        caption, expected = request["caption"], request["expectedExternalId"]
        if submitted.tzinfo is None or not isinstance(caption, str) or not caption.strip() or not isinstance(expected, str) or not expected:
            return {"state": "unknown"}
        stamp = submitted.timestamp()
    except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
        return {"state": "unknown"}
    if not account_file.is_file():
        return {"state": "expired"}
    title = caption.strip().splitlines()[0].strip()[:30]
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file))
            page = await context.new_page()
            identity = await read_douyin_identity(page)
            if identity.get("state") == "expired":
                return {"state": "expired"}
            if identity.get("state") != "connected" or identity.get("externalId") != expected:
                return {"state": "identity-mismatch"}
            return {"state": await inspect_douyin_cards(page, title, stamp)}
        except Exception:
            return {"state": "unknown"}
        finally:
            await browser.close()


def domestic_card_candidate(cards, title, submitted_at, submitted_until=None):
    """Match visible note cards by exact title and Shanghai publication minute."""
    from datetime import datetime
    from zoneinfo import ZoneInfo
    normalize = lambda value: re.sub(r"\s+", " ", value).strip()
    matches = []
    for card in cards:
        if normalize(card.get("title", "")) != normalize(title):
            continue
        stamp = re.fullmatch(r"\s*(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s*", card.get("time", ""))
        if not stamp:
            continue
        try:
            moment = datetime(*map(int, stamp.groups()), tzinfo=ZoneInfo("Asia/Shanghai")).timestamp()
        except ValueError:
            continue
        end = submitted_at + 1800 if submitted_until is None else int(submitted_until // 60) * 60
        if int(submitted_at // 60) * 60 <= moment <= end:
            matches.append(card)
    if len(matches) != 1:
        return "unknown"
    tags = matches[0].get("tags", [])
    if "未通过" in tags:
        return "review-failed"
    if "审核中" in tags:
        return "pending"
    if "私密" in tags:
        return "private"
    # A card without a review label does not prove public visibility.
    return "matched"


def domestic_card_result(cards, title, submitted_at, submitted_until, platform):
    """Return a candidate link only from the uniquely matched visible card."""
    from urllib.parse import urlsplit, urlunsplit
    state = domestic_card_candidate(cards, title, submitted_at, submitted_until)
    if state == "unknown":
        return {"state": state}
    matching = [card for card in cards if domestic_card_candidate([card], title, submitted_at, submitted_until) != "unknown"]
    if len(matching) != 1:
        return {"state": "unknown"}
    links = set()
    for href in matching[0].get("links", []):
        try:
            url = urlsplit(href)
            valid = (url.hostname == "www.kuaishou.com" and re.fullmatch(r"/short-video/[A-Za-z0-9_-]+/?", url.path)
                     if platform == "kuaishou" else url.hostname == "www.xiaohongshu.com" and
                     re.fullmatch(r"/(?:explore|discovery/item)/[A-Za-z0-9_-]+/?", url.path))
            if url.scheme == "https" and not url.username and not url.password and not url.port and valid:
                links.add(urlunsplit((url.scheme, url.netloc, url.path, url.query, "")))
        except (TypeError, ValueError):
            continue
    return {"state": state, **({"candidateUrl": links.pop()} if len(links) == 1 else {})}


def domestic_card_diagnostic(cards, title, submitted_at, submitted_until, platform):
    """Describe a failed match without returning other creators' titles or links."""
    result = domestic_card_result(cards, title, submitted_at, submitted_until, platform)
    if result["state"] != "unknown":
        return result
    normalize = lambda value: re.sub(r"\s+", " ", value).strip()
    titled = [card for card in cards if normalize(card.get("title", "")) == normalize(title)]
    if not cards or not any(normalize(card.get("title", "")) for card in cards):
        reason = "card-fields-unrecognized"
    elif not titled:
        reason = "title-not-found"
    else:
        in_window = [card for card in titled if domestic_card_candidate([card], title, submitted_at, submitted_until) != "unknown"]
        if len(in_window) > 1:
            reason = "multiple-matches"
        elif any(not re.fullmatch(r"\s*\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s*", card.get("time", "")) for card in titled):
            reason = "time-unrecognized"
        else:
            reason = "time-outside-window"
    return {"state": "unknown", "reason": reason}


async def inspect_xiaohongshu_cards(page, title, submitted_at, submitted_until=None, include_url=False):
    from urllib.parse import urlsplit
    await page.goto("https://creator.xiaohongshu.com/new/note-manager", wait_until="domcontentloaded", timeout=45000)
    tab = page.locator(".tab-item--active:visible")
    await tab.wait_for(state="visible", timeout=30000)
    all_tab = page.locator(".tab-item:visible").filter(has_text=re.compile(r"^全部(?:\s*\d+)?$"))
    if await all_tab.count() != 1:
        return {"state": "unknown", "reason": "list-unavailable"} if include_url else "unknown"
    await all_tab.click()
    active = page.locator(".tab-item--active:visible").filter(has_text=re.compile(r"^全部(?:\s*\d+)?$"))
    await active.wait_for(state="visible", timeout=10000)
    cards = page.locator(".note-card:visible")
    try:
        await cards.first.wait_for(state="visible", timeout=20000)
    except Exception:
        if include_url:
            return {"state": "unknown", "reason": "list-unavailable"}
        raise
    url = urlsplit(page.url)
    if url.scheme != "https" or url.hostname != "creator.xiaohongshu.com" or url.path.rstrip("/") != "/new/note-manager":
        return {"state": "unknown", "reason": "page-unavailable"} if include_url else "unknown"
    read_cards = """els => els.map(e => ({
        title: e.querySelector('.note-card__title')?.innerText || '',
        time: e.querySelector('.note-card__time')?.innerText || '',
        tags: [...e.querySelectorAll('[class*="note-card__tag"]')].map(t => t.innerText.trim()),
        links: [...e.querySelectorAll('a[href]')].map(a => a.href)
    }))"""
    await domestic_editor_evidence(page, "xiaohongshu", "works")
    values = await cards.evaluate_all(read_cards)
    if include_url:
        # Creator lists may load additional cards on scroll or recycle DOM nodes.
        # Preserve the largest observed multiplicity of each card for ambiguity checks.
        import json
        from collections import Counter
        seen = Counter(json.dumps(v, sort_keys=True) for v in values)
        unchanged = 0
        for _ in range(6):
            if not await cards.count():
                break
            await page.evaluate("""() => {
                const items = [...document.querySelectorAll('.note-card')].filter(e => e.getClientRects().length);
                const e = items[items.length - 1];
                if (!e) return;
                let p = e.parentElement;
                while (p && p !== document.body) {
                    const s = getComputedStyle(p);
                    if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) break;
                    p = p.parentElement;
                }
                const scroller = p && p !== document.body ? p : document.scrollingElement;
                if (scroller) scroller.scrollBy(0, Math.max(scroller.clientHeight * 0.8, 600));
            }""")
            await page.wait_for_timeout(800)
            url = urlsplit(page.url)
            if url.scheme != "https" or url.hostname != "creator.xiaohongshu.com" or url.path.rstrip("/") != "/new/note-manager":
                return {"state": "unknown", "reason": "page-unavailable"}
            current = Counter(json.dumps(v, sort_keys=True) for v in await cards.evaluate_all(read_cards))
            combined = seen | current
            unchanged = unchanged + 1 if combined == seen else 0
            seen = combined
            if unchanged >= 2:
                break
        values = [json.loads(v) for v, count in seen.items() for _ in range(count)]
    return (domestic_card_diagnostic(values, title, submitted_at, submitted_until, "xiaohongshu") if include_url else
            domestic_card_candidate(values, title, submitted_at, submitted_until))


def kuaishou_confirmed_card(values, caption, start, end):
    # The pending tab also says 已发布. Require the fresh management list
    # to show published metrics on the unique matching post.
    if domestic_card_candidate(values, caption, start, end) != "matched":
        return False
    return any(card.get("tags") == ["已发布"] and card.get("metrics") is True and
               domestic_card_candidate([card], caption, start, end) == "matched" for card in values)


async def inspect_kuaishou_cards(page, title, submitted_at, submitted_until=None, include_url=False, confirm=False):
    from urllib.parse import urlsplit
    await page.goto("https://cp.kuaishou.com/article/manage/video", wait_until="domcontentloaded", timeout=45000)
    cards = page.locator(".video-item:visible")
    try:
        await cards.first.wait_for(state="visible", timeout=30000)
    except Exception:
        if include_url:
            return {"state": "unknown", "reason": "list-unavailable"}
        raise
    url = urlsplit(page.url)
    if url.scheme != "https" or url.hostname != "cp.kuaishou.com" or url.path.rstrip("/") != "/article/manage/video":
        return "unknown"
    await domestic_editor_evidence(page, "kuaishou", "works")
    values = await cards.evaluate_all(r"""els => els.map(e => ({
        metrics: !/私密|仅自己|好友可见|待发布|审核中|未通过/.test(e.innerText) &&
          [...e.querySelectorAll('span,div')].filter(n => n.getClientRects().length &&
            /^\d[\d,]*$/.test([...n.childNodes].filter(t => t.nodeType === 3).map(t => t.textContent).join('').trim()) && !n.closest('.video-item__detail__row__title')).length >= 3,
        title: e.querySelector('.video-item__detail__row__title')?.innerText || '',
        time: e.querySelector('.video-item__detail__row__date')?.innerText || '',
        tags: [e.querySelector('.video-item__detail__row__status')?.innerText.trim() || ''],
        links: [...e.querySelectorAll('a[href]')].map(a => a.href)
    }))""")
    if confirm:
        return kuaishou_confirmed_card(values, title, submitted_at, submitted_until)
    if include_url:
        result = domestic_card_diagnostic(values, title, submitted_at, submitted_until, "kuaishou")
        if kuaishou_confirmed_card(values, title, submitted_at, submitted_until):
            result["publishedCard"] = True
        return result
    return domestic_card_candidate(values, title, submitted_at, submitted_until)


async def inspect_kuaishou_result(account_file, request):
    """Read the creator's work list after checking the current account identity."""
    from datetime import datetime
    from patchright.async_api import async_playwright
    try:
        submitted = datetime.fromisoformat(request["submittedAt"].replace("Z", "+00:00"))
        until = datetime.fromisoformat(request["submittedUntil"].replace("Z", "+00:00"))
        caption, expected = request["caption"], request["expectedExternalId"]
        if (submitted.tzinfo is None or until.tzinfo is None or not 0 <= (until-submitted).total_seconds() <= 2700
                or not isinstance(caption, str) or not caption.strip() or not isinstance(expected, str) or not expected):
            return {"state": "unknown"}
    except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
        return {"state": "unknown"}
    if not account_file.is_file():
        return {"state": "expired"}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file), timezone_id="Asia/Shanghai")
            page = await context.new_page()
            observe_kuaishou_identity(page)
            # The list page also exposes the creator account menu.
            await page.goto("https://cp.kuaishou.com/article/manage/video", wait_until="domcontentloaded", timeout=45000)
            identity = {"state": "unknown"}
            for _ in range(20):
                if "passport.kuaishou.com" in page.url or "/login" in page.url:
                    return {"state": "expired"}
                identity = await kuaishou_current_identity(page)
                if identity.get("state") == "connected":
                    break
                await asyncio.sleep(0.5)
            identity_error = kuaishou_inspect_identity_error(identity, expected)
            if identity_error:
                return {"state": identity_error, **({"reason": identity.get("reason")} if identity_error == "identity-unverified" else {})}
            result = await inspect_kuaishou_cards(page, caption.strip().splitlines()[0].strip(), submitted.timestamp(), until.timestamp(), True)
            identity = await kuaishou_current_identity(page)
            identity_error = kuaishou_inspect_identity_error(identity, expected)
            if identity_error:
                return {"state": identity_error, **({"reason": identity.get("reason")} if identity_error == "identity-unverified" else {})}
            return result if isinstance(result, dict) else {"state": result}
        except Exception:
            return {"state": "unknown", "reason": "page-unavailable"}
        finally:
            await browser.close()


def domestic_inspect_identity_error(identity, expected):
    """An unreadable identity does not establish that a different account is logged in."""
    if identity.get("state") != "connected" or not identity.get("externalId"):
        return "identity-unverified"
    return None if identity["externalId"] == expected else "identity-mismatch"


def kuaishou_inspect_identity_error(identity, expected):
    return domestic_inspect_identity_error(identity, expected)


async def xiaohongshu_inspect_identity(page):
    from urllib.parse import urlsplit
    await page.goto(DOMESTIC_URLS["xiaohongshu"], wait_until="domcontentloaded", timeout=45000)
    if "/login" in urlsplit(page.url).path:
        return {"state": "expired"}
    # The identity probe already waits for the creator response. Repeating
    # it in a loop can exceed the entire bridge timeout.
    upload = page.locator("div[class^='upload-content'] input.upload-input")
    try:
        await upload.wait_for(state="attached", timeout=15000)
    except Exception:
        return ({"state": "expired"} if "/login" in urlsplit(page.url).path else
                {"state": "unknown", "reason": "upload-unavailable"})
    return await domestic_page_identity("xiaohongshu", page)


async def inspect_xiaohongshu_result(account_file, request):
    """Read creator cards without submitting or changing visibility."""
    from datetime import datetime
    from patchright.async_api import async_playwright
    try:
        submitted = datetime.fromisoformat(request["submittedAt"].replace("Z", "+00:00"))
        until = datetime.fromisoformat(request["submittedUntil"].replace("Z", "+00:00"))
        caption, expected = request["caption"], request["expectedExternalId"]
        if (submitted.tzinfo is None or until.tzinfo is None or not 0 <= (until-submitted).total_seconds() <= 2700
                or not isinstance(caption, str) or not caption.strip() or not isinstance(expected, str) or not expected):
            return {"state": "unknown"}
    except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
        return {"state": "unknown"}
    if not account_file.is_file():
        return {"state": "expired"}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file), timezone_id="Asia/Shanghai")
            page = await context.new_page()
            before = await xiaohongshu_inspect_identity(page)
            if before.get("state") == "expired":
                return {"state": "expired"}
            identity_error = domestic_inspect_identity_error(before, expected)
            if identity_error:
                return {"state": identity_error, **({"reason": before.get("reason")} if identity_error == "identity-unverified" else {})}
            result = await inspect_xiaohongshu_cards(page, caption.strip().splitlines()[0][:20], submitted.timestamp(), until.timestamp(), True)
            after = await xiaohongshu_inspect_identity(page)
            if after.get("state") == "expired":
                return {"state": "expired"}
            identity_error = domestic_inspect_identity_error(after, expected)
            if identity_error:
                return {"state": identity_error, **({"reason": after.get("reason")} if identity_error == "identity-unverified" else {})}
            return result if isinstance(result, dict) else {"state": result}
        except Exception:
            return {"state": "unknown", "reason": "page-unavailable"}
        finally:
            await browser.close()


async def wait_channels_submission(page, timeout=90, verification_timeout=300):
    """Wait for an explicit platform acknowledgement after the single click.

    Navigation and upload completion alone do not establish publication.
    """
    clock = asyncio.get_running_loop().time
    deadline = clock() + timeout
    hard_deadline = deadline + verification_timeout
    verifying = False
    while clock() < deadline:
        if await channels_success_notice(page):
            if verifying:
                print("NOVASITE_SOCIAL_VERIFICATION_CLEARED", flush=True)
            return {"state": "published", "platformAck": True}
        verification = False
        for frame in page.frames:
            if not channels_url(frame.url):
                continue
            try:
                if await frame.locator("div.weui-desktop-dialog__wrp:visible", has_text="实名验证").count():
                    verification = True
            except Exception:
                # The platform may replace a frame during navigation.
                continue
        if verification != verifying:
            verifying = verification
            deadline = min(hard_deadline, clock() + (verification_timeout if verifying else timeout))
            print("NOVASITE_SOCIAL_VERIFICATION_REQUIRED" if verifying else
                  "NOVASITE_SOCIAL_VERIFICATION_CLEARED", flush=True)
        if not verifying:
            for frame in page.frames:
                if not channels_url(frame.url):
                    continue
                try:
                    errors = await frame.locator(".status-msg.error:visible").all_inner_texts()
                    if any(text.strip() in ("发表失败", "发布失败", "视频发表失败") for text in errors):
                        return {"state": "unknown", "reason": "平台提示发表失败，请先核实作品管理，勿重复发布"}
                except Exception:
                    continue
        await asyncio.sleep(0.5)
    return {"state": "unknown", "reason": "发表后未收到平台成功回执，请核实作品管理，勿重复发布"}


async def publish_channels_page(page, request, file, title, caption):
    """One upload and one submit at most. Only called after explicit sending gates."""
    submitted = False
    stage = "复核视频号身份"
    try:
        await page.goto("https://channels.weixin.qq.com/platform", wait_until="domcontentloaded", timeout=45000)
        identity = {"state": "unknown"}
        for _ in range(40):
            identity = await read_channels_identity(page, home=True)
            if identity["state"] != "unknown":
                break
            await asyncio.sleep(0.5)
        if identity.get("state") != "connected" or identity.get("externalId") != request.get("expectedExternalId"):
            return stopped("视频号登录失效或账号身份与计划不一致")
        if await open_channels_editor(page, navigate=False) != "logged-in":
            return stopped("视频号编辑器未就绪")
        frame = await channels_editor_frame(page)
        if not frame:
            return stopped("视频号编辑器不唯一")
        fields = frame.locator('input[type="file"]')
        candidates = []
        for field in await fields.all():
            accept = (await field.get_attribute("accept") or "").lower()
            if not accept or "video" in accept or ".mp4" in accept:
                candidates.append(field)
        if len(candidates) != 1:
            return stopped("未找到唯一的视频上传入口")
        stage = "上传视频"
        print("NOVASITE_SOCIAL_STAGE=upload", flush=True)
        await candidates[0].set_input_files(file)
        stage = "填写文案"
        print("NOVASITE_SOCIAL_STAGE=caption", flush=True)
        editor = frame.locator("div.input-editor")
        await editor.fill(caption)
        short = frame.locator('input[placeholder="填写短标题有机会获得更多流量"]')
        if await short.count() != 1:
            return stopped("未找到唯一的短标题输入框")
        await short.fill(title)
        # Never dismiss account switching or security dialogs automatically.
        deadline = asyncio.get_running_loop().time() + 300
        while asyncio.get_running_loop().time() < deadline:
            if await frame.locator("div.status-msg.error:visible").count():
                return stopped("视频号上传失败，请检查视频")
            verification = False
            for candidate in page.frames:
                if channels_url(candidate.url) and await candidate.locator(
                    "div.weui-desktop-dialog__wrp:visible", has_text="实名验证").count():
                    verification = True
            if verification:
                print("NOVASITE_SOCIAL_VERIFICATION_REQUIRED", flush=True)
                while asyncio.get_running_loop().time() < deadline:
                    await asyncio.sleep(1)
                    active = False
                    for candidate in page.frames:
                        if channels_url(candidate.url) and await candidate.locator(
                            "div.weui-desktop-dialog__wrp:visible", has_text="实名验证").count():
                            active = True
                    if not active:
                        print("NOVASITE_SOCIAL_VERIFICATION_CLEARED", flush=True)
                        break
                else:
                    return stopped("视频号本人验证超时，未点击发表")
                continue
            for candidate in page.frames:
                if channels_url(candidate.url) and await candidate.locator(".changeAccount-dialog:visible, .common-dialog:visible").count():
                    return stopped("视频号出现账号切换确认，请在平台核实后重新操作")
            button = frame.get_by_role("button", name="发表", exact=True)
            if await button.count() == 1 and await button.is_visible() and await button.is_enabled():
                classes = await button.get_attribute("class") or ""
                if "disabled" not in classes:
                    break
            await asyncio.sleep(1)
        else:
            return stopped("视频号上传未完成，未点击发表")
        stage = "复核发布表单"
        if not await recheck_channels_identity(page.context, request.get("expectedExternalId")):
            return stopped("视频号发布前身份无法核实或已切换，未点击发表")
        if (await channels_session_state(page) != "logged-in" or not channels_url(page.url) or not channels_url(frame.url) or
            (await editor.inner_text()).strip() != caption.strip() or await short.input_value() != title):
            return stopped("视频号发布表单已变化")
        if (request.get("aiGenerated") is True and request.get("selectOptionalAiDeclaration") is True
                and request.get("skipOptionalAiDeclaration") is not True):
            if not await select_channels_ai_label(frame):
                return stopped("视频号 AI 内容声明尚未核实")
        await button.click(trial=True, timeout=5000)
        if request.get("dryRun") is True:
            return {"state": "ready", "reason": "模拟表单检查通过，未点击发表"}
        if await channels_success_notice(page):
            return stopped("页面已有发布成功提示，未点击发表")
        baseline = await channels_work_snapshot(page.context, request.get("expectedExternalId"), caption)
        if baseline is None:
            return stopped("无法核对视频号作品列表，未点击发表")
        # The original form and account must still be the selected ones after the check.
        if (await channels_session_state(page) != "logged-in" or not channels_url(frame.url) or
            (await editor.inner_text()).strip() != caption.strip() or await short.input_value() != title or
            not await recheck_channels_identity(page.context, request.get("expectedExternalId"))):
            return stopped("视频号发布前身份或表单变化，未点击发表")
        import time
        submitted_at = time.time()
        print("NOVASITE_SOCIAL_STAGE=submit", flush=True)
        submitted = True
        await button.click(timeout=5000)
        receipt = await wait_channels_submission(page)
        verified = await channels_work_snapshot(page.context, request.get("expectedExternalId"), caption,
                                               baseline["fingerprints"], submitted_at,
                                               request.get("publicVisibilityRequested") is True)
        if verified and verified.get("state") == "public":
            return {"state": "published", "platformAck": True, "visibilityVerified": True}
        if verified and verified.get("state") == "private":
            return {"state": "unknown", "reason": "视频号作品仅自己可见，请核实后在平台设为公开，勿重复发布"}
        if verified and verified.get("state") == "pending":
            return {"state": "unknown", "reason": "视频号作品审核中，请等待平台审核，勿重复发布"}
        if verified and verified.get("state") == "review-failed":
            return {"state": "unknown", "reason": "视频号作品显示审核或发表失败，请核实平台状态，勿重复发布"}
        return {"state": "unknown", "reason": receipt.get("reason") or "视频号公开状态未核实，请查看作品管理，勿重复发布"}
    except Exception:
        if submitted:
            return {"state": "unknown", "reason": "发表后结果不明，请核实作品管理"}
        return stopped("未点击发表，失败步骤：" + stage)


async def channels_publish_session(account_file, request, file, title, caption):
    from patchright.async_api import async_playwright
    if not account_file.is_file():
        return stopped("视频号登录已失效，请重新授权")
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=False, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file))
            return await publish_channels_page(await context.new_page(), request, file, title, caption)
        finally:
            await browser.close()


async def douyin_login_state(page):
    from urllib.parse import urlsplit
    url = urlsplit(page.url)
    if url.scheme != "https" or url.hostname != "creator.douyin.com":
        return "unknown"
    for marker in ("扫码登录", "手机号登录"):
        if await page.get_by_text(marker, exact=True).filter(visible=True).count():
            return "expired"
    if url.path == "/creator-micro/home" and await page.get_by_text(re.compile(r"抖音号[：:]")).first.is_visible():
        return "profile"
    return "unknown"


def platform_text(page, marker, exact=True):
    # Caption text and its nested hashtag spans are user content, never platform prompts.
    outside_editor = page.locator(':not([contenteditable], [contenteditable] *, textarea, input)')
    return page.get_by_text(marker, exact=exact).and_(outside_editor).filter(visible=True)


async def select_douyin_ai_declaration(page):
    entry = platform_text(page, "请选择自主声明")
    await entry.click(timeout=7000)
    dialog = page.locator(".semi-modal-content:visible, [role=dialog]:visible").filter(
        has_text="请选择声明类型").filter(has=page.locator("label.semi-radio"))
    # A role=dialog wrapper can contain a second .semi-modal-content node.
    modal = dialog.locator("label.semi-radio").filter(
        has=page.get_by_text("内容由AI生成", exact=True))
    await modal.click(timeout=7000)
    # Semi Radio may render a checked label while its underlying input stays unchecked.
    selected = dialog.locator("label.semi-radio-checked, label.semi-radio:has(input[type=radio]:checked)")
    await selected.filter(has=page.get_by_text("内容由AI生成", exact=True)).wait_for(state="visible", timeout=5000)
    if await selected.count() != 1:
        raise ValueError("Ambiguous declaration selection")
    confirm = dialog.locator("button:visible").filter(has_text=re.compile(r"^\s*确\s*定\s*$"))
    await confirm.click(timeout=7000)
    await dialog.first.wait_for(state="hidden", timeout=7000)
    await entry.first.wait_for(state="hidden", timeout=7000)


async def selected_option(page, name):
    # A visible alternative alone proves nothing about the current setting.
    custom = page.locator("label[data-checked]:visible").filter(has_text=re.compile(r"^\s*" + re.escape(name) + r"\s*$"))
    if await custom.count():
        if await custom.count() != 1 or await custom.get_attribute("data-checked") != "true":
            return False
        group = custom.locator("..")
        return (await custom.locator('input[type=checkbox]:checked').count() == 1 and
                await group.locator('label[data-checked=true]').count() == 1 and
                await group.locator('label[data-checked] input[type=checkbox]:checked').count() == 1)
    for role in ("radio", "option"):
        flag = {"checked": True} if role == "radio" else {"selected": True}
        option = page.get_by_role(role, name=name, exact=True, **flag)
        if await option.count() == 1:
            return True
    return False


async def check_douyin_form(page, editor, title_input, title, caption, ai_generated):
    if await title_input.input_value() != title:
        return "作品标题与计划不一致"
    if (await editor.inner_text()).replace("\u200b", "").strip() != caption:
        return "发布文案与计划不一致"
    if ai_generated:
        saved = platform_text(page, "内容由AI生成")
        if await saved.count() != 1 or await platform_text(page, "请选择自主声明").first.is_visible():
            return "未确认 AI 声明已回填"
    if not await selected_option(page, "公开"):
        return "未确认已选中公开范围"
    if not await selected_option(page, "立即发布"):
        return "未确认平台已选中立即发布"
    return None


DOUYIN_SIGNALS = (
    ("验证码", "页面要求安全验证"),
    ("确认发布", "页面要求二次确认"),
    ("请设置封面", "页面提示设置封面"),
    ("请选择自主声明", "页面仍要求选择自主声明"),
    ("上传失败", "页面提示上传失败"),
    ("审核中", "页面显示审核中"),
    ("发布失败", "页面提示发布失败"),
    ("发布成功", "页面提示发布成功，尚未核实作品"),
)


async def observe_douyin_submission(page, button, timeout=30000, assisted=False):
    # Start watching before the single click. Toasts may vanish before navigation times out.
    signals = []
    async def watch(marker, reason):
        locator = platform_text(page, marker, exact=False).first
        await locator.wait_for(state="visible", timeout=0)
        signals.append(reason)
        if assisted and marker == "验证码":
            print("NOVASITE_SOCIAL_VERIFICATION_REQUIRED", flush=True)
            await locator.wait_for(state="hidden", timeout=0)
            print("NOVASITE_SOCIAL_VERIFICATION_CLEARED", flush=True)

    watchers = [asyncio.create_task(watch(*signal)) for signal in DOUYIN_SIGNALS]
    fallback = "点击后结果不明，请核对作品管理"
    try:
        await button.click(timeout=15000)
        fallback = "已尝试一次发布，页面未跳转，请核对作品管理"
        await page.wait_for_url("https://creator.douyin.com/creator-micro/content/manage**",
                                wait_until="commit", timeout=480000 if assisted else timeout)
        fallback = "已跳转作品管理，请核对作品状态"
        if assisted:
            signals.clear()
    except Exception:
        pass
    finally:
        for task in watchers:
            task.cancel()
        await asyncio.gather(*watchers, return_exceptions=True)
    reason = signals[0] + "，请核对作品管理" if signals else fallback
    return {"state": "unknown", "reason": reason}


async def read_douyin_identity(page, assisted=False):
    from patchright.async_api import TimeoutError as BrowserTimeout
    await page.goto("https://creator.douyin.com/creator-micro/home", wait_until="domcontentloaded", timeout=45000)
    await wait_douyin_verification(page, assisted)
    try:
        await page.get_by_text(re.compile(r"抖音号[：:]")).first.wait_for(timeout=20000)
    except BrowserTimeout:
        pass
    status = await douyin_login_state(page)
    if status != "profile":
        return {"state": status}
    lines = [line.strip() for line in (await page.locator("body").inner_text()).splitlines() if line.strip()]
    markers = [i for i, line in enumerate(lines) if re.match(r"抖音号[：:]", line)]
    if len(markers) != 1 or not markers[0]:
        return {"state": "unknown"}
    index = markers[0]
    match = re.fullmatch(r"抖音号[：:]\s*([A-Za-z0-9_.-]+)", lines[index])
    if not match:
        return {"state": "unknown"}
    return {"state": "connected", "externalId": match.group(1), "nickname": lines[index-1][:100]}


def stopped(reason):
    return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False, "reason": reason}


async def douyin_session(account_file, request, file=None, title=None, caption=None):
    from patchright.async_api import async_playwright
    if not account_file.is_file():
        return {"state": "expired"} if request["action"] == "identity" else stopped("抖音登录已失效，请重新授权")
    async with async_playwright() as playwright:
        assisted = request["action"] in ("identity", "publish") and (request.get("assisted") is True or os.environ.get("SOCIAL_DOUYIN_ASSISTED") == "true")
        browser = await playwright.chromium.launch(headless=not assisted, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file))
            page = await context.new_page()
            if request["action"] == "identity":
                return await read_douyin_identity(page, assisted)
            return await publish_douyin_page(page, request, file, title, caption,
                                             deadline=600 if assisted else 330, assisted=assisted)
        finally:
            await browser.close()


def is_douyin_creator(page):
    from urllib.parse import urlsplit
    url = urlsplit(page.url)
    return url.scheme == "https" and url.netloc == "creator.douyin.com" and url.path.startswith("/creator-micro/content/")


async def wait_douyin_verification(page, assisted=False):
    # Only the operator can complete the platform challenge in the visible browser.
    challenge = platform_text(page, "验证码", exact=False).first
    if not await challenge.is_visible():
        return
    if not assisted:
        raise RuntimeError("verification requires visible browser")
    print("NOVASITE_SOCIAL_VERIFICATION_REQUIRED", flush=True)
    await challenge.wait_for(state="hidden", timeout=480000)
    print("NOVASITE_SOCIAL_VERIFICATION_CLEARED", flush=True)


async def set_douyin_first_frame_cover(page, file):
    """Use the first decoded video frame when the creator exposes a custom cover."""
    import subprocess
    import tempfile

    area = page.locator('[class*="cover-"]').filter(has=page.locator("img")).first
    if await area.count() and await area.is_visible():
        await area.hover(timeout=5000)
    entries = []
    for label in ("编辑封面", "选择封面", "设置封面"):
        entry = page.get_by_text(label, exact=True).filter(visible=True)
        if await entry.count() == 1:
            entries.append(entry)
    if not entries:
        return False  # The platform chooses a frame when no custom control is exposed.
    if len(entries) != 1:
        raise ValueError("ambiguous cover entry")
    await entries[0].click(timeout=5000)
    modal = page.locator("div.dy-creator-content-modal").filter(visible=True)
    await modal.wait_for(state="visible", timeout=8000)
    with tempfile.TemporaryDirectory(prefix="novasite-cover-") as directory:
        image = str(Path(directory) / "first-frame.jpg")
        def extract():
            subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(file),
                            "-map", "0:V:0", "-frames:v", "1", "-q:v", "2", image],
                           check=True, capture_output=True, timeout=30)
            probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                    "-show_entries", "stream=width,height", "-of", "json", image],
                                   check=True, capture_output=True, timeout=10)
            stream = json.loads(probe.stdout)["streams"][0]
            return stream["height"] >= stream["width"]
        portrait = await asyncio.to_thread(extract)
        tab = modal.get_by_text("设置竖封面" if portrait else "设置横封面", exact=True)
        if await tab.count() == 1 and await tab.is_visible():
            await tab.click(timeout=5000)
        upload = modal.locator('.semi-upload:has(.semi-upload-drag-area-main-text) input.semi-upload-hidden-input')
        if await upload.count() != 1:
            raise ValueError("cover upload unavailable")
        await upload.set_input_files(image)
        finish = modal.get_by_role("button", name="完成", exact=True)
        await finish.wait_for(state="visible", timeout=10000)
        for _ in range(40):
            if await finish.count() == 1 and await finish.is_enabled() and "semi-button-disabled" not in (await finish.get_attribute("class") or ""):
                break
            await asyncio.sleep(0.5)
        else:
            raise ValueError("cover processing incomplete")
        await finish.click(timeout=5000)
        await modal.wait_for(state="hidden", timeout=10000)
    return True


async def publish_douyin_page(page, request, file, title, caption, deadline=330, assisted=False):
    from patchright.async_api import TimeoutError as BrowserTimeout
    stage = "复核账号"
    submitted = False
    try:
        async with asyncio.timeout(deadline):
            verified = await read_douyin_identity(page, assisted)
            if verified.get("state") == "expired":
                return stopped("抖音登录已失效，请重新授权")
            if verified.get("state") != "connected" or not verified.get("externalId"):
                return stopped("未能读取抖音账号身份，请检查登录状态")
            if verified["externalId"] != request.get("expectedExternalId"):
                return stopped("抖音登录账号与计划不一致")
            stage = "打开页面"
            await page.goto("https://creator.douyin.com/creator-micro/content/upload", wait_until="domcontentloaded", timeout=45000)
            upload = page.locator("input[type=file]").first
            await upload.wait_for(state="attached", timeout=30000)
            if not is_douyin_creator(page):
                return stopped("未点击发布，创作者页面地址异常")
            print("NOVASITE_SOCIAL_STAGE=upload", flush=True)
            stage = "上传视频"
            await upload.set_input_files(file)
            await page.get_by_text("重新上传", exact=True).first.wait_for(state="visible", timeout=90000)
            await wait_douyin_verification(page, assisted)
            stage = "设置首帧封面"
            try:
                await set_douyin_first_frame_cover(page, file)
            except Exception:
                return stopped("未点击发布，首帧封面设置失败，请检查平台封面入口及本地视频工具")
            stage = "填写标题"
            title_input = page.locator('input[placeholder*="填写作品标题"]').first
            await title_input.wait_for(state="visible", timeout=20000)
            await title_input.fill(title)
            print("NOVASITE_SOCIAL_STAGE=caption", flush=True)
            stage = "填写文案"
            editor = page.locator('div.zone-container[contenteditable="true"]').first
            await editor.wait_for(state="visible", timeout=20000)
            await editor.fill(caption)
            await editor.press("Escape")
            await editor.blur()
            declaration = platform_text(page, "请选择自主声明").first
            if await declaration.is_visible():
                if request.get("aiGenerated") is not True:
                    return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                            "reason": "请先确认作品的自主声明"}
                stage = "选择自主声明"
                await select_douyin_ai_declaration(page)
            await wait_douyin_verification(page, assisted)
            print("NOVASITE_SOCIAL_STAGE=check", flush=True)
            stage = "复核发布表单"
            problem = await check_douyin_form(page, editor, title_input, title, caption,
                                              request.get("aiGenerated") is True)
            if problem:
                return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                        "reason": "未点击发布，" + problem}
            button = page.get_by_role("button", name="发布", exact=True)
            if await button.count() != 1 or not await button.is_enabled():
                return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                        "reason": "发布按钮尚未就绪"}
            # A trial checks overlays and actionability without clicking.
            # Never repeat the actual click after an ambiguous result.
            stage = "检查发布按钮"
            await button.click(trial=True, timeout=5000)
            if not is_douyin_creator(page):
                return stopped("未点击发布，创作者页面地址异常")
            # The button may have been covered for several seconds while the form changed.
            await wait_douyin_verification(page, assisted)
            print("NOVASITE_SOCIAL_STAGE=check", flush=True)
            stage = "复核发布表单"
            problem = await check_douyin_form(page, editor, title_input, title, caption,
                                              request.get("aiGenerated") is True)
            if problem:
                return stopped("未点击发布，" + problem)
            stage = "检查发布按钮"
            if await button.count() != 1 or not await button.is_enabled():
                return stopped("发布按钮尚未就绪")
            if request.get("dryRun") is True:
                return {"state": "ready", "reason": "表单检查通过，未点击发布"}
            print("NOVASITE_SOCIAL_STAGE=submit", flush=True)
            stage = "提交并等待回执"
            submitted = True
            return await observe_douyin_submission(page, button, assisted=assisted)
    except (TimeoutError, BrowserTimeout):
        if submitted:
            return {"state": "unknown", "reason": "尝试提交后等待超时，请核对作品管理"}
        return stopped("未点击发布，等待超时：" + stage)
    except Exception:
        if submitted:
            return {"state": "unknown", "reason": "点击后结果不明，请核对作品管理"}
        return stopped("未点击发布，失败步骤：" + stage)


def domestic_profile_identity(platform, page_url, links):
    """Accept only a unique profile link in the creator navigation."""
    from urllib.parse import urljoin, urlsplit
    creators = {"kuaishou": "cp.kuaishou.com", "xiaohongshu": "creator.xiaohongshu.com"}
    profiles = {"kuaishou": ("www.kuaishou.com", r"/profile/([A-Za-z0-9_-]+)"),
                "xiaohongshu": ("www.xiaohongshu.com", r"/user/profile/([A-Za-z0-9_-]+)")}
    current = urlsplit(page_url)
    if current.scheme != "https" or current.hostname != creators.get(platform):
        return {"state": "unknown"}
    host, pattern = profiles[platform]
    candidates = set()
    for href, name in links:
        url = urlsplit(urljoin(page_url, href))
        match = re.fullmatch(pattern + r"/?", url.path)
        name = name.strip()
        if (url.scheme == "https" and url.hostname == host and match and 0 < len(name) <= 100
                and name not in ("个人主页", "我的主页", "我的", "个人中心")):
            candidates.add((match.group(1), name))
    if len(candidates) != 1:
        return {"state": "unknown"}
    external_id, nickname = candidates.pop()
    return {"state": "connected", "externalId": external_id, "nickname": nickname}


DOMESTIC_URLS = {"kuaishou": "https://cp.kuaishou.com/article/publish/video",
                 "xiaohongshu": "https://creator.xiaohongshu.com/publish/publish?from=homepage&target=video"}


async def domestic_navigation_identity(platform, page):
    links = await page.locator("header a[href]:visible, nav a[href]:visible").evaluate_all(
        "els => els.map(e => [e.href, (e.innerText || e.getAttribute('aria-label') || '').trim()])")
    identity = domestic_profile_identity(platform, page.url, links)
    if identity["state"] == "connected":
        return identity
    if platform == "xiaohongshu":
        return await xiaohongshu_current_identity(page)
    return await kuaishou_current_identity(page)


def xiaohongshu_identity_response(body):
    """Read the creator page's current-user response without retaining other fields."""
    data = body.get("data") if isinstance(body, dict) and body.get("success") is True else None
    if not isinstance(data, dict):
        return {"state": "unknown"}
    user_id, nickname = data.get("userId"), data.get("userName")
    if (isinstance(user_id, (str, int)) and not isinstance(user_id, bool) and
            re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", str(user_id)) and
            isinstance(nickname, str) and 0 < len(nickname.strip()) <= 100):
        return {"state": "connected", "externalId": str(user_id), "nickname": nickname.strip()}
    return {"state": "unknown"}


async def xiaohongshu_current_identity(page):
    """Check the same browser session through the creator's own account page.

    The publish page may omit a profile link. Observe the note manager's own
    current-user response in a separate page so the editor is preserved.
    """
    from urllib.parse import urlsplit
    origin = urlsplit(page.url)
    if origin.scheme != "https" or origin.hostname != "creator.xiaohongshu.com":
        return {"state": "unknown", "reason": "creator-page-unavailable"}
    probe = None
    result = {"state": "unknown"}
    tasks = set()
    generation = 0
    response_seen = False
    try:
        probe = await page.context.new_page()
        def navigated(frame):
            nonlocal generation, result, response_seen
            if frame == probe.main_frame:
                generation += 1
                result = {"state": "unknown"}
                response_seen = False
        async def read(response, current):
            nonlocal result, response_seen
            try:
                body = await response.json()
                if generation == current:
                    result = xiaohongshu_identity_response(body)
                    response_seen = True
            except Exception:
                pass
        def received(response):
            url = urlsplit(response.url)
            if (url.scheme == "https" and url.hostname == "creator.xiaohongshu.com" and
                    url.path == "/api/galaxy/user/info" and response.status == 200 and response.request.method == "GET"):
                task = asyncio.create_task(read(response, generation))
                tasks.add(task)
                task.add_done_callback(tasks.discard)
        probe.on("framenavigated", navigated)
        probe.on("response", received)
        await probe.goto("https://creator.xiaohongshu.com/new/note-manager", wait_until="domcontentloaded", timeout=15000)
        for _ in range(16):
            current = urlsplit(probe.url)
            if current.scheme != "https" or current.hostname != "creator.xiaohongshu.com" or "/login" in current.path:
                return {"state": "unknown", "reason": "creator-page-unavailable"}
            if result["state"] == "connected" and urlsplit(page.url).geturl() == origin.geturl():
                return result
            if response_seen:
                return {"state": "unknown", "reason": "account-response-unrecognized"}
            await asyncio.sleep(0.5)
        # The creator page can reuse cached account data without issuing a new
        # request. Read the same current-user endpoint in this browser session.
        if urlsplit(probe.url).hostname == "creator.xiaohongshu.com":
            body = await probe.evaluate("""async () => {
              const response = await fetch('/api/galaxy/user/info', {
                method:'GET', credentials:'same-origin', signal:AbortSignal.timeout(5000)
              });
              return response.ok ? await response.json() : null;
            }""")
            identity = xiaohongshu_identity_response(body)
            if identity.get("state") == "connected" and urlsplit(page.url).geturl() == origin.geturl():
                return identity
    except Exception:
        pass
    finally:
        if probe:
            try:
                await probe.close()
            except Exception:
                pass
        for task in tasks:
            task.cancel()
    return {"state": "unknown", "reason": "account-response-unavailable"}


def observe_kuaishou_identity(page):
    """Observe only the response the creator page itself requests for its account menu."""
    from urllib.parse import urlsplit
    state = {"generation": 0, "identity": None}
    page._novasite_kuaishou_identity = state
    def navigated(frame):
        if frame == page.main_frame:
            state["generation"] += 1
            state["identity"] = None
    async def read(response, generation):
        try:
            body = await response.json()
            data = body.get("data") if isinstance(body, dict) else None
            if not isinstance(data, dict) or state["generation"] != generation:
                return
            user_id, nickname = data.get("userId"), data.get("userName")
            if (isinstance(user_id, (str, int)) and not isinstance(user_id, bool) and
                    re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", str(user_id)) and
                    isinstance(nickname, str) and 0 < len(nickname.strip()) <= 100):
                state["identity"] = {"state": "connected", "externalId": str(user_id), "nickname": nickname.strip()}
        except Exception:
            pass
    def response_received(response):
        url = urlsplit(response.url)
        if (url.scheme == "https" and url.hostname == "cp.kuaishou.com" and
                url.path == "/rest/v2/creator/pc/authority/account/current" and response.status == 200):
            asyncio.create_task(read(response, state["generation"]))
    page.on("framenavigated", navigated)
    page.on("response", response_received)


async def kuaishou_current_identity(page):
    """Require the visible account menu to agree with the observed current-account response."""
    from urllib.parse import urlsplit
    if urlsplit(page.url).scheme != "https" or urlsplit(page.url).hostname != "cp.kuaishou.com":
        return {"state": "unknown"}
    trigger = page.locator(".user-info-dpd:visible")
    if await trigger.count() != 1:
        return {"state": "unknown", "reason": "account-menu-unavailable"}
    state = getattr(page, "_novasite_kuaishou_identity", None)
    if not state:
        return {"state": "unknown", "reason": "account-response-unavailable"}
    opened = False
    try:
        menu = page.locator(".user-info-popper:visible")
        if not await menu.count():
            await trigger.click(timeout=5000)
            opened = True
        await menu.wait_for(state="visible", timeout=5000)
        name = menu.locator(".user-name:visible")
        if await name.count() != 1:
            return {"state": "unknown", "reason": "account-menu-unavailable"}
        shown_name = (await name.inner_text()).strip()
        identity = state.get("identity")
        if not identity:
            return {"state": "unknown", "reason": "account-response-unavailable", "visibleNickname": shown_name}
        if identity and identity["nickname"] == shown_name:
            return identity
        return {"state": "unknown", "reason": "account-name-unverified"}
    except Exception:
        pass
    finally:
        if opened:
            try:
                await trigger.click(timeout=5000)
            except Exception:
                pass
    return {"state": "unknown", "reason": "account-menu-unavailable"}


async def domestic_page_identity(platform, page):
    upload = page.locator("button[class^='_upload-btn']" if platform == "kuaishou" else
                          "div[class^='upload-content'] input.upload-input")
    if await upload.count() != 1:
        return {"state": "unknown"}
    return await domestic_navigation_identity(platform, page)


async def wait_domestic_verification(platform, page, expected, attempts=180, settle=True, after_submit=False):
    """Pause for visible platform challenges; the operator completes them in the browser."""
    challenge = page.locator('[role="dialog"]:visible, .ant-modal:visible, .d-modal:visible').filter(
        has_text=re.compile(r"安全验证|身份验证|短信验证|手机验证|请输入验证码|请完成验证"))
    challenge_frame = page.locator('iframe[title*="验证"]:visible, iframe[src*="captcha"]:visible')
    async def visible():
        return bool(await challenge.count() or await challenge_frame.count())
    def login_page():
        from urllib.parse import urlsplit
        url = urlsplit(page.url)
        return url.hostname == "passport.kuaishou.com" or "/login" in url.path

    # Give a challenge triggered by the upload time to appear.
    for _ in range(4 if settle else 1):
        if login_page() or await visible():
            break
        if settle:
            await asyncio.sleep(0.25)
    else:
        return
    print("NOVASITE_SOCIAL_VERIFICATION_REQUIRED", flush=True)
    for _ in range(attempts):
        if page.is_closed():
            raise ValueError("verification window closed")
        if not login_page() and not await visible():
            if after_submit:
                acknowledgment = platform_text(page, "发布成功")
                if await acknowledgment.count() == 1 and await acknowledgment.is_visible():
                    print("NOVASITE_SOCIAL_VERIFICATION_CLEARED", flush=True)
                    return
            identity = await domestic_navigation_identity(platform, page)
            if identity.get("externalId") == expected:
                print("NOVASITE_SOCIAL_VERIFICATION_CLEARED", flush=True)
                return
            if identity.get("state") == "connected":
                raise ValueError("account changed during verification")
        await asyncio.sleep(1)
    raise ValueError("verification incomplete or account changed")


async def wait_domestic_editor(platform, page, expected, locator, attempts=240):
    """Watch for late verification while the platform processes the upload."""
    for _ in range(attempts):
        await wait_domestic_verification(platform, page, expected, settle=False)
        if await locator.count() == 1 and await locator.is_visible():
            return
        await asyncio.sleep(0.5)
    raise TimeoutError("editor not ready")


async def kuaishou_caption_editor(page):
    """Find the description editor using its own label or placeholder."""
    direct = page.locator('textarea[placeholder*="描述"]:visible, '
                          '[contenteditable="true"][data-placeholder*="描述"]:visible, '
                          '[contenteditable="true"][aria-label*="描述"]:visible')
    if await direct.count() == 1:
        return direct
    labels = page.get_by_text(re.compile(r"^(?:作品|视频)?描述[：:]?$")).filter(visible=True)
    if await labels.count() != 1:
        return None
    for selector in (
            "xpath=following-sibling::*[self::textarea or @contenteditable='true'][1]",
            "xpath=ancestor::*[1]//*[self::textarea or @contenteditable='true']",
        "xpath=ancestor::*[2]//*[self::textarea or @contenteditable='true']"):
        candidate = labels.locator(selector).filter(visible=True)
        if await candidate.count() == 1:
            return candidate
    return None


async def wait_kuaishou_caption_editor(page, expected, attempts=240):
    for _ in range(attempts):
        await wait_domestic_verification("kuaishou", page, expected, settle=False)
        editor = await kuaishou_caption_editor(page)
        if editor is not None:
            return editor
        await asyncio.sleep(0.5)
    return None


async def domestic_identity(platform, account_file):
    from patchright.async_api import async_playwright
    if not account_file.is_file():
        return {"state": "expired"}
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True, channel="chromium")
        try:
            context = await browser.new_context(storage_state=str(account_file))
            page = await context.new_page()
            if platform == "kuaishou":
                observe_kuaishou_identity(page)
            await page.goto(DOMESTIC_URLS[platform], wait_until="domcontentloaded", timeout=45000)
            for _ in range(20):
                if "passport.kuaishou.com" in page.url or "/login" in page.url:
                    return {"state": "expired"}
                result = await domestic_page_identity(platform, page)
                if result["state"] == "connected":
                    return result
                await asyncio.sleep(0.5)
            return {"state": "unknown"}
        finally:
            await browser.close()


async def domestic_first_frame_cover(platform, page, file):
    """Use the creator's cover dialog when its known controls are available."""
    import subprocess
    import tempfile

    if platform == "kuaishou":
        label = page.get_by_text("封面设置", exact=True).filter(visible=True)
        if await label.count() == 0:
            return False
        if await label.count() != 1:
            raise ValueError("ambiguous cover entry")
        entry = label.locator("xpath=../following-sibling::div[1]").locator("div").first
    else:
        entry = page.locator("div.upload-cover:visible")
        if await entry.count() == 0:
            entry = page.locator("div.cover-plugin-preview div.default.pointer:visible")
        if await entry.count() == 0:
            return False
    if await entry.count() != 1:
        raise ValueError("ambiguous cover entry")
    await entry.click(timeout=5000)
    modal = page.locator('div[role="document"].ant-modal:visible' if platform == "kuaishou" else 'div.d-modal:visible')
    await modal.wait_for(state="visible", timeout=10000)
    if await modal.count() != 1:
        raise ValueError("ambiguous cover dialog")
    tab = modal.get_by_text("上传封面", exact=True)
    if await tab.count() != 1:
        raise ValueError("cover upload unavailable")
    await tab.click(timeout=5000)
    upload = modal.locator('input[type="file"]' if platform == "kuaishou" else 'input[type="file"][accept*="image"]')
    await upload.wait_for(state="attached", timeout=10000)
    if await upload.count() != 1:
        raise ValueError("ambiguous cover upload")
    with tempfile.TemporaryDirectory(prefix="novasite-cover-") as directory:
        image = str(Path(directory) / "first-frame.jpg")
        def extract():
            subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(file), "-map", "0:V:0",
                            "-frames:v", "1", "-q:v", "2", image], check=True, capture_output=True, timeout=30)
        await asyncio.to_thread(extract)
        await upload.set_input_files(image)
        confirm = modal.get_by_role("button", name="确认" if platform == "kuaishou" else "确定", exact=True)
        if platform == "xiaohongshu" and await confirm.count() == 0:
            confirm = modal.get_by_text("确定", exact=True)
        await confirm.wait_for(state="visible", timeout=10000)
        if await confirm.count() != 1:
            raise ValueError("ambiguous cover confirmation")
        await confirm.click(timeout=5000)
        await modal.wait_for(state="hidden", timeout=15000)
    return True


async def xiaohongshu_editor(page):
    editor = page.locator('.tiptap.ProseMirror[contenteditable="true"]')
    if await editor.count() == 0:
        editor = page.locator('p[data-placeholder*="输入正文描述"]')
    return editor


async def fill_xiaohongshu_caption(page, editor, caption):
    """Select only unique, existing topic suggestions. Leave other text unchanged."""
    await editor.click(timeout=10000)
    position = 0
    selected = False

    async def insert_text(text):
        if selected and text.startswith(" "):
            ends_with_space = await editor.evaluate("""el =>
              /\\s$/.test((el.closest('[contenteditable=true]') || el).textContent || '')""")
            if ends_with_space:
                text = text[1:]
        if text:
            await page.keyboard.insert_text(text)

    for match in re.finditer(r"(?<!\S)#[\w]+(?=\s|$)", caption):
        topic = match.group()
        await insert_text(caption[position:match.start()] + topic)
        candidate = None
        for _ in range(15):
            rows = await page.locator(".item").evaluate_all("""items => items.map((el, index) => ({
              index, visible: !!el.getClientRects().length, name: el.children[0]?.textContent?.trim(),
              detail: el.children[1]?.textContent?.trim()
            })).filter(row => row.visible && row.name && row.detail)""")
            hits = [row for row in rows if row.get("name") == topic]
            if len(hits) == 1 and "浏览" in hits[0].get("detail", "") and "新建" not in hits[0]["detail"]:
                candidate = hits[0]["index"]
                break
            if hits:
                break
            await asyncio.sleep(0.2)
        if candidate is not None:
            before = await editor.evaluate("el => (el.closest('[contenteditable=true]') || el).querySelectorAll('a.tiptap-topic').length")
            await page.locator(".item").nth(candidate).click(timeout=5000)
            after = await editor.evaluate("el => (el.closest('[contenteditable=true]') || el).querySelectorAll('a.tiptap-topic').length")
            if after != before + 1:
                raise ValueError("话题节点未确认")
            selected = True
        else:
            await page.keyboard.press("Escape")
        # A suggestion click can move focus away from the editor.
        await editor.evaluate("""el => {
          const root = el.closest('[contenteditable="true"]') || el;
          root.focus();
          const range = document.createRange(); range.selectNodeContents(root); range.collapse(false);
          const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
        }""")
        position = match.end()
    await insert_text(caption[position:])


async def read_xiaohongshu_caption(editor):
    """Read visible paragraphs and topic names without Tiptap's hidden labels."""
    return await editor.evaluate("""el => {
      const root = el.closest('[contenteditable="true"]') || el;
      const copy = root.cloneNode(true);
      for (const topic of copy.querySelectorAll('a.tiptap-topic')) {
        try {
          const name = JSON.parse(topic.getAttribute('data-topic') || '{}').name;
          if (typeof name === 'string' && name) topic.replaceWith(document.createTextNode('#' + name));
        } catch {}
      }
      copy.querySelectorAll('.content-hide').forEach(node => node.remove());
      copy.querySelectorAll('br.ProseMirror-trailingBreak').forEach(node => node.remove());
      copy.querySelectorAll('br').forEach(node => node.replaceWith(document.createTextNode('\\n')));
      const paragraphs = [...copy.children].filter(node => node.tagName === 'P');
      if (paragraphs.length && [...copy.childNodes].some(node =>
        !(node.nodeType === 1 && node.tagName === 'P') && node.textContent.trim())) return null;
      return (paragraphs.length ? paragraphs.map(node => node.textContent).join('\\n') : copy.textContent)
        .replace(/\\u00a0/g, ' ');
    }""")


async def wait_kuaishou_form_identity(page, attempts=20, interval=0.5):
    """The editor may navigate before its current-account response arrives."""
    identity = {"state": "unknown"}
    for attempt in range(attempts):
        if page.is_closed():
            break
        identity = await domestic_navigation_identity("kuaishou", page)
        if identity.get("state") == "connected":
            break
        if attempt + 1 < attempts:
            await asyncio.sleep(interval)
    if identity.get("reason") == "account-response-unavailable" and identity.get("visibleNickname"):
        # Upload navigation can discard the account response while retaining the
        # visible menu. Check the same browser session on the creator work page.
        probe = None
        try:
            probe = await page.context.new_page()
            observe_kuaishou_identity(probe)
            await probe.goto("https://cp.kuaishou.com/article/manage/video", wait_until="domcontentloaded", timeout=20000)
            for _ in range(10):
                candidate = await kuaishou_current_identity(probe)
                if candidate.get("state") == "connected":
                    if candidate.get("nickname") == identity["visibleNickname"]:
                        return candidate
                    return {"state": "unknown", "reason": "account-name-unverified"}
                await asyncio.sleep(0.5)
        except Exception:
            pass
        finally:
            if probe:
                await probe.close()
    return identity


async def check_domestic_form(platform, page, expected, caption):
    """Recheck identity and the prepared text before handing control to the operator."""
    identity = (await wait_kuaishou_form_identity(page) if platform == "kuaishou" else
                await domestic_navigation_identity(platform, page))
    if identity.get("state") != "connected" or not identity.get("externalId"):
        if platform == "kuaishou":
            reason = {
                "account-menu-unavailable": "账号菜单无法读取",
                "account-response-unavailable": "页面未返回账号信息",
                "account-name-unverified": "昵称与账号信息未能相互核实",
            }.get(identity.get("reason"))
            if reason:
                return "账号身份无法核实：" + reason
        return "账号身份无法核实"
    if identity["externalId"] != expected:
        return "账号与计划不一致"
    if platform == "kuaishou":
        editor = await kuaishou_caption_editor(page)
        if editor is None:
            return "无法定位快手描述编辑区"
    else:
        title = page.locator('input[placeholder*="填写标题"]')
        if await title.count() != 1 or await title.input_value() != caption.splitlines()[0][:20]:
            return "视频标题与计划不一致"
        editor = await xiaohongshu_editor(page)
    if await editor.count() != 1:
        return "无法核实发布文案"
    editable = editor.locator("xpath=ancestor-or-self::*[@contenteditable='true'][1]")
    if await editable.count() == 1:
        editor = editable
    normalize = lambda text: "\n".join(line.rstrip() for line in text.replace("\r\n", "\n").replace("\r", "\n").replace("\u200b", "").strip().split("\n"))
    actual = (await read_xiaohongshu_caption(editor) if platform == "xiaohongshu" else
              await editor.evaluate("el => el.tagName === 'TEXTAREA' ? el.value : el.innerText"))
    if not isinstance(actual, str) or normalize(actual) != normalize(caption):
        return "发布文案与计划不一致"
    return None


def domestic_confirmed_submit_allowed(request):
    import uuid
    workbench = request.get("workbenchConfirmedTargetId")
    if workbench:
        try:
            return (str(uuid.UUID(workbench)) == workbench.lower() and
                    request.get("publicVisibilityRequested") is True and
                    os.environ.get("SOCIAL_DOMESTIC_AUTO_SUBMIT_ENABLED") == "true" and
                    os.environ.get("SOCIAL_WORKER_ENABLED") == "true" and
                    os.environ.get("SOCIAL_WORKER_MODE") in ("manual", "scheduled"))
        except (ValueError, AttributeError, TypeError):
            return False
    target = request.get("confirmedTargetId")
    try:
        if not isinstance(target, str) or str(uuid.UUID(target)) != target.lower():
            return False
    except (ValueError, AttributeError):
        return False
    ids = lambda key: {v.strip().lower() for v in os.environ.get(key, "").split(",") if v.strip()}
    return (request.get("publicVisibilityRequested") is True and
            os.environ.get("SOCIAL_WORKER_MODE") == "manual" and
            target.lower() in ids("SOCIAL_WORKER_TARGET_IDS") and
            target.lower() in ids("SOCIAL_DOMESTIC_CONFIRMED_SUBMIT_TARGET_IDS"))


async def domestic_visibility_row(page):
    # Custom creator dropdowns can lack ARIA roles. Require a unique current
    # value paired with its own visibility label, never an open menu option.
    return await page.evaluate(r"""() => {
      const rows = new Set();
      const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
      const clean = e => (e.innerText || '').replace(/\s+/g, '').replace(/[：:]/g, '');
      const label = /^(谁可以看|谁可以看这篇笔记|权限设置|可见范围|笔记权限|观看权限|作品权限|公开设置|谁可以看到)$/;
      for (const el of document.querySelectorAll('div,span,label,p')) {
        if (el.closest('header,nav,aside,[contenteditable],dialog,[role=dialog],[role=listbox]') ||
            !visible(el) || !label.test(clean(el))) continue;
        let row = el.parentElement;
        for (let i=0; row && i<4; i++,row=row.parentElement) {
          const text = clean(row);
          if (text.length > 40) break;
          if (label.test(text)) continue;
          if (/^(公开|公开可见|所有人可见|所有人都可见|所有人可看)$/.test(text.slice(clean(el).length)) &&
              text.startsWith(clean(el)) && !row.querySelector('[role=option],input[type=radio]')) rows.add(row);
          break;
        }
      }
      if (!rows.size) {
        const controls = document.querySelectorAll('[class*="permission"],[class*="visibility"],[class*="select"],[class*="dropdown"],[role=combobox]');
        for (const el of controls) {
          if (!visible(el) || !/^(公开可见|所有人可见|公开)$/.test(clean(el)) ||
              el.closest('nav,aside,header,[contenteditable],[role=option],[role=listbox],[role=menu],dialog,[role=dialog],[class*=option],[class*=popover]') ||
              el.querySelector('[role=option],input[type=radio],[contenteditable]') ||
              !el.querySelector('svg,[class*=arrow],[class*=icon]')) continue;
          if (![...rows].some(row => row.contains(el))) rows.add(el);
        }
      }
      if (rows.size !== 1) return false;
      [...rows][0].scrollIntoView({block:'center'});
      return true;
    }""")


async def ensure_domestic_public(page):
    names = ("公开", "公开可见", "所有人可见")
    if await domestic_visibility_row(page):
        return True
    for name in names:
        if await selected_option(page, name):
            return True
        radio = page.get_by_role("radio", name=name, exact=True)
        if await radio.count() == 1 and await radio.is_visible():
            await radio.click(timeout=5000)
            return await selected_option(page, name)
    # Ant Design renders the selected value outside its combobox input.
    selects = page.locator(".ant-select:visible").filter(
        has=page.locator(".ant-select-selection-item").filter(has_text=re.compile(r"公开|私密|仅自己|部分可见|好友可见")))
    if await selects.count() == 1:
        value = selects.locator(".ant-select-selection-item")
        if await value.count() == 1 and (await value.inner_text()).strip() in names:
            return True
        await selects.click(timeout=5000)
        for name in names:
            option = page.locator(".ant-select-item-option:visible").filter(has_text=re.compile(r"^\s*" + re.escape(name) + r"\s*$"))
            if await option.count() == 1:
                await option.click(timeout=5000)
                return await value.count() == 1 and (await value.inner_text()).strip() == name
        await page.keyboard.press("Escape")
        return False
    # Some creator forms use a dropdown instead of radio buttons. Only open
    # an identifiable visibility control and require its selected value back.
    controls = page.get_by_role("combobox").filter(visible=True).filter(
        has_text=re.compile(r"公开|私密|仅自己|部分可见|好友可见"))
    if await controls.count() != 1:
        return False
    control = controls.first
    await control.click(timeout=5000)
    for name in names:
        option = page.get_by_role("option", name=name, exact=True).filter(visible=True)
        if await option.count() == 1:
            await option.click(timeout=5000)
            return (await control.inner_text()).strip() == name or await selected_option(page, name)
    await page.keyboard.press("Escape")
    return False


async def confirm_domestic_publish_dialog(page):
    """Confirm only an explicitly identified publish dialog, including Ant Design."""
    dialogs = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible, '
                           '.ant-modal-confirm-centered:visible, .d-modal:visible').filter(
        has_text=re.compile(r"确认(?:公开)?发布|确定发布|是否(?:确认)?发布|确定要发布|确认发表"))
    if await dialogs.count() != 1:
        return False
    buttons = dialogs.locator('button:visible, [role="button"]:visible').filter(
        has_text=re.compile(r"^\s*(?:确定|确认|发布|确认发布|确定发布|确认发表)\s*$"))
    if await buttons.count() != 1 or not await buttons.is_enabled():
        return False
    await buttons.click(timeout=5000)
    return True


async def observe_domestic_acknowledgment(page):
    """Remember a briefly visible platform toast even between browser polls."""
    await page.evaluate("""() => {
      const state = {seen:false, observer:null};
      const inspect = el => {
        if (!(el instanceof Element) || el.closest('[contenteditable],textarea,input')) return;
        if (el.textContent.trim() === '发布成功' && el.getClientRects().length &&
            getComputedStyle(el).visibility !== 'hidden') state.seen = true;
      };
      state.observer = new MutationObserver(changes => {
        for (const change of changes) {
          inspect(change.target.nodeType === 3 ? change.target.parentElement : change.target);
          for (const node of change.addedNodes) {
            inspect(node);
            if (node instanceof Element) node.querySelectorAll('*').forEach(inspect);
          }
        }
      });
      state.observer.observe(document.documentElement, {subtree:true, childList:true, characterData:true,
        attributes:true, attributeFilter:['hidden','class','style','aria-hidden']});
      window.__novasiteDomesticAck = state;
    }""")


async def domestic_editor_evidence(page, platform, phase):
    """Opt-in local diagnostics for scoped runs. Never capture login or challenge screens."""
    from urllib.parse import urlsplit
    folder = os.environ.get("SOCIAL_DOMESTIC_DIAGNOSTIC_DIR")
    if not folder or not os.environ.get("SOCIAL_WORKER_TARGET_IDS") or platform not in DOMESTIC_URLS:
        return
    try:
        root = Path(folder)
        if not root.is_absolute() or root.is_symlink() or root.stat().st_mode & 0o077:
            return
        url = urlsplit(page.url)
        if url.hostname != urlsplit(DOMESTIC_URLS[platform]).hostname or "/login" in url.path:
            return
        if await page.locator('iframe:visible').count() or await platform_text(page, "验证", exact=False).count():
            return
        if platform == "xiaohongshu" and phase == "stopped":
            await page.evaluate(r"""() => {
              const items = [...document.querySelectorAll('span,div,label,p')].filter(el =>
                el.getClientRects().length && !el.closest('[contenteditable]') &&
                /^(公开可见|公开|权限设置|谁可以看|更多设置|可见范围|所有人可见|仅自己可见)$/.test(el.innerText.trim()));
              items.at(-1)?.scrollIntoView({block:'center'});
            }""")
        await page.screenshot(path=str(root / (platform + "-" + phase + ".png")), full_page=True,
                              mask=[page.locator("header,nav,aside")], timeout=5000)
    except Exception:
        pass


async def domestic_ready_button(page, attempts=90):
    # The editor can appear before video processing enables the final action.
    for _ in range(attempts):
        if await platform_text(page, "上传失败", exact=False).count():
            return None, "视频上传失败"
        button = page.get_by_role("button", name=re.compile(r"^发\s*布$")).filter(visible=True)
        if not await button.count():
            button = platform_text(page, re.compile(r"^发\s*布$"), exact=False).and_(
                page.locator(":not(header, header *, nav, nav *, a, a *, [role=dialog] *)"))
        count = await button.count()
        if count > 1:
            return None, "找到多个发布按钮"
        if count == 1 and await button.is_enabled() and not await platform_text(page, "上传中", exact=False).count():
            if not await button.locator("xpath=ancestor-or-self::*[@disabled or @aria-disabled='true']").count():
                return button, None
        await asyncio.sleep(0.5)
    return None, "发布按钮尚未启用" if count else "未找到发布按钮"


async def kuaishou_post_click_receipt(page, expected, caption, clicked):
    from urllib.parse import urlsplit
    url = urlsplit(page.url)
    if (url.scheme, url.hostname, url.path.rstrip("/")) != ("https", "cp.kuaishou.com", "/article/manage/video"):
        return False
    probe = await page.context.new_page()
    try:
        observe_kuaishou_identity(probe)
        found = await inspect_kuaishou_cards(probe, caption, clicked, time.time(), confirm=True)
        return found is True and not kuaishou_inspect_identity_error(await kuaishou_current_identity(probe), expected)
    finally:
        await probe.close()


async def submit_domestic_confirmed(page, ai_generated, platform=None, expected=None, caption=None):
    """Click once after checking the visible public setting and any AI declaration."""
    if not await ensure_domestic_public(page):
        return {"state":"failed", "definitelyNotSubmitted":True, "retryable":False,
                "reason":"未核实公开范围，尚未点击发布"}
    if ai_generated:
        declaration = page.get_by_role("checkbox", name="内容由AI生成", exact=True)
        if await declaration.count() == 1 and await declaration.is_visible():
            await declaration.check(timeout=5000)
            if not await declaration.is_checked():
                return {"state":"failed", "definitelyNotSubmitted":True, "retryable":False,
                        "reason":"未核实 AI 内容声明，尚未点击发布"}
        elif any([await platform_text(page, label).count() for label in
                  ("请选择自主声明", "请选择声明类型", "内容由AI生成")]):
            # A visible declaration control that cannot be verified needs review.
            return {"state":"failed", "definitelyNotSubmitted":True, "retryable":False,
                    "reason":"未核实 AI 内容声明，尚未点击发布"}
        # No declaration control is offered on this form. The platform may
        # still require one after the click, in which case no click is repeated.
    button, issue = await domestic_ready_button(page)
    if issue:
        return {"state":"failed", "definitelyNotSubmitted":True, "retryable":False,
                "reason":issue + "，尚未点击发布"}
    notice = platform_text(page, "发布成功")
    if await notice.count() and await notice.first.is_visible():
        return {"state":"failed", "definitelyNotSubmitted":True, "retryable":False,
                "reason":"页面已有发布提示，无法确认本次回执，尚未点击发布"}
    await observe_domestic_acknowledgment(page)
    print("NOVASITE_SOCIAL_STAGE=submit", flush=True)
    # Once clicked, every error is ambiguous. Never click this button again.
    acknowledgment = asyncio.create_task(notice.first.wait_for(state="visible", timeout=0))
    try:
        # Start observing before the click so a short-lived platform toast is not missed.
        await asyncio.sleep(0)
        clicked = time.time()
        await button.click(timeout=7000)
        loop = asyncio.get_running_loop()
        deadline = loop.time() + 60
        confirmed_dialog = False
        while loop.time() < deadline:
            try:
                if await page.evaluate("() => Boolean(window.__novasiteDomesticAck?.seen)"):
                    break
            except Exception:
                pass  # Navigation can temporarily replace the document.
            if acknowledgment.done():
                acknowledgment.result()
                break
            if await notice.count() and await notice.first.is_visible():
                break
            if not confirmed_dialog:
                confirmed_dialog = await confirm_domestic_publish_dialog(page)
            if platform and expected:
                before = loop.time()
                await wait_domestic_verification(platform, page, expected, settle=False, after_submit=True)
                if loop.time() - before > 2:
                    # Allow the platform to respond after the operator finishes verification.
                    deadline = loop.time() + 60
            await asyncio.sleep(0.5)
        else:
            if not (platform == "kuaishou" and expected and caption and
                    await kuaishou_post_click_receipt(page, expected, caption, clicked)):
                raise TimeoutError("publication acknowledgment unavailable")
        return {"state":"published", "platformAck":True, "publicVisibilityConfirmed":True}
    except Exception:
        return {"state":"unknown", "reason":"已点击发布，未取得平台确认，请核实作品，勿重复发布"}
    finally:
        acknowledgment.cancel()
        await asyncio.gather(acknowledgment, return_exceptions=True)
        try:
            await page.evaluate("() => { window.__novasiteDomesticAck?.observer.disconnect(); delete window.__novasiteDomesticAck }")
        except Exception:
            pass


async def domestic_assisted_publish(platform, account_file, request):
    """Prepare the editor for handoff or a scoped, explicitly confirmed submission."""
    if (os.environ.get("SOCIAL_SAU_ALLOW_PUBLISH") != "true" or
            os.environ.get("SOCIAL_DOMESTIC_PUBLISH_ENABLED") != "true" or not request.get("assisted")):
        return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                "reason": "辅助发布尚未启用"}
    file = Path(request.get("file", ""))
    caption = str(request.get("caption", "")).strip()
    expected = request.get("expectedExternalId")
    if not account_file.is_file() or not file.is_file() or not caption or not expected:
        return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False, "reason": "账号或视频不可用"}
    from patchright.async_api import async_playwright
    import signal
    finish = asyncio.Event()
    loop = asyncio.get_running_loop()
    step = "打开编辑器"
    upload_started = False
    async with async_playwright() as playwright:
        try:
            browser = await playwright.chromium.launch(headless=False, channel="chromium")
        except Exception:
            return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                    "reason": "无法打开本地浏览器，尚未上传视频，请检查执行环境"}
        try:
            loop.add_signal_handler(signal.SIGUSR1, finish.set)
            context = await browser.new_context(storage_state=str(account_file), timezone_id="Asia/Shanghai",
                **({"viewport": {"width": 1380, "height": 1550}} if platform == "xiaohongshu" else {}))
            page = await context.new_page()
            if platform == "kuaishou":
                observe_kuaishou_identity(page)
            await page.goto(DOMESTIC_URLS[platform], wait_until="domcontentloaded", timeout=45000)
            identity = {"state": "unknown"}
            for _ in range(20):
                identity = await domestic_page_identity(platform, page)
                if identity["state"] == "connected":
                    break
                await asyncio.sleep(0.5)
            if identity.get("externalId") != expected:
                return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                        "reason": "账号与计划不一致" if identity.get("state") == "connected" else "账号身份无法核实"}
            print("NOVASITE_SOCIAL_STAGE=upload", flush=True)
            step = "上传视频"
            if platform == "kuaishou":
                button = page.locator("button[class^='_upload-btn']")
                async with page.expect_file_chooser(timeout=10000) as chooser:
                    await button.click()
                selected = await chooser.value
                upload_started = True
                await selected.set_files(str(file))
                step = "等待安全验证"
                await wait_domestic_verification(platform, page, expected)
                print("NOVASITE_SOCIAL_STAGE=caption", flush=True)
                step = "填写文案"
                editor = await wait_kuaishou_caption_editor(page, expected)
                if editor is not None:
                    try:
                        await editor.fill(caption)
                    except Exception:
                        # Keep the editor open for the operator to correct below.
                        pass
            else:
                upload_started = True
                await page.locator("div[class^='upload-content'] input.upload-input").set_input_files(str(file))
                step = "等待安全验证"
                await wait_domestic_verification(platform, page, expected)
                print("NOVASITE_SOCIAL_STAGE=caption", flush=True)
                step = "填写文案"
                title = page.locator('input[placeholder*="填写标题"]')
                await wait_domestic_editor(platform, page, expected, title)
                await title.fill(caption.splitlines()[0][:20])
                editor = await xiaohongshu_editor(page)
                await wait_domestic_editor(platform, page, expected, editor)
                await fill_xiaohongshu_caption(page, editor, caption)
            print("NOVASITE_SOCIAL_STAGE=check", flush=True)
            step = "设置首帧封面"
            cover_warning = False
            cover_supported = False
            try:
                cover_supported = await domestic_first_frame_cover(platform, page, file)
            except Exception:
                cover_warning = True
                await page.keyboard.press("Escape")
            step = "等待安全验证"
            await wait_domestic_verification(platform, page, expected)
            step = "复核发布表单"
            problem = await check_domestic_form(platform, page, expected, caption)
            deadline = loop.time() + 180
            review_stage = None
            while problem and problem != "账号与计划不一致" and loop.time() < deadline:
                # Keep the original editor open while identity or text is unresolved.
                # No publishing handoff is allowed until both checks pass.
                stage = "review-identity" if problem.startswith("账号身份无法核实") else "review-form"
                if stage != review_stage:
                    print("NOVASITE_SOCIAL_STAGE=" + stage, flush=True)
                    review_stage = stage
                if finish.is_set() or page.is_closed() or not browser.is_connected():
                    break
                await asyncio.sleep(1)
                if finish.is_set():
                    break
                problem = await check_domestic_form(platform, page, expected, caption)
            if finish.is_set():
                return {"state": "unknown", "reason": "已结束辅助窗口，未交接发布，请核实平台状态"}
            if problem:
                return {"state": "unknown", "reason": "未交接发布，" + problem + "，请核实平台状态"}
            if domestic_confirmed_submit_allowed(request):
                await domestic_editor_evidence(page, platform, "prepared")
                result = await submit_domestic_confirmed(page, request.get("aiGenerated") is True, platform, expected, caption)
                if result["state"] != "published":
                    await domestic_editor_evidence(page, platform, "stopped")
                return result
            stage = "handoff-ai" if request.get("aiGenerated") is True else "handoff"
            if cover_warning:
                stage += "-cover"
            elif not cover_supported:
                stage += "-default-cover"
            print("NOVASITE_SOCIAL_STAGE=" + stage, flush=True)
            step = "等待人工确认"
            # The operator reviews and publishes in the platform window. A navigation
            # or closed window is never treated as a platform publication receipt.
            for _ in range(1800):
                if finish.is_set() or page.is_closed() or not browser.is_connected():
                    break
                if (platform == "xiaohongshu" and "/publish/success" in page.url or
                        platform == "kuaishou" and "/article/manage/" in page.url):
                    break
                await asyncio.sleep(1)
            return {"state": "unknown", "reason": "请在平台作品管理核实辅助发布结果，勿重复发布"}
        except Exception:
            if not upload_started:
                return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                        "reason": "尚未上传视频，失败步骤：" + step + "，请检查平台页面后重新确认"}
            return {"state": "unknown", "reason": "辅助窗口异常，步骤：" + step + "，请核实平台作品，勿重复发布"}
        finally:
            loop.remove_signal_handler(signal.SIGUSR1)
            await browser.close()


def main():
    request = json.load(sys.stdin)
    tenant = int(request["tenantId"])
    account = str(request["accountId"])
    import uuid
    uuid.UUID(account)
    if tenant < 1:
        raise ValueError("invalid tenant")
    root = Path(os.environ["SOCIAL_SAU_STATE_ROOT"]).resolve()
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    state = root / str(tenant) / account
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(state, 0o700)
    import conf
    # SAU's browser initialization reads its bundled stealth script from
    # BASE_DIR at import time. Keep that reference rooted in the installation
    # before redirecting account storage to the tenant's private directory.
    from utils import base_social_media  # noqa: F401
    conf.BASE_DIR = state
    if request["platform"] in ("kuaishou", "xiaohongshu"):
        name = request["platform"]
        from sau_commands import kuaishou, xiaohongshu
        module = kuaishou if name == "kuaishou" else xiaohongshu
        action = request["action"]
        account_file = state / "cookies" / f"{name}_account.json"
        if action in ("identity", "check"):
            return asyncio.run(domestic_identity(name, account_file))
        if action == "inspect-result" and name == "xiaohongshu":
            return asyncio.run(inspect_xiaohongshu_result(account_file, request))
        if action == "inspect-result" and name == "kuaishou":
            return asyncio.run(inspect_kuaishou_result(account_file, request))
        if action == "login":
            fn = module.login_kuaishou_account if name == "kuaishou" else module.login_xiaohongshu_account
            result = asyncio.run(fn("account", headless=False))
            return {"state": "connected" if result.get("success") else "expired"}
        if action == "publish":
            return asyncio.run(domestic_assisted_publish(name, account_file, request))
        raise ValueError("invalid domestic action")
    from sau_commands import douyin, tencent
    platform = {"douyin": douyin, "wechat": tencent}[request["platform"]]
    action = request["action"]
    if action == "inspect-result" and platform is douyin:
        return asyncio.run(inspect_douyin_result(state / "cookies" / "douyin_account.json", request))
    if action == "inspect-result" and platform is tencent:
        return asyncio.run(inspect_channels_result(state / "cookies" / "tencent_account.json", request))
    if action == "draft-check" and platform is tencent:
        return asyncio.run(check_channels_draft(state / "cookies" / "tencent_account.json"))
    if action == "identity" and platform is tencent:
        return asyncio.run(channels_identity(state / "cookies" / "tencent_account.json"))
    if action == "identity" and platform is douyin:
        return asyncio.run(douyin_session(state / "cookies" / "douyin_account.json", request))
    if action == "check":
        if platform is tencent:
            return asyncio.run(check_channels_session(state / "cookies" / "tencent_account.json"))
        fn = platform.check_douyin_account
        return {"state": "connected" if asyncio.run(fn("account")) else "expired"}
    if action == "login":
        fn = platform.login_douyin_account if platform is douyin else platform.login_tencent_account
        result = asyncio.run(fn("account", headless=False))
        return {"state": "connected" if result.get("success") else "expired"}
    if action == "publish":
        platform_flag = "SOCIAL_DOUYIN_PUBLISH_ENABLED" if platform is douyin else "SOCIAL_CHANNELS_PUBLISH_ENABLED"
        if (os.environ.get("SOCIAL_SAU_ALLOW_PUBLISH") != "true" or
                os.environ.get(platform_flag) != "true"):
            return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                    "reason": "真实发布尚未启用"}
        file = Path(request["file"]).resolve()
        if not file.is_file():
            return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                    "reason": "视频文件不存在"}
        caption = str(request["caption"]).strip()
        title = caption.splitlines()[0].strip()[:30] if caption else ""
        if not title:
            return {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                    "reason": "发布文案为空"}
        if platform is tencent:
            return asyncio.run(channels_publish_session(state / "cookies" / "tencent_account.json", request,
                                                        str(file), title[:15], caption))
        return asyncio.run(douyin_session(state / "cookies" / "douyin_account.json", request,
                                           str(file), title, caption))
    raise ValueError("invalid action")


if __name__ == "__main__":
    os.umask(0o077)
    try:
        result = main()
    except Exception:
        result = {"state": "unknown", "reason": "连接器执行异常，请检查授权与平台结果"}
    print("\nNOVASITE_SOCIAL_RESULT=" + json.dumps(result, ensure_ascii=False), flush=True)
