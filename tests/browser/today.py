from datetime import datetime, timedelta, timezone
from functools import partial
from gzip import compress
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from json import loads
from pathlib import Path
from re import compile as pattern
from sys import exc_info
from threading import Thread
from urllib.parse import parse_qs, unquote, urlsplit

from playwright.sync_api import expect, sync_playwright

FIXED_TIME = datetime(2026, 12, 7, 3, 45, tzinfo=timezone.utc)
USER = {"id": "beta-fixture", "email": "beta@example.test", "user_metadata": {"full_name": "Beta tester"}}
DAY = 7
MONTH = "2026-12"
PUBLIC_BUDGET = 280_000
TODAY_BUDGET = 440_000
HABITS = [
    {"id": "water", "name": "Drink a glass of water", "startTime": "07:30", "points": 1},
    {"id": "tidy", "name": "Clear the desk", "startTime": "08:30", "points": 1},
    {"id": "walk", "name": "Walk outside", "startTime": "09:00", "points": 2},
    {"id": "stretch", "name": "Stretch for five minutes", "startTime": "12:30", "points": 1},
    {"id": "read", "name": "Read ten pages", "startTime": "19:00", "points": 2},
    {"id": "plan", "name": "Plan tomorrow", "startTime": "21:00", "points": 1},
]


class SilentHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class FixtureServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        # Closing a browser context can cancel in-flight asset reads.
        if not isinstance(exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


def account_context(browser, width, height, habits, rows=(), *, schedule_history=None, first_run=False):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  timezone_id="Asia/Kolkata", service_workers="block", reduced_motion="reduce")
    history = [{"from": "2026-12-07", "habits": list(habits)}] if schedule_history is None else schedule_history
    settings = {"custom_habits": list(habits), "weekly_reviews": {} if first_run else {"listSaved": True},
                "updated_at": "2026-12-06", "habit_schedule_history": history}
    ledger = {(row["habit_id"], row["day"]): row for row in rows}
    modes = {"network_down": False, "reject": set(), "post": [], "delete": [], "hold_settings": False}
    modes["coach_events"] = []
    coach = {"available": True, "enabled": False}

    def save_settings(route):
        settings.update(route.request.post_data_json)
        route.fulfill(json={"success": True, "updated_at": settings["updated_at"]})

    modes["save_settings"] = save_settings
    modes["settings"] = settings

    def route_request(route):
        url = urlsplit(route.request.url)
        if url.hostname != "127.0.0.1":
            route.abort()
            return
        path = url.path
        if not path.startswith("/api/"):
            route.continue_()
            return
        if path == "/api/auth/session":
            route.fulfill(json={"access_token": "test-only", "expires_in": 3600, "user": USER})
            return
        if path == "/api/zoeticoach/connection":
            assert route.request.headers.get("authorization") == "Bearer test-only"
            if route.request.method == "POST":
                coach["enabled"] = route.request.post_data_json["enabled"]
            route.fulfill(json=coach)
            return
        if path == "/api/zoeticoach/events":
            assert coach["enabled"]
            modes["coach_events"].append(route.request.post_data_json)
            route.fulfill(json={"success": True, "skipped": False})
            return
        if path == "/api/user-settings/appearance":
            if route.request.method == "POST":
                payload = route.request.post_data_json or {}
                current = dict(settings.get("appearance_preferences") or {"themeMode": "light", "highContrast": False, "textSize": "md", "weekStart": "mon"})
                current.update(payload)
                settings["appearance_preferences"] = current
                route.fulfill(json={"success": True, "preferences": current})
            else:
                prefs = settings.get("appearance_preferences")
                route.fulfill(json={"configured": prefs is not None, "preferences": prefs or {"themeMode": "light", "highContrast": False, "textSize": "md", "weekStart": "mon"}})
            return
        if path == "/api/user-settings" and route.request.method == "GET":
            route.fulfill(json=settings)
            return
        if path == "/api/user-settings" and route.request.method == "POST":
            if modes["hold_settings"]:
                modes["held_settings"] = route
            else:
                save_settings(route)
            return
        if path == "/api/habits/check-ins":
            method = route.request.method
            if method == "GET":
                month = parse_qs(url.query).get("month_key", [None])[0]
                route.fulfill(json=[row for row in ledger.values() if not month or row["month_key"] == month])
                return
            data = route.request.post_data_json
            assert data["user_id"] == USER["id"] and data["day"] == DAY and data["month_key"] == MONTH
            habit_id = data["habit_id"]
            if modes["network_down"]:
                route.abort()
            elif method == "POST":
                modes["post"].append(habit_id)
                habit_def = next((h for h in settings["custom_habits"] if str(h["id"]) == habit_id), None)
                if habit_id in modes["reject"] or habit_def is None:
                    route.fulfill(status=422, json={"error": "Unknown habit"})
                    return
                if "completion_tier" in data or "progress_value" in data:
                    tier = data.get("completion_tier") or "full"
                    full_pts = max(1, int(habit_def.get("points") or 1))
                    if tier == "partial":
                        pts = 0
                    elif tier == "floor":
                        cfg_fp = habit_def.get("floorPoints")
                        if cfg_fp is not None and int(cfg_fp) >= 1:
                            pts = max(1, min(full_pts, int(cfg_fp)))
                        else:
                            pts = 1 if full_pts <= 1 else max(1, (full_pts + 1) // 2)
                    else:
                        tier = "full"
                        pts = full_pts
                    prog = data.get("progress_value")
                    row = {
                        "habit_id": habit_id,
                        "month_key": MONTH,
                        "day": DAY,
                        "points": pts,
                        "completion_tier": tier,
                        "progress_value": prog,
                        "target_value": habit_def.get("targetValue"),
                        "unit": habit_def.get("unit"),
                    }
                    ledger[habit_id, DAY] = row
                    route.fulfill(json={
                        "success": True,
                        "points": pts,
                        "completion_tier": tier,
                        "progress_value": prog,
                        "target_value": habit_def.get("targetValue"),
                        "unit": habit_def.get("unit"),
                    })
                else:
                    ledger[habit_id, DAY] = {"habit_id": habit_id, "month_key": MONTH, "day": DAY, "points": 3}
                    route.fulfill(json={"success": True, "points": 3})
            elif method == "DELETE":
                modes["delete"].append(habit_id)
                ledger.pop((habit_id, DAY), None)
                route.fulfill(json={"success": True})
            return
        if path == "/api/partner-connections":
            if modes.get("partner_mock") is not None:
                if route.request.method == "GET":
                    route.fulfill(json=modes["partner_mock"]["connections"])
                    return
                if route.request.method == "POST":
                    body = route.request.post_data_json or {}
                    modes["partner_mock"]["connections"] = [
                        row for row in modes["partner_mock"]["connections"] if row.get("status") != "pending"
                    ] + [{
                        "id": "pending-new",
                        "user_id": USER["id"],
                        "partner_user_id": None,
                        "invite_code": body.get("invite_code"),
                        "status": "pending",
                        "expires_at": "2026-12-14T03:45:00Z",
                        "is_expired": False,
                    }]
                    route.fulfill(json={"success": True})
                    return
            route.fulfill(json=[])
            return
        if path == "/api/partner-connections/cancel-invite" and route.request.method == "POST" and modes.get("partner_mock") is not None:
            modes["partner_mock"]["connections"] = [
                row for row in modes["partner_mock"]["connections"] if row.get("status") != "pending"
            ]
            route.fulfill(json={"success": True, "updated": 1})
            return
        if path == "/api/partner-connections/revoke" and route.request.method == "POST" and modes.get("partner_mock") is not None:
            modes["partner_mock"]["connections"] = []
            route.fulfill(json={"success": True, "updated": 1})
            return
        if path == "/api/partner-preferences" and modes.get("partner_mock") is not None:
            if route.request.method == "PATCH":
                body = route.request.post_data_json or {}
                modes["partner_mock"]["partner_nudges_enabled"] = bool(body.get("partner_nudges_enabled"))
            route.fulfill(json={"partner_nudges_enabled": modes["partner_mock"]["partner_nudges_enabled"]})
            return
        if path == "/api/household-day" and route.request.method == "GET" and modes.get("partner_mock") is not None and modes["partner_mock"].get("household_day"):
            route.fulfill(json=modes["partner_mock"]["household_day"])
            return
        if path == "/api/partner-metrics" and modes.get("partner_mock") is not None and modes["partner_mock"].get("partner_metrics"):
            route.fulfill(json=modes["partner_mock"]["partner_metrics"])
            return
        if path == "/api/partner-signals" and modes.get("partner_mock") is not None:
            pm = modes["partner_mock"]
            if route.request.method == "GET":
                route.fulfill(json={
                    "connected": pm.get("connected", False),
                    "partner_nudges_enabled": pm["partner_nudges_enabled"],
                    "partner_status": pm.get("partner_status"),
                    "incoming": pm.get("incoming", []),
                    "sent": pm.get("sent", []),
                })
                return
            if route.request.method == "POST":
                body = route.request.post_data_json or {}
                sig = {"id": "sig-sent", "kind": body["kind"], "code": body["code"], "label": "Nice work", "day_key": "2026-12-07"}
                pm["sent"] = [s for s in pm.get("sent", []) if s["kind"] != body["kind"]] + [sig]
                route.fulfill(json={"success": True, "signal": sig})
                return
        if path.startswith("/api/partner-signals/") and path.endswith("/dismiss") and route.request.method == "POST" and modes.get("partner_mock") is not None:
            sid = unquote(path[len("/api/partner-signals/"):-len("/dismiss")])
            modes["partner_mock"]["incoming"] = [s for s in modes["partner_mock"].get("incoming", []) if s["id"] != sid]
            route.fulfill(json={"success": True})
            return
        if path == "/api/rewards" and modes.get("rewards_payload") is not None:
            payload = modes["rewards_payload"]
            if route.request.method == "GET":
                route.fulfill(json=payload)
                return
            if route.request.method == "POST":
                body = route.request.post_data_json or {}
                incoming = body.get("rewards") or []
                existing_favs = {r["id"]: bool(r.get("is_favorite")) for r in payload.get("rewards", [])}
                saved = []
                for idx, item in enumerate(incoming):
                    rid = str(item.get("id") or f"rew-{idx}")
                    saved.append({
                        "id": rid,
                        "name": str(item.get("name") or item.get("item") or "").strip(),
                        "cost_points": int(item.get("cost_points") or item.get("cost") or 1),
                        "is_favorite": bool(item["is_favorite"]) if "is_favorite" in item else existing_favs.get(rid, False),
                    })
                saved.sort(key=lambda r: (not r["is_favorite"], r["name"].lower()))
                payload["rewards"] = saved
                route.fulfill(json=payload)
                return
        if path.startswith("/api/rewards/") and path.endswith("/favorite") and route.request.method == "PATCH" and modes.get("rewards_payload") is not None:
            payload = modes["rewards_payload"]
            rid = unquote(path[len("/api/rewards/"):-len("/favorite")])
            body = route.request.post_data_json or {}
            if modes.get("reject_reward_favorite"):
                route.fulfill(status=500, json={"error": "Failed"})
                return
            for item in payload.get("rewards", []):
                if item["id"] == rid:
                    item["is_favorite"] = bool(body.get("is_favorite"))
            payload["rewards"] = sorted(payload.get("rewards", []), key=lambda r: (not r.get("is_favorite"), r["name"].lower()))
            route.fulfill(json=payload)
            return
        if path.startswith("/api/rewards/") and path.endswith("/redeem") and route.request.method == "POST" and modes.get("rewards_payload") is not None:
            payload = modes["rewards_payload"]
            rid = unquote(path[len("/api/rewards/"):-len("/redeem")])
            target = next((r for r in payload.get("rewards", []) if r["id"] == rid), None)
            if not target or int(payload.get("balance", 0)) < int(target["cost_points"]):
                route.fulfill(status=422, json={"error": "Not enough points", "balance": payload.get("balance", 0)})
                return
            cost = int(target["cost_points"])
            payload["spent"] = int(payload.get("spent", 0)) + cost
            payload["balance"] = max(0, int(payload.get("balance", 0)) - cost)
            payload.setdefault("redemptions", []).insert(0, {
                "id": f"red-{len(payload.get('redemptions', [])) + 1}",
                "reward_id": rid,
                "reward_name": target["name"],
                "cost_points": cost,
                "redeemed_at": "2026-12-07T09:15:00Z",
            })
            route.fulfill(json=payload)
            return
        if path == "/api/user-biomarkers" and route.request.method == "GET" and modes.get("observation_rows") is not None:
            route.fulfill(json=modes["observation_rows"])
            return
        if path == "/api/account-export" and modes.get("account_export") is not None:
            route.fulfill(json=modes["account_export"])
            return
        route.fulfill(json={"success": True})

    context.route("**/*", route_request)
    if not first_run:
        context.add_init_script(f"localStorage.setItem('habuilt_onboarding_completed_{USER['id']}', 'true')")
    page = context.new_page()
    page.set_default_timeout(18000)
    page.set_default_navigation_timeout(45000)
    page.clock.set_fixed_time(FIXED_TIME)
    page.on("pageerror", lambda error: print(f"Page error: {error}", flush=True))
    return context, page, modes


def today(page):
    return page.get_by_role("region", name="Today", exact=True)


def watch_startup_assets(page):
    paths = set()

    def record(response):
        target = urlsplit(response.url)
        if response.ok and target.hostname == "127.0.0.1" and target.path.endswith((".css", ".js")):
            paths.add(Path("dist") / target.path.lstrip("/"))

    page.on("response", record)

    def size():
        assert paths, "No startup assets captured"
        return sum(len(compress(path.read_bytes(), compresslevel=6)) for path in paths)

    return size


def route_public(route):
    target = urlsplit(route.request.url)
    if target.hostname != "127.0.0.1":
        route.abort()
    elif target.path.startswith("/api/"):
        route.fulfill(status=401, json={})
    else:
        route.continue_()


def check_public_startup(browser, url):
    context = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    context.route("**/*", route_public)
    page = context.new_page()
    startup_size = watch_startup_assets(page)
    page.goto(url, wait_until="domcontentloaded")
    expect(page.get_by_role("group", name="Interactive sample habits")).to_be_visible()
    size = startup_size()
    assert size <= PUBLIC_BUDGET, f"Public startup {size} bytes exceeds {PUBLIC_BUDGET}"
    print(f"PASS public startup compressed CSS and JS ({size} bytes)", flush=True)

    desktop_btn = page.get_by_role("button", name="Download Android app")
    expect(desktop_btn).to_be_visible()
    assert page.locator("body").evaluate("(body) => body.scrollWidth <= innerWidth")
    desktop_btn.click()
    dialog = page.get_by_role("dialog", name="Install Habuilt")
    expect(dialog).to_be_visible()
    expect(dialog.get_by_role("button", name="Android (App / PWA)")).to_have_attribute("aria-pressed", "true")
    apk_link = dialog.get_by_role("link", name="Download APK")
    expect(apk_link).to_have_attribute("href", "https://habuilt.com/downloads/habuilt.apk")
    expect(apk_link).to_have_attribute("download", "Habuilt.apk")
    qr_img = dialog.get_by_role("img", name="Scan to download the Habuilt Android APK")
    expect(qr_img).to_be_visible()
    qr_src = qr_img.get_attribute("src") or ""
    assert qr_src.startswith("data:image/png;base64,"), f"Expected offline QR data URI, got {qr_src[:40]}"
    dialog.get_by_role("button", name="Close modal").click()
    context.close()

    android_context = browser.new_context(
        viewport={"width": 390, "height": 844},
        user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
        service_workers="block",
    )
    android_context.route("**/*", route_public)
    android_page = android_context.new_page()
    android_page.goto(url, wait_until="domcontentloaded")
    hero_apk_link = android_page.get_by_role("link", name="Download Android app")
    expect(hero_apk_link).to_be_visible()
    expect(hero_apk_link).to_have_attribute("href", "https://habuilt.com/downloads/habuilt.apk")
    expect(hero_apk_link).to_have_attribute("download", "Habuilt.apk")
    assert android_page.locator("body").evaluate("(body) => body.scrollWidth <= innerWidth")
    android_context.close()
    print("PASS homepage Android APK direct download link and install modal QR flow", flush=True)


def check_public_copy(browser, url):
    for width in (390, 800, 1440):
        context = browser.new_context(viewport={"width": width, "height": 900}, service_workers="block", reduced_motion="reduce")
        context.route("**/*", route_public)
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded")
        expect(page.get_by_role("heading", name="From daily habits to weekly progress")).to_be_visible()
        details = page.get_by_role("region", name="Privacy, offline use, and access")
        expect(details.get_by_role("heading", name="Check in offline")).to_be_visible()
        expect(details.get_by_text("A connected partner sees Kept or Not yet for your current local day.", exact=False)).to_be_visible()
        expect(details.get_by_text("Export your account as JSON from Settings, or download saved observations as CSV from Insights.")).to_be_visible()
        assert not pattern(r"\b(?:ledger|reconciliation|PWA|APK)\b").search(page.get_by_role("main").inner_text())
        install = details.get_by_role("button", name="Install on Android", exact=True)
        install.press("Enter")
        dialog = page.get_by_role("dialog", name="Install Habuilt")
        expect(dialog.get_by_role("link", name="Download APK")).to_have_attribute("download", "Habuilt.apk")
        dialog.get_by_role("button", name="Close modal").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px homepage copy, local-day privacy explanation, and Android install path", flush=True)


def check_signup_entry(browser, url):
    for width in (390, 800, 1440):
        context = browser.new_context(viewport={"width": width, "height": 900}, service_workers="block", reduced_motion="reduce")
        context.route("**/*", route_public)
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded")
        form = page.locator("#auth-station")
        hero = page.locator(".calm-landing__actions").get_by_role("button", name="Create account", exact=True)
        expect(hero).to_be_in_viewport()
        hero.press("Enter")
        expect(form.get_by_role("heading", name="Create an account", exact=True)).to_be_visible()
        expect(form.get_by_role("textbox", name="Email")).to_be_focused()
        expect(form.get_by_role("button", name="Create account", exact=True)).to_be_visible()
        expect(form.get_by_label("Password", exact=True)).to_have_attribute("autocomplete", "new-password")
        form.get_by_role("button", name="Show password", exact=True).click()
        expect(form.get_by_label("Password", exact=True)).to_have_attribute("type", "text")
        form.get_by_role("button", name="Hide password", exact=True).click()
        expect(form.get_by_label("Password", exact=True)).to_have_attribute("type", "password")
        page.get_by_role("navigation", name="Landing").get_by_role("link", name="Sign in").press("Enter")
        expect(form.get_by_role("heading", name="Sign in", exact=True)).to_be_visible()
        expect(form.get_by_role("textbox", name="Email")).to_be_focused()
        page.get_by_role("complementary", name="Interactive Habuilt workspace preview").get_by_role(
            "button", name="Create account", exact=True,
        ).click()
        expect(form.get_by_role("heading", name="Create an account", exact=True)).to_be_visible()
        expect(form.get_by_role("textbox", name="Email")).to_be_focused()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px homepage and preview signup reach the correct form and focus Email", flush=True)


def check_preview_tabs(browser, url):
    for width in (390, 800, 1440):
        context = browser.new_context(viewport={"width": width, "height": 900}, service_workers="block", reduced_motion="reduce")
        context.route("**/*", route_public)
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded")
        tabs = page.get_by_role("tablist", name="Workspace views")
        current = tabs.get_by_role("tab", name="Today", exact=True)
        expect(current).to_have_attribute("tabindex", "0")
        assert tabs.get_by_role("tab").evaluate_all("""tabs => tabs.every(tab => {
            const panel = document.getElementById(tab.getAttribute('aria-controls'));
            return panel?.getAttribute('aria-labelledby') === tab.id;
        })""")
        current.focus()
        for key, name in (("ArrowRight", "Shared day"), ("End", "Focus"), ("ArrowRight", "Today"),
                          ("ArrowLeft", "Focus"), ("Home", "Today"), ("ArrowRight", "Shared day")):
            current.press(key)
            current = tabs.get_by_role("tab", name=name, exact=True)
            expect(current).to_be_focused()
            expect(current).to_have_attribute("aria-selected", "true")
            expect(page.get_by_role("tabpanel", name=name, exact=True)).to_be_visible()
            expect(page.get_by_role("tabpanel")).to_have_count(1)
            assert tabs.get_by_role("tab").evaluate_all("tabs => tabs.filter(tab => tab.tabIndex === 0).length") == 1
        current.press("Tab")
        expect(page.get_by_role("tabpanel", name="Shared day")).to_be_focused()
        page.get_by_role("button", name="Back to sample list").press("Enter")
        expect(tabs.get_by_role("tab", name="Today", exact=True)).to_be_focused()
        expect(page.get_by_role("group", name="Interactive sample habits")).to_be_visible()
        walk_btn = page.get_by_role("group", name="Interactive sample habits").get_by_role("button", name="Walk outside", exact=False)
        walk_btn.click()
        tabs.get_by_role("tab", name="Rewards", exact=True).click()
        rewards_panel = page.get_by_role("tabpanel", name="Rewards", exact=True)
        expect(rewards_panel.get_by_text("3 pts ready")).to_be_visible()
        rewards_panel.get_by_role("button", name="Claim").first.click()
        expect(rewards_panel.get_by_role("button", name="Undo claim").first).to_be_visible()
        expect(rewards_panel.get_by_text("1 pt ready")).to_be_visible()
        tabs.get_by_role("tab", name="Today", exact=True).click()
        walk_btn.click()
        tabs.get_by_role("tab", name="Rewards", exact=True).click()
        expect(rewards_panel.get_by_text("1 pt ready")).to_be_visible()
        expect(rewards_panel.get_by_role("button", name="Undo claim")).to_have_count(0)
        expect(rewards_panel.get_by_role("status")).to_contain_text("A sample claim was undone")

        tabs.get_by_role("tab", name="Today", exact=True).click()
        sample = page.get_by_role("group", name="Interactive sample habits")
        for name in ("Walk outside", "Deep focus sprint", "Read a few pages"):
            sample.get_by_role("button", name=name).click()
        tabs.get_by_role("tab", name="Rewards", exact=True).click()
        reading = rewards_panel.get_by_role("group", name="Thirty minutes unhurried reading")
        espresso = rewards_panel.get_by_role("group", name="Afternoon espresso outside")
        reading.get_by_role("button", name="Claim", exact=True).click()
        espresso.get_by_role("button", name="Claim", exact=True).click()
        expect(rewards_panel.get_by_text("2 pts ready")).to_be_visible()
        tabs.get_by_role("tab", name="Today", exact=True).click()
        sample.get_by_role("button", name="Deep focus sprint").click()
        tabs.get_by_role("tab", name="Rewards", exact=True).click()
        expect(reading.get_by_role("button", name="Undo claim")).to_be_visible()
        expect(espresso.get_by_role("button", name="Claim", exact=True)).to_be_disabled()
        expect(rewards_panel.get_by_text("3 pts ready")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px preview tabs, focus, and funded reward claims after undo", flush=True)


def check_public_phase5_entry(browser, url):
    for width in (390, 800, 1440):
        context = browser.new_context(viewport={"width": width, "height": 900}, service_workers="block", reduced_motion="reduce")
        context.route("**/*", route_public)
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded")
        expect(page.get_by_role("heading", name="Keep today’s habits.")).to_be_visible()
        expect(page.get_by_role("tablist", name="Workspace views")).to_be_in_viewport()
        assert page.locator(".calm-hero-metrics").count() == 0
        tabs = page.get_by_role("tablist", name="Workspace views")
        tabs.get_by_role("tab", name="Focus").click()
        focus = page.get_by_role("tabpanel", name="Focus")
        expect(focus.get_by_role("button", name="Silent", exact=True)).to_have_attribute("aria-pressed", "true")
        focus.get_by_role("button", name="Brown Noise", exact=True).click()
        expect(focus.get_by_role("button", name="Brown Noise", exact=True)).to_have_attribute("aria-pressed", "true")
        tabs.get_by_role("tab", name="Review").click()
        expect(page.get_by_role("img", name=pattern("Sample week:"))).to_be_visible()

        page.evaluate("""() => { window.promptCalls = 0; const event = new Event('beforeinstallprompt', { cancelable:true }); event.prompt = async () => {window.promptCalls++}; event.userChoice = Promise.resolve({outcome:'dismissed'}); dispatchEvent(event); }""")
        page.get_by_role("button", name="All devices", exact=True).click()
        dialog = page.get_by_role("dialog", name="Install Habuilt")
        dialog.get_by_role("button", name="Install Habuilt", exact=True).click()
        expect(dialog.get_by_role("button", name="Install Habuilt", exact=True)).to_have_count(0)
        assert page.evaluate("window.promptCalls") == 1
        dialog.get_by_role("button", name="Close modal").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()

        ios = browser.new_context(viewport={"width": width, "height": 900}, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1", service_workers="block", reduced_motion="reduce")
        ios.route("**/*", route_public)
        page = ios.new_page()
        page.goto(url, wait_until="domcontentloaded")
        page.locator(".calm-landing__actions").get_by_role("button", name="Install on iPhone or iPad").click()
        dialog = page.get_by_role("dialog", name="Install Habuilt")
        expect(dialog.get_by_role("button", name="iPhone / iPad (iOS)")).to_have_attribute("aria-pressed", "true")
        expect(dialog.get_by_text("Tap Share, then Add to Home Screen.", exact=True)).to_be_visible()
        expect(dialog.get_by_role("link", name="Download APK")).to_have_count(0)
        ios.close()
        print(f"PASS {width}px concise landing preview, sample controls, one-shot install prompt and iPhone instructions", flush=True)


def check_privacy_sections(browser, url):
    for width in (390, 800, 1440):
        context = browser.new_context(viewport={"width": width, "height": 900}, service_workers="block", reduced_motion="reduce")
        context.route("**/*", route_public)
        context.route("**/privacy", lambda route: route.fulfill(path="dist/index.html", content_type="text/html"))
        page = context.new_page()
        page.goto(url + "privacy", wait_until="domcontentloaded")
        expect(page.get_by_role("heading", name="Privacy Policy", exact=True)).to_be_visible()
        contents = page.locator(".toc-sidebar")
        if width < 1024:
            assert contents.get_attribute("open") is None
            contents.locator("summary").press("Enter")
        navigation = page.get_by_role("navigation", name="Privacy policy sections")
        expect(navigation).to_be_visible()
        expect(page.get_by_text("A connected partner can see only Kept or Not yet for your current local day.", exact=False)).to_be_visible()
        expect(page.get_by_text("Web Push message content is encrypted", exact=False)).to_be_visible()
        target = navigation.get_by_role("button", name="6. Delete your account")
        target.press("Enter")
        heading = page.get_by_role("heading", name="6. Delete your account")
        expect(heading).to_be_focused()
        expect(heading).to_be_in_viewport()
        expect(target).to_have_attribute("aria-current", "location")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px privacy policy navigation, focus and current-day disclosure", flush=True)


def check_review_open_slots(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS, [
            {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 1},
        ])
        context.add_init_script("""
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: async (text) => { window.copiedSummary = text; } }
            });
        """)
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Review", exact=True).press("Enter")
        week = page.locator("#weekly-review .week-summary")
        expect(week.get_by_role("heading", name="Week of 7 Dec", exact=True)).to_be_visible()

        def metric(label):
            return week.get_by_text(label, exact=True).locator("..").locator("dd")

        expect(metric("Kept")).to_have_text("1")
        expect(metric("Open today")).to_have_text("5")
        expect(metric("Missed")).to_have_text("0")
        expect(week.get_by_role("button", name="Tue 8: upcoming")).to_be_disabled()
        expect(week.get_by_role("button", name="Mon 7: 1 of 6 kept, 5 open")).to_be_visible()
        page.get_by_role("button", name="Copy summary").click()
        page.wait_for_function("window.copiedSummary?.includes('Open today: 5\\nMissed: 0')")

        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=1))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(metric("Open today")).to_have_text("6")
        expect(metric("Missed")).to_have_text("5")

        context.route("**/api/sunday-review?date=2026-12-08", lambda route: route.fulfill(json={
            "title": "Week of 7 Dec", "week_end": "2026-12-08", "completed_slots": 2,
            "open_slots": 5, "missed_slots": 5, "streak": 2,
        }))
        nav.get_by_role("button", name="Today", exact=True).click()
        nav.get_by_role("button", name="Review", exact=True).click()
        expect(metric("Kept")).to_have_text("2")
        expect(metric("Open today")).to_have_text("5")
        expect(metric("Missed")).to_have_text("5")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Review keeps today open, rolls it over at midnight, and renders the server summary", flush=True)


def check_historical_schedule(browser, url):
    for width in (390, 800, 1440):
        active = [{"id": "desk", "name": "Clear desk", "scheduleType": "weekends"}]
        history = [
            {"from": "2026-12-08", "habits": [{"id": "desk"}, {"id": "archived"}]},
            {"from": "2026-12-09", "habits": active},
        ]
        rows = [{"habit_id": "archived", "month_key": MONTH, "day": day, "points": 3} for day in (7, 8)]
        context, page, _ = account_context(browser, width, 900, active, rows, schedule_history=history)
        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=2))
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Review", exact=True).press("Enter")
        week = page.locator("#weekly-review .week-summary")
        expect(week.get_by_text("Kept", exact=True).locator("..").locator("dd")).to_have_text("2")
        expect(week.get_by_text("Missed", exact=True).locator("..").locator("dd")).to_have_text("1")
        expect(week.get_by_role("button", name="Mon 7: 1 kept, schedule history unavailable")).to_be_visible()
        expect(week.get_by_role("button", name="Tue 8: 1 of 2 kept")).to_be_visible()
        expect(week.get_by_role("button", name="Wed 9: 0 kept")).to_be_visible()
        nav.get_by_role("button", name="Habits", exact=True).press("Enter")
        page.get_by_role("button", name="Calendar", exact=True).click()
        calendar = page.get_by_role("region", name="Habit calendar")
        expect(calendar.get_by_role("button", name=pattern(r"\b8\b.*1 of 2 kept"))).to_be_visible()
        page.get_by_role("button", name="Account", exact=True).click()
        page.get_by_role("dialog", name="Account", exact=True).get_by_role("button", name="Insights").click()
        insights = page.locator("#analytics")
        expect(insights.get_by_role("button", name="Tue, 8 Dec: 1 of 2 habits kept")).to_be_visible()
        expect(insights.get_by_text("Kept rate", exact=True).locator("..").locator("dd")).to_have_text("50%")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Review, Calendar and Insights retain historical check-ins and schedules", flush=True)


def check_today_checklist_structure(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS, [
            {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 1},
        ])
        page.goto(url, wait_until="domcontentloaded")
        content = today(page)
        remaining = content.get_by_role("group", name="Habits remaining today")
        expect(remaining.get_by_role("listitem")).to_have_count(5)
        expect(remaining.get_by_role("list", name="Next habit")).to_contain_text("Walk outside")
        expect(remaining.get_by_role("heading", name="Evening", exact=True)).to_be_visible()
        expect(remaining.get_by_role("list", name="Evening", exact=True).get_by_role("listitem")).to_have_count(2)
        assert remaining.evaluate("""group => [...group.querySelectorAll('ul')].every(list =>
            [...list.children].every(item => item.tagName === 'LI' && item.querySelector('[data-today-check-in]'))
        )""")
        filters = content.get_by_role("group", name="Filter remaining by time of day")
        filters.get_by_role("button", name="Evening", exact=False).press("Enter")
        expect(remaining.get_by_role("listitem")).to_have_count(2)
        filters.get_by_role("button", name="All", exact=False).press("Enter")
        remaining.get_by_role("button", name="Walk outside", exact=False).press("Enter")
        expect(content.get_by_role("status")).to_have_text("2 of 6 kept")
        expect(remaining.get_by_role("listitem")).to_have_count(4)
        assert page.evaluate("Boolean(document.activeElement.closest('[data-today-check-in], [data-today-kept-toggle]'))")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Today phase lists, filter, check-in, and post-save keyboard focus", flush=True)


def measure_contrast(locator):
    return locator.evaluate("""badge => {
      const style = getComputedStyle(badge);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      function luminance(color) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [red, green, blue, alpha] = ctx.getImageData(0, 0, 1, 1).data;
        if (alpha !== 255) throw new Error('Expected opaque text and badge colors');
        const channels = [red, green, blue].map(channel => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      }
      const colors = [luminance(style.color), luminance(style.backgroundColor)];
      return (Math.max(...colors) + 0.05) / (Math.min(...colors) + 0.05);
    }""")


def check_habits_badge_contrast(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS, [
            {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 1},
            {"habit_id": "tidy", "month_key": MONTH, "day": DAY, "points": 1},
            {"habit_id": "walk", "month_key": MONTH, "day": DAY, "points": 2},
        ])
        page.goto(url, wait_until="domcontentloaded")
        today_badge = today(page).locator(".today-plan__next")
        expect(today_badge).to_have_text("Up next")
        today_contrast = measure_contrast(today_badge)
        assert today_contrast >= 4.5, f"Today Up next contrast is {today_contrast:.2f}:1 at {width}px"

        page.get_by_role("navigation", name="Habuilt").get_by_role("button", name="Habits", exact=True).click()
        habit_list = page.get_by_role("region", name="Habit list", exact=True)
        badge = habit_list.locator(".habit-row__next")
        expect(badge).to_be_visible()
        contrast = measure_contrast(badge)
        assert contrast >= 4.5, f"Habits badge text contrast is {contrast:.2f}:1 at {width}px"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Today Up next ({today_contrast:.2f}:1) and Habits next ({contrast:.2f}:1) contrast", flush=True)


def check_point_targets(browser, url):
    for width in (390, 800, 1440):
        rows = [{"habit_id": habit["id"], "month_key": MONTH, "day": DAY, "points": habit["points"]} for habit in HABITS]
        context, page, _ = account_context(browser, width, 900, HABITS, rows)
        page.goto(url, wait_until="domcontentloaded")
        expect(today(page).get_by_role("status")).to_have_text("6 of 6 kept")
        targets = today(page).get_by_role("group", name="Daily point targets")
        for label in ("Light", "Solid", "Full"):
            expect(targets.get_by_text(pattern(rf"{label}.*\d+ pts?"))).to_be_visible()
        page.get_by_role("navigation", name="Habuilt", exact=True).get_by_role("button", name="Review").press("Enter")
        expect(page.get_by_text("Streak counts consecutive days with at least one kept habit.")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px primary kept count, point targets, and streak explanation", flush=True)


def check_daily_filters(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, [
            *HABITS, {"id": "journal", "name": "Write in the journal", "timeSlot": "anytime", "points": 1},
        ])
        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=5))
        page.goto(url, wait_until="domcontentloaded")
        today_filters = today(page).get_by_role("group", name="Filter remaining by time of day")
        today_filters.get_by_role("button", name=pattern(r"^Midday")).click()
        expect(today(page).get_by_role("button", name="Walk outside", exact=False)).to_be_visible()
        expect(today(page).get_by_role("button", name="Write in the journal", exact=False)).to_have_count(0)
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).press("Enter")
        habit_filters = page.get_by_role("group", name="Filter by time of day", exact=True)
        for label in ("All", "Morning", "Midday", "Evening", "Anytime"):
            pill = habit_filters.get_by_role("button", name=pattern(f"^{label}"))
            expect(pill).to_be_visible()
            box = pill.bounding_box()
            assert box and box["x"] >= 0 and box["x"] + box["width"] <= width, f"{label} clips at {width}px"
        habit_filters.get_by_role("button", name=pattern(r"^Midday")).click()
        expect(page.locator("#habits").get_by_text("Walk outside", exact=True)).to_be_visible()
        expect(page.locator("#habits").get_by_text("Write in the journal", exact=True)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Today and Habits use the same phase filters on weekends", flush=True)


def check_first_habit(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, [], first_run=True)
        modes["hold_settings"] = True
        page.goto(url, wait_until="domcontentloaded")
        expect(page.get_by_role("heading", name="Start with one habit")).to_be_focused()
        name = page.get_by_role("textbox", name="Habit name")
        save = page.get_by_role("button", name="Save and open Today")
        expect(save).to_be_disabled()
        name.fill("Write one line")
        name.press("Enter")
        expect(page.get_by_role("button", name="Saving…")).to_be_disabled()
        expect(today(page)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        for _ in range(50):
            if "held_settings" in modes:
                break
            page.wait_for_timeout(100)
        modes.pop("held_settings").fulfill(status=503, json={"error": "Temporary failure"})
        expect(page.get_by_role("alert")).to_contain_text("Couldn’t save your starting list")
        expect(name).to_have_value("Write one line")
        modes["hold_settings"] = False
        save.click()
        habit = today(page).get_by_role("button", name="Write one line", exact=False)
        expect(habit).to_be_visible()
        assert [definition["name"] for definition in modes["settings"]["custom_habits"]] == ["Write one line"]
        habit.press("Enter")
        expect(today(page).get_by_role("status")).to_have_text("1 of 1 kept")
        assert len(modes["post"]) == 1
        context.close()

        context, page, modes = account_context(browser, width, 900, [], first_run=True)
        page.goto(url, wait_until="domcontentloaded")
        page.get_by_role("button", name="Start with an empty list").click()
        expect(today(page).get_by_role("button", name="Add a habit", exact=True)).to_be_visible()
        assert modes["settings"]["weekly_reviews"]["listSaved"] is True
        assert modes["settings"]["custom_habits"] == []
        context.close()
        print(f"PASS {width}px one habit, save failure and retry, first check-in, and empty setup", flush=True)


def open_account_view(page, name):
    page.locator("header.calm-chrome").get_by_role("button", name="Account", exact=True).click()
    page.get_by_role("dialog", name="Account", exact=True).get_by_role("button", name=name, exact=True).click()


def check_focus_flow(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS)
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Focus")
        focus = page.get_by_role("region", name="Focus session timer")
        start = focus.get_by_role("button", name="Start 25-minute focus")
        options = focus.locator("details").filter(has_text="Durations, soundscape & habit")
        expect(start).to_be_visible()
        expect(options).not_to_have_attribute("open", "")
        assert start.bounding_box()["y"] < options.bounding_box()["y"]
        focus.get_by_role("button", name="50m Deep").press("Enter")
        expect(options).to_contain_text("50m, Silent")
        expect(focus.get_by_role("group", name="Focus session duration")).to_be_visible()
        expect(focus.get_by_role("group", name="Background soundscape")).to_be_visible()
        options.locator("summary").press("Enter")
        expect(options.get_by_label("Custom duration (minutes)")).to_be_visible()
        focus.get_by_role("button", name="Start 50-minute focus").press("Enter")
        focus.get_by_role("button", name="Pause", exact=True).press("Enter")
        focus.get_by_role("button", name="Resume Session").press("Enter")
        focus.get_by_role("button", name="End Early").press("Enter")
        expect(focus.get_by_role("button", name="Start 50-minute focus")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Focus starts above options and can pause, resume, and end", flush=True)


def check_review_reflection(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS)
        context.add_init_script("""
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: async (text) => { window.copiedSummary = text; } }
            });
        """)
        page.goto(url, wait_until="domcontentloaded")
        page.get_by_role("navigation", name="Habuilt", exact=True).get_by_role("button", name="Review").press("Enter")
        review = page.locator("#weekly-review")
        primary = review.get_by_label("What will you try next week?")
        additional = review.locator("details").filter(has_text="More reflection notes")
        expect(primary).to_be_visible()
        expect(additional).not_to_have_attribute("open", "")
        assert primary.bounding_box()["y"] < additional.bounding_box()["y"]
        primary.fill("Keep the next step small")
        additional.locator("summary").press("Enter")
        review.get_by_label("What went well?").fill("This thought is private")
        expect(additional).to_contain_text("1/3 noted")
        review.get_by_role("button", name="Save review").click()
        expect(review.get_by_text("Notes saved to your account.", exact=True)).to_be_visible()
        saved = modes["settings"]["weekly_reviews"]["reflections"]
        assert saved["nextWeekFocus"] == "Keep the next step small"
        assert saved["wins"] == "This thought is private"
        review.get_by_role("button", name="Copy summary").click()
        page.wait_for_function("window.copiedSummary?.includes('Open today:')")
        assert not page.evaluate("/Keep the next step small|This thought is private/.test(window.copiedSummary)")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px next-week reflection, optional notes, confirmed save, and private summary boundary", flush=True)


def check_insights_flow(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS, [
            {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 1},
        ])
        modes["observation_rows"] = [{"log_date": "2026-12-07", "hydration_ml": 500, "notes": "Private detail"}]
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Insights")
        insights = page.locator("#analytics")
        period = insights.get_by_role("group", name="Insights month")
        expect(period).to_contain_text("December 2026")
        observations = insights.locator("details").filter(has_text="Saved observations")
        expect(observations).to_contain_text("1 entry")
        expect(observations).not_to_have_attribute("open", "")
        expect(insights.get_by_text("Private detail", exact=True)).not_to_be_visible()
        period.get_by_role("button", name="Previous insights month").press("Enter")
        expect(period).to_contain_text("November 2026")
        period.get_by_role("button", name="Next insights month").press("Enter")
        expect(period).to_contain_text("December 2026")
        expect(period.get_by_role("button", name="Next insights month")).to_be_disabled()
        insights.get_by_role("button", name=pattern(r"^Mon, 7 Dec: 1 of 6 habits kept")).press("Enter")
        insights.get_by_role("button", name="Open day", exact=True).click()
        expect(page.locator("#habits")).to_be_visible()
        open_account_view(page, "Insights")
        insights.get_by_role("button", name="Open Review", exact=True).click()
        expect(page.locator("#weekly-review")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Insights month navigation, day and Review links, and collapsed observations", flush=True)


def check_export_formats(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS)
        modes["observation_rows"] = [{"log_date": "2026-12-07", "hydration_ml": 500, "notes": "After lunch"}]
        modes["account_export"] = {"user_id": USER["id"], "data": {
            "habit_check_ins": [{"habit_id": "water"}],
            "user_biomarkers": modes["observation_rows"],
        }}
        page.goto(url, wait_until="domcontentloaded")
        with page.expect_download() as account_download:
            open_account_view(page, "Export account (JSON)")
        account = account_download.value
        assert account.suggested_filename.endswith(".json")
        assert loads(account.path().read_text(encoding="utf-8")) == modes["account_export"]

        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).click()
        account_export = settings.get_by_role("button", name="Export account (JSON)", exact=True)
        with page.expect_download() as settings_download:
            account_export.press("Enter")
        exported = settings_download.value
        assert exported.suggested_filename.endswith(".json")
        assert loads(exported.path().read_text(encoding="utf-8")) == modes["account_export"]
        page.keyboard.press("Escape")
        expect(settings).to_have_count(0)

        open_account_view(page, "Insights")
        details = page.locator("#analytics details").filter(has_text="Saved observations")
        details.locator("summary").press("Enter")
        with page.expect_download() as observation_download:
            details.get_by_role("button", name="Export observations (CSV)").click()
        csv = observation_download.value
        assert csv.suggested_filename.endswith(".csv")
        header, entry = csv.path().read_text(encoding="utf-8").splitlines()
        assert header == "log_date,stiffness_minutes,energy_level,hydration_ml,sleep_hours,notes"
        assert '"2026-12-07"' in entry and '"500"' in entry and '"After lunch"' in entry
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px account JSON and observation-only CSV downloads and labels", flush=True)


def check_account_rewards(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS, [
            {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 2},
            {"habit_id": "tidy", "month_key": MONTH, "day": DAY, "points": 3},
        ])
        modes["rewards_payload"] = {
            "balance": 5,
            "rewards": [{"id": "tea", "name": "Loose leaf tea", "cost_points": 2}],
            "redemptions": [],
        }
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Rewards", exact=True).press("Enter")
        rewards = page.locator("#rewards")
        expect(rewards.get_by_text("3 pts left after redeeming")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()

        context, page, modes = account_context(browser, width, 900, HABITS)
        modes["rewards_payload"] = {"balance": 0, "rewards": [], "redemptions": []}
        page.goto(url, wait_until="domcontentloaded")
        page.get_by_role("navigation", name="Habuilt", exact=True).get_by_role("button", name="Rewards").press("Enter")
        rewards = page.locator("#rewards")
        rewards.get_by_role("button", name="Add a reward", exact=True).click()
        expect(rewards.get_by_role("heading", name="Edit rewards")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px account Rewards remaining balance and empty-catalog action", flush=True)


def check_backup_import(browser, url):
    def open_import(page):
        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).click()
        settings.get_by_role("button", name="CSV exports & import preview", exact=True).click()
        return page.get_by_role("dialog", name="Exports & import preview", exact=True)

    def choose_file(dialog, contents):
        dialog.get_by_label("Choose JSON or CSV export file").set_input_files({
            "name": "habuilt-import.json", "mimeType": "application/json", "buffer": contents,
        })
        return dialog.get_by_role("region", name="Import preview")

    incoming = b'{"habits":[{"id":"journal","name":"Write one line"}],"weeklyReview":{"reflections":{"wins":"Imported note"}}}'
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS)
        page.goto(url, wait_until="domcontentloaded")
        dialog = open_import(page)
        choose_file(dialog, b'{"habits":[{"id":"invalid","name":"Invalid points","points":101}]}')
        expect(dialog.get_by_text("Habit points must be whole numbers from 1 to 100.", exact=True)).to_be_visible()
        expect(dialog.get_by_role("region", name="Import preview")).to_have_count(0)
        assert modes["settings"]["custom_habits"] == HABITS
        preview = choose_file(dialog, b'{"habits":[{"id":"water","name":"Drink a glass of water"}]}')
        expect(preview.get_by_role("button", name="Add 0 new only")).to_have_attribute("aria-pressed", "true")
        expect(preview.get_by_role("button", name="Confirm import")).to_be_disabled()
        preview.get_by_role("button", name="Replace list (1)").click()
        expect(preview.get_by_text("Your current list of 6 habits will be replaced", exact=False)).to_be_visible()
        preview.get_by_role("button", name="Cancel", exact=True).click()
        assert modes["settings"]["custom_habits"] == HABITS

        preview = choose_file(dialog, incoming)
        modes["hold_settings"] = True
        preview.get_by_role("button", name="Confirm import").click()
        expect(preview.get_by_role("button", name="Saving…")).to_be_disabled()
        expect(dialog.get_by_label("Choose JSON or CSV export file")).to_be_disabled()
        expect(page.get_by_text("Habits imported.", exact=True)).to_have_count(0)
        for _ in range(50):
            if "held_settings" in modes:
                break
            page.wait_for_timeout(100)
        modes.pop("held_settings").fulfill(status=422, json={"error": "Save rejected"})
        expect(page.get_by_text("Couldn’t save your habit changes.", exact=False)).to_be_visible()
        expect(page.get_by_text("Habits imported.", exact=True)).to_have_count(0)
        assert modes["settings"]["custom_habits"] == HABITS
        context.close()

        context, page, modes = account_context(browser, width, 900, HABITS)
        page.goto(url, wait_until="domcontentloaded")
        dialog = open_import(page)
        choose_file(dialog, incoming).get_by_role("button", name="Confirm import").click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_text("Habits imported.", exact=True)).to_be_visible()
        assert [h["id"] for h in modes["settings"]["custom_habits"]] == [h["id"] for h in HABITS] + ["journal"]
        assert not modes["settings"]["weekly_reviews"].get("reflections")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px import defaults, explicit replacement, rejected save, and confirmed additive save", flush=True)


def check_backup_exports(browser, url):
    for width in (390, 800, 1440):
        rows = [
            {"habit_id": "water", "habit_name": "Original water", "month_key": MONTH, "day": DAY, "points": 3},
            {"habit_id": "removed", "habit_name": "Archived walk", "month_key": "2026-11", "day": 5, "points": 2},
        ]
        context, page, modes = account_context(browser, width, 900, HABITS, rows)
        archive = {"user_id": USER["id"], "app": {"habit_check_ins": rows, "user_settings": {"custom_habits": HABITS}}}
        modes["account_export"] = archive
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).click()
        settings.get_by_role("button", name="CSV exports & import preview", exact=True).click()
        dialog = page.get_by_role("dialog", name="Exports & import preview", exact=True)
        with page.expect_download() as download:
            dialog.get_by_role("button", name="Download JSON", exact=True).click()
        assert loads(download.value.path().read_text(encoding="utf-8")) == archive
        with page.expect_download() as download:
            dialog.get_by_role("button", name="Download CSV", exact=True).click()
        csv = download.value.path().read_text(encoding="utf-8")
        assert '"2026-11-05","removed","Archived walk","2","kept"' in csv
        assert '"2026-12-07","water","Original water","3","kept"' in csv
        unexpected = []
        page.on("download", lambda download: unexpected.append(download))
        modes["account_export"] = {"user_id": "another-fixture", "app": {}}
        dialog.get_by_role("button", name="Download JSON", exact=True).click()
        expect(dialog.get_by_role("alert")).to_contain_text("Couldn’t download saved account data")
        context.route("**/api/habits/check-ins", lambda route: route.fulfill(status=503, json={"error": "Unavailable"}))
        dialog.get_by_role("button", name="Download CSV", exact=True).click()
        expect(dialog.get_by_role("alert")).to_contain_text("Couldn’t download saved account data")
        assert not unexpected
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px full account export, stored historical values, and failed export handling", flush=True)


def check_pause_and_skip(browser, url):
    for width in (390, 800, 1440):
        habits = [{**h, "scheduleType": "weekdays"} if h["id"] == "water" else h for h in HABITS]
        context, page, modes = account_context(browser, width, 900, habits, [
            {"habit_id": "water", "month_key": MONTH, "day": 4, "points": 2},
        ], schedule_history=[{"from": "2026-12-01", "habits": habits}])
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        panel = page.locator("#habits")
        edit = panel.get_by_role("button", name="Edit habit: Drink a glass of water", exact=True)
        edit.click()
        form = page.get_by_role("dialog", name="Edit habit")
        form.get_by_role("tab", name="Schedule", exact=True).click()
        expect(form.get_by_role("button", name=pattern(r"^Weekdays"))).to_have_attribute("aria-pressed", "true")
        form.get_by_role("button", name="Pause 3 days", exact=True).click()
        form.get_by_role("button", name="Save changes", exact=True).click()
        expect(form).to_have_count(0)
        assert modes["settings"]["custom_habits"][0]["pausedUntil"] == "2026-12-10"
        expect(edit).to_have_count(0)
        panel.get_by_role("button", name="Show all habits").click()
        expect(panel.get_by_text("Paused until 2026-12-10")).to_be_visible()
        edit.click()
        form.get_by_role("tab", name="Schedule", exact=True).click()
        expect(form.get_by_role("button", name=pattern(r"^Weekdays"))).to_have_attribute("aria-pressed", "true")
        form.get_by_role("button", name="Active", exact=True).click()
        form.get_by_role("button", name=pattern(r"^Skip today only")).click()
        form.get_by_role("button", name="Save changes", exact=True).click()
        expect(form).to_have_count(0)
        saved = modes["settings"]["custom_habits"][0]
        assert "pausedUntil" not in saved and saved["skippedDates"] == ["2026-12-07"]
        expect(panel.get_by_text("Skipped today", exact=True)).to_be_visible()
        nav.get_by_role("button", name="Today", exact=True).click()
        expect(today(page).get_by_role("button", name="Drink a glass of water")).to_have_count(0)
        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=1))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(today(page).get_by_role("button", name="Drink a glass of water")).to_be_visible()
        nav.get_by_role("button", name="Habits", exact=True).click()
        expect(panel.get_by_text("Skipped today", exact=True)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px pause, recurring schedule, manual resume, skip and next-day return", flush=True)


def check_pause_auto_resume(browser, url):
    for width in (390, 800, 1440):
        habit = {"id": "water", "name": "Drink a glass of water", "points": 1, "scheduleType": "weekdays"}
        habits = [{**habit, "pausedUntil": "2026-12-08"}]
        history = [{"from": "2026-12-01", "habits": [habit]}, {"from": "2026-12-07", "habits": habits}]
        context, page, _ = account_context(browser, width, 900, habits, [
            {"habit_id": "water", "month_key": MONTH, "day": 4, "points": 1},
        ], schedule_history=history)
        page.goto(url, wait_until="domcontentloaded")
        expect(today(page).get_by_text("Nothing scheduled today")).to_be_visible()
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        panel = page.locator("#habits")
        for _ in range(3):
            panel.get_by_role("button", name="Previous Day").click()
        expect(panel.get_by_role("progressbar", name="Daily habits kept")).to_have_attribute("value", "1")
        nav.get_by_role("button", name="Today", exact=True).click()
        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=1))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(today(page).get_by_role("button", name="Drink a glass of water")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px pause resumes automatically and prior kept day remains visible", flush=True)


def check_duplicate_habit(browser, url):
    for width in (390, 800, 1440):
        original = {"id": "walk", "name": "Walk outside", "points": 2, "scheduleType": "weekdays", "pausedUntil": "2026-12-10", "skippedDates": ["2026-12-07"]}
        context, page, modes = account_context(browser, width, 900, [original])
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        panel = page.locator("#habits")
        panel.get_by_role("button", name="Show all habits").click()
        panel.get_by_role("button", name="Edit habit: Walk outside", exact=True).click()
        form = page.get_by_role("dialog", name="Edit habit")
        form.locator("#habit-points").fill("101")
        form.get_by_role("tab", name="Schedule", exact=True).click()
        duplicate = form.get_by_role("button", name="Duplicate habit", exact=True)
        duplicate.click()
        expect(form.get_by_role("alert")).to_contain_text("Enter a whole number from 1 to 100")
        assert len(modes["settings"]["custom_habits"]) == 1
        form.locator("#habit-points").fill("7")
        form.locator("#habit-name").fill("Walk " + "a" * 115)
        form.get_by_role("tab", name="Schedule", exact=True).click()
        duplicate.click()
        expect(form).to_have_count(0)
        saved, copy = modes["settings"]["custom_habits"]
        assert saved["name"] == original["name"] and saved["points"] == original["points"]
        assert saved["pausedUntil"] == original["pausedUntil"]
        assert copy["id"] != saved["id"] and copy["points"] == 7
        assert copy["scheduleType"] == "weekdays"
        assert copy["name"].endswith(" (copy)") and len(copy["name"]) <= 120
        assert "pausedUntil" not in copy and "skippedDates" not in copy and "completed_days" not in copy
        assert modes["post"] == []
        nav.get_by_role("button", name="Today", exact=True).click()
        expect(today(page).get_by_role("button", name=copy["name"])).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px duplicate validates input, preserves the original, and creates an active habit", flush=True)


def check_habit_search(browser, url):
    for width in (390, 800, 1440):
        habits = [{**h, "timeSlot": "morning"} if h["id"] in ("water", "tidy") else h for h in HABITS]
        context, page, modes = account_context(browser, width, 900, habits)
        page.goto(url, wait_until="domcontentloaded")
        page.get_by_role("navigation", name="Habuilt", exact=True).get_by_role("button", name="Habits", exact=True).click()
        panel = page.locator("#habits")
        morning = panel.locator('[aria-controls="habit-slot-morning"]')
        expect(morning).to_have_attribute("aria-expanded", "true")
        morning.click()
        expect(morning).to_have_attribute("aria-expanded", "false")
        search = panel.get_by_role("searchbox", name="Search habits")
        search.fill("water")
        expect(morning).to_have_attribute("aria-expanded", "true")
        expect(panel.get_by_text("1 match", exact=True)).to_be_visible()
        expect(panel.get_by_text("Drink a glass of water", exact=True)).to_be_visible()
        expect(panel.get_by_text("Clear the desk", exact=True)).to_have_count(0)
        panel.get_by_role("button", name="Mark matching habits kept in Morning", exact=True).click()
        expect(panel.get_by_text("1/1 kept", exact=True)).to_be_visible()
        assert modes["post"] == ["water"]
        panel.get_by_role("button", name="Clear habit search").click()
        expect(search).to_be_focused()
        expect(morning).to_have_attribute("aria-expanded", "false")
        search.fill("missing" * 20)
        expect(panel.get_by_text("No habits matching", exact=False)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        panel.get_by_role("button", name="Clear search", exact=True).click()
        expect(search).to_be_focused()
        panel.get_by_role("button", name="Show all habits").click()
        expect(panel.get_by_role("button", name=pattern(r"^Mark remaining habits kept"))).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px search reveals collapsed matches, bulk-keeps matches only, and restores focus", flush=True)


def check_review_habit_suggestions(browser, url):
    for width in (390, 800, 1440):
        habits = [HABITS[0], {"id": "private", "name": "Private" + "habit" * 22, "points": 1}]
        context, page, _ = account_context(browser, width, 900, habits, [
            {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 1},
        ])
        context.add_init_script("""
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: async (text) => { window.copiedSummary = text; } }
            });
        """)
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Review", exact=True).press("Enter")
        review = page.locator("#weekly-review")
        field = review.get_by_label("What will you try next week?")
        draft = review.get_by_role("button", name="Use as draft", exact=True)
        disclosure = review.locator("details.week-habits-disclosure")
        disclosure.locator("summary").click()
        expect(disclosure.get_by_text("0/1 kept, 1 open today", exact=True)).to_be_visible()
        expect(draft).to_have_count(0)

        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=1))
        page.reload(wait_until="domcontentloaded")
        nav.get_by_role("button", name="Review", exact=True).press("Enter")
        expect(draft).to_be_visible()
        if disclosure.get_attribute("open") is None:
            disclosure.locator("summary").click()
        expect(disclosure.get_by_text("0/2 kept, 1 missed, 1 open today", exact=True)).to_be_visible()
        expect(disclosure.get_by_text("1/2 kept, 1 open today", exact=True)).to_be_visible()
        field.fill("My own private plan")
        expect(draft).to_have_count(0)
        expect(field).to_have_value("My own private plan")
        field.fill("")
        draft.press("Enter")
        expect(field).to_have_value(pattern("easier next week"))
        expect(field).to_be_focused()
        expect(draft).to_have_count(0)
        plan = field.input_value()
        disclosure.get_by_role("button", name="Adjust " + habits[1]["name"], exact=True).click()
        form = page.get_by_role("dialog", name="Edit habit", exact=True)
        expect(form.get_by_role("textbox", name="Habit name")).to_have_value(habits[1]["name"])
        form.get_by_role("button", name="Cancel", exact=True).click()
        expect(field).to_have_value(plan)
        review.get_by_role("button", name="Copy summary").click()
        page.wait_for_function("window.copiedSummary?.includes('Missed:')")
        assert "Privatehabit" not in page.evaluate("window.copiedSummary")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Review keeps today's slots open, offers a missed-habit draft, and preserves private notes", flush=True)


def check_starter_selection(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, [], first_run=True)
        page.goto(url, wait_until="domcontentloaded")
        starter = page.get_by_role("button", name="Walk for 10 minutes", exact=True)
        field = page.get_by_role("textbox", name="Habit name")
        expect(starter).to_have_attribute("aria-pressed", "false")
        starter.press("Enter")
        expect(starter).to_have_attribute("aria-pressed", "true")
        expect(field).to_have_value("Walk for 10 minutes")
        expect(page.get_by_text('Saves "Walk for 10 minutes" as 1 daily habit (+1 pt).')).to_be_visible()
        field.fill("X" * 120)
        expect(starter).to_have_attribute("aria-pressed", "false")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert modes["settings"]["custom_habits"] == [] and not modes["post"]
        starter.press("Enter")
        page.get_by_role("button", name="Save and open Today").press("Enter")
        expect(today(page).get_by_role("button", name="Walk for 10 minutes", exact=False)).to_be_visible()
        saved = modes["settings"]["custom_habits"]
        assert len(saved) == 1 and saved[0]["name"] == "Walk for 10 minutes"
        assert saved[0]["points"] == 1 and saved[0]["scheduleType"] == "daily" and saved[0]["timeSlot"] == "anytime"
        assert not modes["post"]
        context.close()
        print(f"PASS {width}px starter selection, manual editing, long preview, and single saved daily habit", flush=True)


def check_install_entry(browser, url):
    for width in (390, 800, 1440):
        context = browser.new_context(viewport={"width": width, "height": 900}, service_workers="block", reduced_motion="reduce")
        context.route("**/*", route_public)
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded")
        trigger = page.get_by_role("button", name="Download Android app", exact=True)
        dialog = page.get_by_role("dialog", name="Install Habuilt")
        close = dialog.get_by_role("button", name="Close modal")
        android = dialog.get_by_role("button", name="Android (App / PWA)")
        desktop = dialog.get_by_role("button", name="Windows / Mac Desktop")
        qr = dialog.get_by_role("img", name="Scan to download the Habuilt Android APK")
        trigger.press("Enter")
        expect(close).to_be_focused()
        expect(android).to_have_attribute("aria-pressed", "true")
        expect(qr).to_have_attribute("src", pattern("^data:image/png;base64,"))
        expect(dialog.get_by_role("link", name="Download APK")).to_have_attribute("download", "Habuilt.apk")
        close.press("Escape")
        expect(dialog).to_have_count(0)
        expect(trigger).to_be_focused()
        all_devices = page.get_by_role("button", name="All devices", exact=True)
        all_devices.press("Enter")
        expect(desktop).to_have_attribute("aria-pressed", "true")
        android.press("Enter")
        expect(android).to_have_attribute("aria-pressed", "true")
        expect(qr).to_have_attribute("src", pattern("^data:image/png;base64,"))
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        close.click()
        expect(all_devices).to_be_focused()
        context.close()
        print(f"PASS {width}px installation entry, platform switching, offline QR and keyboard focus", flush=True)


def check_phase3_features(browser, url):
    # 1. Onboarding starter example populates and saves one habit cleanly
    context, page, modes = account_context(browser, 390, 844, [], first_run=True)
    page.goto(url, wait_until="domcontentloaded")
    page.get_by_role("button", name="Walk for 10 minutes", exact=True).click()
    expect(page.get_by_role("textbox", name="Habit name")).to_have_value("Walk for 10 minutes")
    expect(page.get_by_text('Saves "Walk for 10 minutes" as 1 daily habit (+1 pt).')).to_be_visible()
    page.get_by_role("button", name="Save and open Today").click()
    expect(today(page).get_by_role("button", name="Walk for 10 minutes", exact=False)).to_be_visible()
    context.close()

    # 2. Habits search, duplicate, pause with auto-resume, Review drilldown, and CSV/JSON import preview
    context, page, modes = account_context(browser, 390, 844, HABITS, [
        {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 1},
    ])
    page.goto(url, wait_until="domcontentloaded")
    nav = page.get_by_role("navigation", name="Habuilt", exact=True)
    nav.get_by_role("button", name="Habits", exact=True).press("Enter")
    habits_panel = page.locator("#habits")

    search = habits_panel.get_by_role("searchbox", name="Search habits")
    expect(search).to_be_visible()
    search.fill("Stretch")
    expect(habits_panel.get_by_text("Stretch for five minutes", exact=True)).to_be_visible()
    expect(habits_panel.get_by_text("Clear the desk", exact=True)).to_have_count(0)
    habits_panel.get_by_role("button", name="Clear habit search", exact=True).click()
    expect(habits_panel.get_by_text("Clear the desk", exact=True)).to_be_visible()

    # Edit Clear the desk -> Schedule tab -> Pause 3 days -> disappears from Today
    habits_panel.get_by_role("button", name="Edit habit: Clear the desk", exact=True).click()
    form = page.get_by_role("dialog", name="Edit habit")
    form.get_by_role("tab", name="Schedule", exact=True).click()
    form.get_by_role("button", name="Pause 3 days", exact=True).click()
    expect(form.get_by_text("Paused before 2026-12-10.", exact=False)).to_be_visible()
    form.get_by_role("button", name="Save changes", exact=True).click()
    expect(form).to_have_count(0)
    nav.get_by_role("button", name="Today", exact=True).press("Enter")
    expect(today(page).get_by_role("button", name="Clear the desk", exact=False)).to_have_count(0)

    # Today's open habits do not trigger a missed-habit recommendation.
    nav.get_by_role("button", name="Review", exact=True).press("Enter")
    review_panel = page.locator("#weekly-review")
    review_panel.locator("details.week-habits-disclosure summary").click()
    expect(review_panel.locator(".week-habit-list")).to_be_visible()
    expect(review_panel.get_by_role("button", name="Use as draft", exact=True)).to_have_count(0)

    # Import preview validates file counts before applying
    open_account_view(page, "Settings")
    settings = page.get_by_role("dialog", name="Settings", exact=True)
    settings.get_by_role("button", name="Account", exact=True).click()
    settings.get_by_role("button", name="CSV exports & import preview", exact=True).click()
    backup_dialog = page.get_by_role("dialog", name="Exports & import preview", exact=True)
    expect(backup_dialog).to_be_visible()
    csv_payload = 'Date,HabitID,HabitName,Points,Status\n"2026-12-01","water","Drink a glass of water","1","kept"\n"2026-12-02","meditate","Meditate 10m","2","kept"\n'
    backup_dialog.locator('input[type="file"]').set_input_files({
        "name": "habuilt-history.csv",
        "mimeType": "text/csv",
        "buffer": csv_payload.encode("utf-8"),
    })
    preview_box = backup_dialog.get_by_role("region", name="Import preview")
    expect(preview_box).to_contain_text("2 habits found (1 new, 1 already on your list) and 2 historical entries in file.")

    import_payload = '{"habits":[{"id":"water","name":"Drink a glass of water","points":1},{"id":"journal-eve","name":"Evening reflection","points":2}]}'
    backup_dialog.locator('input[type="file"]').set_input_files({
        "name": "habuilt-import.json",
        "mimeType": "application/json",
        "buffer": import_payload.encode("utf-8"),
    })
    expect(preview_box).to_contain_text("2 habits found (1 new, 1 already on your list).")
    backup_dialog.get_by_role("button", name="Confirm import", exact=True).click()
    expect(backup_dialog).to_have_count(0)
    assert any(h.get("id") == "journal-eve" for h in modes["settings"]["custom_habits"])

    # Toggle to all habits so paused item is shown with its resume badge, then duplicate it
    nav.get_by_role("button", name="Habits", exact=True).press("Enter")
    habits_panel = page.locator("#habits")
    habits_panel.get_by_role("button", name="Show all habits", exact=True).click()
    expect(habits_panel.get_by_text("Paused until 2026-12-10", exact=True)).to_be_visible()
    habits_panel.get_by_role("button", name="Edit habit: Clear the desk", exact=True).click()
    dup_form = page.get_by_role("dialog", name="Edit habit")
    dup_form.get_by_role("tab", name="Schedule", exact=True).click()
    dup_form.get_by_role("button", name="Duplicate habit", exact=True).click()
    expect(dup_form).to_have_count(0)
    assert any(h.get("name") == "Clear the desk (copy)" and not h.get("pausedUntil") for h in modes["settings"]["custom_habits"])
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    context.close()
    print("PASS Phase 3 onboarding starter, search, pause/auto-resume, duplicate, Review drilldown, and CSV/JSON import preview", flush=True)


def check_reminder_delivery(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS)
        context.add_init_script("""
            if (!localStorage.getItem('habuilt.dueNowNotifications.enabled')) {
                localStorage.setItem('habuilt.dueNowNotifications.enabled', 'false');
            }
            window.Notification = class {
                static get permission() {
                    return localStorage.getItem('test-reminder-permission') || 'default';
                }
                static async requestPermission() {
                    localStorage.setItem('test-reminder-permission', 'granted');
                    return 'granted';
                }
                constructor(title, options) {
                    if (options.tag !== 'habuilt-test-reminder') return;
                    if (window.failTestReminder) throw new Error('Test browser refused the request');
                    window.reminderReceipt = { title, body: options.body };
                }
            };
        """)

        def open_reminders():
            page.goto(url, wait_until="domcontentloaded")
            page.get_by_role("button", name="Account", exact=True).click()
            page.get_by_role("dialog", name="Account", exact=True).get_by_role("button", name="Settings").click()
            return page.get_by_role("dialog", name="Settings", exact=True).get_by_role("region", name="Habit reminders")

        reminders = open_reminders()
        expect(reminders.get_by_text("Background delivery depends on your browser and device.", exact=False)).to_be_visible()
        reminders.get_by_role("button", name="Enable reminders").press("Enter")
        expect(reminders.get_by_text("Reminders are enabled on this device.")).to_be_visible()
        test_button = reminders.get_by_role("button", name="Send test reminder")
        test_button.press("Enter")
        expect(reminders.get_by_role("status")).to_have_text("Test reminder requested. Check your device notifications.")
        assert page.evaluate("window.reminderReceipt") == {
            "title": "Habuilt test reminder",
            "body": "This is a test of notifications on this device.",
        }
        page.evaluate("window.failTestReminder = true")
        test_button.press("Enter")
        expect(reminders.get_by_role("status")).to_have_text("Couldn’t send the test reminder. Check notification settings and try again.")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        reminders.get_by_role("button", name="Pause reminders").press("Enter")
        expect(test_button).to_have_count(0)
        page.evaluate("localStorage.setItem('test-reminder-permission', 'denied')")
        reminders = open_reminders()
        expect(reminders.get_by_text("Blocked", exact=True)).to_be_visible()
        expect(reminders.get_by_role("button", name="Recheck status")).to_be_visible()
        expect(reminders.get_by_role("button", name="Send test reminder")).to_have_count(0)
        context.close()
        print(f"PASS {width}px reminder copy, test request and failure, pause, and blocked permission", flush=True)


def check_reminder_center_and_habit_overrides(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS)
        saved_prefs = []

        def intercept_reminder_prefs(route):
            if route.request.method == "POST":
                saved_prefs.append(route.request.post_data_json)
                route.fulfill(json={"success": True, "preferences": route.request.post_data_json})
            else:
                route.continue_()

        page.route("**/api/user-settings/reminders", intercept_reminder_prefs)
        page.goto(url, wait_until="domcontentloaded")
        page.get_by_role("button", name="Account", exact=True).click()
        page.get_by_role("dialog", name="Account", exact=True).get_by_role("button", name="Settings").click()
        dialog = page.get_by_role("dialog", name="Settings", exact=True)

        dialog.get_by_role("button", name="10 min before", exact=True).click()
        dialog.get_by_role("button", name="Quiet hours off", exact=True).click()
        dialog.get_by_label("Quiet from").fill("22:30")
        dialog.get_by_label("Quiet until").fill("06:15")
        dialog.get_by_role("button", name="Hide habit names", exact=True).click()
        save_btn = dialog.get_by_role("button", name="Save reminder rules", exact=True)
        expect(save_btn).to_be_enabled()
        save_btn.click()
        expect(save_btn).to_be_disabled()
        assert saved_prefs and saved_prefs[-1] == {
            "leadMinutes": 10,
            "quietEnabled": True,
            "quietStart": "22:30",
            "quietEnd": "06:15",
            "hideHabitNames": True,
        }
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        dialog.get_by_role("button", name="Close settings").click()

        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        panel = page.locator("#habits")
        panel.get_by_role("button", name="Edit habit: Drink a glass of water", exact=True).click()
        form = page.get_by_role("dialog", name="Edit habit")
        form.get_by_role("tab", name="Helpers", exact=True).click()
        form.get_by_role("button", name="5m before", exact=True).click()
        form.get_by_role("button", name="Save changes", exact=True).click()
        expect(form).to_have_count(0)
        water = next(h for h in modes["settings"]["custom_habits"] if h["id"] == "water")
        assert water["reminderOffsetMinutes"] == 5 and not water.get("reminderMuted")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Reminder Center lead offset, quiet hours, privacy masking, and habit override", flush=True)


def check_notification_owner_scope(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS)
        page.goto(url, wait_until="domcontentloaded")
        expect(today(page).get_by_role("status")).to_have_text("0 of 6 kept")
        page.evaluate("""async ({owner, date}) => {
            const cache = await caches.open('habuilt-action-queue');
            await cache.put('/queued-completions', new Response(JSON.stringify([
                { ownerId: 'another-account', habitId: 'tidy', completedOn: date },
                { habitId: 'walk', day: 7 },
                { ownerId: owner, habitId: 'read', completedOn: '2026-11-07' },
                { ownerId: owner, habitId: 'water', completedOn: date }
            ])));
            navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data:{type:'HABIT_COMPLETED_VIA_NOTIFICATION',habitId:'plan',day:7}}));
            navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data:{type:'HABIT_CHECKIN_QUEUED',ownerId:owner}}));
        }""", {"owner": USER["id"], "date": "2026-12-07"})
        expect(today(page).get_by_role("status")).to_have_text("1 of 6 kept")
        assert modes["post"] == ["water"]
        context.close()
        print(f"PASS {width}px stale and other-account notification actions cannot mark a habit; scoped queued action saves", flush=True)


def check_reminder_save_retry(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS)
        attempts = []

        def save_rules(route):
            if route.request.method != "POST":
                route.continue_()
                return
            attempts.append(route.request.post_data_json)
            if len(attempts) == 1:
                route.fulfill(status=503, json={"error": "Temporarily unavailable"})
            else:
                route.fulfill(json={"success": True, "preferences": attempts[-1]})

        page.route("**/api/user-settings/reminders", save_rules)
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Settings")
        dialog = page.get_by_role("dialog", name="Settings", exact=True)
        fact = dialog.locator(".pset-reminder-fact").filter(has_text="Next scheduled reminder")
        expect(fact).to_contain_text("12:30")
        dialog.get_by_role("button", name="10 min before", exact=True).click()
        dialog.get_by_role("button", name="Quiet hours off", exact=True).click()
        dialog.get_by_label("Quiet from").fill("06:00")
        dialog.get_by_label("Quiet until").fill("06:00")
        save = dialog.get_by_role("button", name="Save reminder rules", exact=True)
        expect(save).to_be_disabled()
        expect(dialog.get_by_text("Choose two different times for quiet hours.", exact=True)).to_be_visible()
        dialog.get_by_label("Quiet from").fill("22:00")
        save.click()
        expect(dialog.get_by_text("Couldn’t save reminder rules to your account. Try again.", exact=True)).to_be_visible()
        expect(save).to_be_enabled()
        expect(fact).to_contain_text("12:30")
        save.click()
        expect(fact).to_contain_text("12:20")
        expect(save).to_be_disabled()
        expect(dialog.get_by_text("Couldn’t save reminder rules to your account. Try again.", exact=True)).to_have_count(0)
        assert attempts[0] == attempts[1]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px reminder rules validate, retain failed draft, retry and show actual confirmed alert time", flush=True)


def check_coach_sharing(browser, url):
    def open_connection(page):
        page.get_by_role("button", name="Account", exact=True).click()
        page.get_by_role("dialog", name="Account", exact=True).get_by_role("button", name="Insights").press("Enter")
        page.get_by_text("Check-in consistency", exact=True).press("Enter")
        insight = page.get_by_role("region", name="Your check-ins")
        insight.get_by_text("Coach connection", exact=True).press("Enter")
        return insight

    for width in (320, 390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS)
        page.goto(url, wait_until="domcontentloaded")
        insight = open_connection(page)
        expect(insight.get_by_text("Sharing with ZoetiCoach is off.")).to_be_visible()
        expect(insight.get_by_text("When you connect,", exact=False)).to_contain_text("account ID, habit name and ID")
        insight.get_by_role("button", name="Connect ZoetiCoach", exact=True).press("Enter")
        expect(insight.get_by_text("Sharing with ZoetiCoach is on.")).to_be_visible()
        if width == 390:
            page.goto(url, wait_until="domcontentloaded")
            check_in = today(page).get_by_role("button", name="Walk outside", exact=False)
            modes["network_down"] = True
            page.evaluate("window.dispatchEvent(new Event('offline'))")
            check_in.click()
            expect(check_in).to_contain_text("Waiting to sync")
            assert modes["coach_events"] == []
            page.clock.set_fixed_time(FIXED_TIME + timedelta(minutes=5))
            modes["network_down"] = False
            with page.expect_response(lambda response: response.url.endswith("/api/zoeticoach/events") and response.ok):
                page.evaluate("window.dispatchEvent(new Event('online'))")
            event, = modes["coach_events"]
            assert event["occurred_at"] == FIXED_TIME.date().isoformat()
            assert datetime.fromisoformat(event["recorded_at"]) == FIXED_TIME
            insight = open_connection(page)
            expect(insight.get_by_text("Sharing with ZoetiCoach is on.")).to_be_visible()
            print("PASS coach event retains the action timestamp and habit date after reconnect", flush=True)
        insight.get_by_role("button", name="Disconnect ZoetiCoach").press("Enter")
        expect(insight.get_by_text("Sharing with ZoetiCoach is off.")).to_be_visible()
        assert page.locator("body").evaluate("(body) => body.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px coach sharing disclosure, opt-in, and disconnect", flush=True)


def check_calendar_focus(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS)
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).press("Enter")
        page.get_by_role("button", name="Manage list", exact=True).press("Enter")
        trigger = page.get_by_role("button", name="Calendar (.ics)", exact=True)
        trigger.press("Enter")
        dialog = page.get_by_role("dialog", name="Calendar export (.ics)", exact=True)
        close = dialog.get_by_role("button", name="Close Calendar export")
        last = dialog.get_by_role("button", name="Close", exact=True)
        expect(close).to_be_focused()
        close.press("Shift+Tab")
        expect(last).to_be_focused()
        last.press("Tab")
        expect(close).to_be_focused()
        close.press("Escape")
        expect(dialog).to_have_count(0)
        expect(trigger).to_be_focused()
        page.get_by_role("button", name="Cancel", exact=True).click()
        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).press("Enter")
        settings.get_by_role("button", name="Calendar export (.ics)", exact=True).press("Enter")
        expect(settings).to_have_count(0)
        expect(close).to_be_focused()
        close.press("Escape")
        expect(dialog).to_have_count(0)
        expect(page.locator("header.calm-chrome").get_by_role("button", name="Account", exact=True)).to_be_focused()
        context.close()
        print(f"PASS {width}px Calendar dialog keyboard trap, Escape and focus return from both entry paths", flush=True)


def check_internal_tab_links(browser, url):
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS)
        page.goto(url + "?tab=review", wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        expect(nav.get_by_role("button", name="Review", exact=True)).to_have_attribute("aria-current", "page")
        page.evaluate("""() => {
            const next = new URL(location.href);
            next.searchParams.set('tab', 'rewards');
            const state = history.state;
            history.replaceState(state, '', next);
            dispatchEvent(new PopStateEvent('popstate', { state }));
        }""")
        expect(nav.get_by_role("button", name="Rewards", exact=True)).to_have_attribute("aria-current", "page")
        expect(page.get_by_role("dialog")).to_have_count(0)
        page.evaluate("""() => {
            const next = new URL(location.href);
            next.searchParams.delete('tab');
            const state = history.state;
            history.replaceState(state, '', next);
            dispatchEvent(new PopStateEvent('popstate', { state }));
        }""")
        expect(nav.get_by_role("button", name="Today", exact=True)).to_have_attribute("aria-current", "page")
        expect(today(page)).to_be_visible()
        expect(page.get_by_role("dialog")).to_have_count(0)
        context.close()
        print(f"PASS {width}px cold and warm app tab links reach the requested screen without an exit prompt", flush=True)


def check_calendar_accuracy(browser, url):
    for width in (390, 800, 1440):
        long_name = "Night" + "walk" * 28
        habits = [
            {"id": "overnight", "name": long_name, "startTime": "23:50", "endTime": "00:20", "scheduleType": "daily", "pausedUntil": "2026-12-08", "skippedDates": ["2026-12-08", "2026-12-10"], "hint": "X" * 160},
            {"id": "once", "name": "Read at night", "startTime": "22:00", "endTime": "22:10"},
        ]
        context, page, _ = account_context(browser, width, 900, habits)
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).click()
        settings.get_by_role("button", name="Calendar export (.ics)", exact=True).click()
        dialog = page.get_by_role("dialog", name="Calendar export (.ics)", exact=True)
        row = dialog.get_by_role("listitem").filter(has_text=long_name)
        expect(row.get_by_text("23:50 to 00:20 next day", exact=True)).to_be_visible()
        expect(row.get_by_text("30m", exact=True)).to_be_visible()
        expect(row.get_by_text("Starts 2026-12-09", exact=True)).to_be_visible()
        expect(row.get_by_text("1 skipped date included in .ics.", exact=True)).to_be_visible()
        expect(row.get_by_role("link", name=pattern("Add .* to Google Calendar"))).to_have_count(0)
        expect(row.get_by_role("link", name=pattern("Add one .* event to Outlook Calendar"))).to_have_attribute("href", pattern("enddt=2026-12-09T18%3A50%3A00"))
        assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth")
        assert row.evaluate("el => el.scrollWidth <= el.clientWidth")
        with page.expect_download() as download_info:
            dialog.get_by_role("button", name="Download .ics", exact=True).click()
        ics = download_info.value.path().read_text(encoding="utf-8")
        assert "BEGIN:VTIMEZONE" in ics
        assert "DTEND;TZID=Asia/Kolkata:20261210T002000" in ics
        assert "EXDATE;TZID=Asia/Kolkata:20261210T235000" in ics
        assert long_name in ics.replace("\n ", "")
        context.close()
        print(f"PASS {width}px overnight calendar event, skip exclusions, timezone data, and long content reflow", flush=True)


def check_calendar_export(browser, url):
    for width in (390, 800, 1440):
        habits = [
            {"id": "water", "name": "Drink a glass of water", "startTime": "07:30", "endTime": "07:45", "scheduleType": "daily", "points": 1},
            {"id": "stretch", "name": "Stretch break", "startTime": "14:00", "endTime": "14:20", "scheduleType": "weekdays", "daysOfWeek": [1, 2, 3, 4, 5], "points": 2},
            {"id": "anytime", "name": "Read pages", "timeSlot": "anytime", "points": 1},
            {"id": "old", "name": "Old timed habit", "startTime": "06:00", "endTime": "06:15", "archived": True, "points": 1},
        ]
        context, page, _ = account_context(browser, width, 900, habits)
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).click()
        settings.get_by_role("button", name="Calendar export (.ics)", exact=True).click()

        cal_dialog = page.get_by_role("dialog", name="Calendar export (.ics)", exact=True)
        expect(cal_dialog).to_be_visible()
        expect(cal_dialog).to_contain_text("2 timed habits")
        expect(cal_dialog).to_contain_text(pattern(r"Asia/(?:Kolkata|Calcutta)"))
        expect(cal_dialog.get_by_text("Drink a glass of water", exact=True)).to_be_visible()
        expect(cal_dialog.get_by_text("Stretch break", exact=True)).to_be_visible()
        expect(cal_dialog.get_by_text("Scheduled in Habuilt (Every day).", exact=True)).to_have_count(0)
        expect(cal_dialog.get_by_text("Read pages", exact=True)).to_have_count(0)
        expect(cal_dialog.get_by_text("Old timed habit", exact=True)).to_have_count(0)

        google_link = cal_dialog.get_by_role("link", name="Add Drink a glass of water to Google Calendar", exact=True)
        expect(google_link).to_have_attribute("href", pattern(r"ctz=Asia%2F(?:Kolkata|Calcutta)"))
        expect(google_link).to_have_attribute("href", pattern(r"recur=RRULE%3AFREQ%3DDAILY"))

        with page.expect_download() as download_info:
            cal_dialog.get_by_role("button", name="Download .ics", exact=True).click()
        download = download_info.value
        assert download.suggested_filename.endswith(".ics")
        ics_text = download.path().read_text(encoding="utf-8")
        assert "BEGIN:VCALENDAR" in ics_text
        assert "X-WR-TIMEZONE:Asia/Kolkata" in ics_text or "X-WR-TIMEZONE:Asia/Calcutta" in ics_text
        assert "SUMMARY:Drink a glass of water" in ics_text
        assert "SUMMARY:Stretch break" in ics_text
        assert "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" in ics_text
        assert "Warrior Cockpit" not in ics_text
        cal_dialog.get_by_role("button", name="Close Calendar export", exact=True).click()
        expect(cal_dialog).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()

        empty_ctx, empty_page, empty_modes = account_context(browser, width, 900, [
            {"id": "anytime-only", "name": "Read pages", "timeSlot": "anytime", "points": 1},
        ])
        empty_page.goto(url, wait_until="domcontentloaded")
        empty_page.get_by_role("navigation", name="Habuilt", exact=True).get_by_role("button", name="Habits", exact=True).click()
        empty_page.locator("#habits").get_by_role("button", name="Manage list", exact=True).click()
        empty_page.get_by_role("button", name="Calendar (.ics)", exact=True).click()
        empty_dialog = empty_page.get_by_role("dialog", name="Calendar export (.ics)", exact=True)
        expect(empty_dialog.get_by_text("No timed habits on your list yet", exact=True)).to_be_visible()
        expect(empty_dialog.get_by_role("button", name="Download .ics", exact=True)).to_be_disabled()
        empty_dialog.get_by_role("button", name="Open Habits", exact=True).click()
        expect(empty_dialog).to_have_count(0)
        expect(empty_page.get_by_role("region", name="Habit list", exact=True)).to_be_focused()
        empty_page.get_by_role("button", name="Manage list", exact=True).click()
        empty_page.get_by_role("button", name="Archive Read pages", exact=True).click()
        empty_page.get_by_role("button", name="Calendar (.ics)", exact=True).click()
        expect(empty_dialog.get_by_text("This export uses your saved habit list.", exact=False)).to_be_visible()
        empty_dialog.get_by_role("button", name="Return to draft", exact=True).click()
        expect(empty_page.get_by_role("button", name="Restore Read pages", exact=True)).to_be_visible()
        assert not empty_modes["settings"]["custom_habits"][0].get("archived")
        empty_page.get_by_role("button", name="Cancel", exact=True).click()
        empty_ctx.close()
        print(f"PASS {width}px Calm Calendar export (.ics) uses real timed habits and timezone", flush=True)


def check_passkeys_and_active_sessions(browser, url):
    # 1. Public login card exposes passkey autofill + one-tap sign-in.
    pub_ctx = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block", reduced_motion="reduce")
    pub_ctx.add_init_script("""(() => {
      window.PublicKeyCredential = function PublicKeyCredential() {};
      const mockAssertion = {
        id: 'cred-pub-1',
        rawId: new Uint8Array([1, 2, 3]).buffer,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        response: {
          clientDataJSON: new Uint8Array([4, 5]).buffer,
          authenticatorData: new Uint8Array([6, 7]).buffer,
          signature: new Uint8Array([8, 9]).buffer,
          userHandle: new Uint8Array([10, 11]).buffer,
        },
        getClientExtensionResults: () => ({}),
      };
      Object.defineProperty(window.CredentialsContainer.prototype, 'get', {
        configurable: true,
        writable: true,
        value: async () => mockAssertion,
      });
      Object.defineProperty(window.CredentialsContainer.prototype, 'create', {
        configurable: true,
        writable: true,
        value: async () => mockAssertion,
      });
    })()""")
    passkey_signed_in = {"ok": False}

    def route_auth(route):
        target = urlsplit(route.request.url)
        if target.hostname != "127.0.0.1":
            route.abort()
            return
        if target.path == "/api/auth/session":
            if passkey_signed_in["ok"]:
                route.fulfill(json={"access_token": "passkey-jwt", "expires_in": 3600, "user": USER})
            else:
                route.fulfill(status=401, json={})
            return
        if target.path == "/api/auth/passkey/login/options":
            route.fulfill(json={"challengeToken": "chal-pub-1", "publicKey": {"challenge": "AQIDBA", "rpId": "127.0.0.1", "allowCredentials": []}})
            return
        if target.path == "/api/auth/passkey/login/verify":
            passkey_signed_in["ok"] = True
            route.fulfill(json={"access_token": "passkey-jwt", "expires_in": 3600, "user": USER})
            return
        if target.path == "/api/user-settings":
            route.fulfill(json={"custom_habits": HABITS, "weekly_reviews": {"listSaved": True}, "updated_at": "2026-12-06", "habit_schedule_history": [{"from": "2026-12-07", "habits": HABITS}]})
            return
        if target.path == "/api/habits/check-ins" or target.path == "/api/partner-connections":
            route.fulfill(json=[])
            return
        if target.path.startswith("/api/"):
            route.fulfill(json={"success": True})
            return
        route.continue_()

    pub_ctx.route("**/*", route_auth)
    pub_ctx.add_init_script(f"localStorage.setItem('habuilt_onboarding_completed_{USER['id']}', 'true')")
    pub_page = pub_ctx.new_page()
    pub_page.clock.set_fixed_time(FIXED_TIME)
    pub_page.goto(url, wait_until="domcontentloaded")
    email_input = pub_page.get_by_role("textbox", name="Email", exact=True)
    expect(email_input).to_have_attribute("autocomplete", "email webauthn")
    passkey_btn = pub_page.get_by_role("button", name="Sign in with a passkey", exact=True)
    expect(passkey_btn).to_be_visible()
    passkey_btn.click()
    expect(today(pub_page)).to_be_visible()
    assert passkey_signed_in["ok"]
    pub_ctx.close()
    print("PASS 390px Auth page passkey autofill attribute and one-tap sign-in", flush=True)

    # 2. Settings -> Account passkeys CRUD, step-up enforcement, and active devices across viewports.
    for width in (390, 800, 1440):
        context, page, _ = account_context(browser, width, 900, HABITS)
        context.add_init_script("""(() => {
          window.PublicKeyCredential = function PublicKeyCredential() {};
          const att = {
            id: 'cred-set-1',
            rawId: new Uint8Array([1, 2, 3, 4]).buffer,
            type: 'public-key',
            authenticatorAttachment: 'platform',
            response: {
              clientDataJSON: new Uint8Array([5, 6]).buffer,
              attestationObject: new Uint8Array([7, 8]).buffer,
              getTransports: () => ['internal'],
            },
            getClientExtensionResults: () => ({}),
          };
          const asrt = {
            id: 'cred-set-1',
            rawId: new Uint8Array([1, 2, 3, 4]).buffer,
            type: 'public-key',
            authenticatorAttachment: 'platform',
            response: {
              clientDataJSON: new Uint8Array([5, 6]).buffer,
              authenticatorData: new Uint8Array([9, 10]).buffer,
              signature: new Uint8Array([11, 12]).buffer,
              userHandle: new Uint8Array([13, 14]).buffer,
            },
            getClientExtensionResults: () => ({}),
          };
          Object.defineProperty(window.CredentialsContainer.prototype, 'create', {
            configurable: true,
            writable: true,
            value: async () => att,
          });
          Object.defineProperty(window.CredentialsContainer.prototype, 'get', {
            configurable: true,
            writable: true,
            value: async () => asrt,
          });
        })()""")
        sec_state = {
            "passkeys": [],
            "stepUpEnabled": False,
            "failSessionLoad": True,
            "sessions": [
                {"id": "fam-current", "device_label": "Chrome on Windows", "client_type": "web", "auth_method": "password", "is_current": True, "session_started_at": "2026-12-07T03:00:00Z", "last_used_at": "2026-12-07T03:45:00Z"},
                {"id": "fam-android", "device_label": "Habuilt Android", "client_type": "android", "auth_method": "passkey", "is_current": False, "session_started_at": "2026-12-06T12:00:00Z", "last_used_at": "2026-12-07T01:00:00Z"},
            ],
            "stepUpTokens": [],
        }

        def sec_route(route):
            target = urlsplit(route.request.url)
            path = target.path
            method = route.request.method
            if path == "/api/auth/passkeys" and method == "GET":
                route.fulfill(json={"passkeys": sec_state["passkeys"], "stepUpEnabled": sec_state["stepUpEnabled"], "hasPassword": True, "hasGoogle": False})
                return
            if path == "/api/auth/sessions" and method == "GET":
                if sec_state["failSessionLoad"]:
                    sec_state["failSessionLoad"] = False
                    route.fulfill(status=503, json={"error": "Could not load active devices."})
                    return
                route.fulfill(json={"sessions": sec_state["sessions"]})
                return
            if path == "/api/auth/passkeys/register/options" and method == "POST":
                route.fulfill(json={"challengeToken": "reg-chal", "publicKey": {"challenge": "AQID", "rp": {"name": "Habuilt", "id": "127.0.0.1"}, "user": {"id": "dXNlcg", "name": USER["email"], "displayName": "Beta"}, "pubKeyCredParams": [{"type": "public-key", "alg": -7}]}})
                return
            if path == "/api/auth/passkeys/register/verify" and method == "POST":
                body = route.request.post_data_json
                pk = {"id": "pk-1", "label": body.get("label") or "Desk Key", "transports": ["internal"], "backedUp": True, "created_at": "2026-12-07T03:45:00Z", "last_used_at": None}
                sec_state["passkeys"] = [pk]
                route.fulfill(status=201, json={"success": True, "passkey": pk, "passkeys": sec_state["passkeys"], "stepUpEnabled": sec_state["stepUpEnabled"]})
                return
            if path.startswith("/api/auth/passkeys/pk-") and method == "PATCH":
                body = route.request.post_data_json
                sec_state["passkeys"][0]["label"] = body["label"]
                route.fulfill(json={"success": True, "passkeys": sec_state["passkeys"]})
                return
            if path == "/api/auth/passkeys/step-up-policy" and method == "POST":
                body = route.request.post_data_json
                enabled = bool(body.get("enabled"))
                if not enabled and sec_state["stepUpEnabled"]:
                    hdr = route.request.headers.get("x-habuilt-step-up", "")
                    if hdr not in sec_state["stepUpTokens"]:
                        route.fulfill(status=403, json={"code": "step_up_required", "error": "Passkey verification required."})
                        return
                sec_state["stepUpEnabled"] = enabled
                route.fulfill(json={"success": True, "passkeys": sec_state["passkeys"], "stepUpEnabled": sec_state["stepUpEnabled"]})
                return
            if path == "/api/auth/passkeys/step-up/options" and method == "POST":
                route.fulfill(json={"challengeToken": "su-chal", "publicKey": {"challenge": "AQID", "rpId": "127.0.0.1", "allowCredentials": [{"type": "public-key", "id": "Y3JlZA"}]}})
                return
            if path == "/api/auth/passkeys/step-up/verify" and method == "POST":
                tok = f"su-tok-{len(sec_state['stepUpTokens']) + 1}"
                sec_state["stepUpTokens"].append(tok)
                route.fulfill(json={"success": True, "stepUpToken": tok, "expiresIn": 300})
                return
            if path == "/api/auth/sessions/revoke-others" and method == "POST":
                hdr = route.request.headers.get("x-habuilt-step-up", "")
                if sec_state["stepUpEnabled"] and hdr not in sec_state["stepUpTokens"]:
                    route.fulfill(status=403, json={"code": "step_up_required", "error": "Verify with passkey."})
                    return
                sec_state["sessions"] = [s for s in sec_state["sessions"] if s["is_current"]]
                route.fulfill(json={"success": True, "revokedCount": 1, "sessions": sec_state["sessions"]})
                return
            if path.startswith("/api/auth/passkeys/pk-") and method == "DELETE":
                sec_state["passkeys"] = []
                sec_state["stepUpEnabled"] = False
                route.fulfill(json={"success": True, "passkeys": [], "stepUpEnabled": False})
                return
            route.fallback()

        page.route("**/api/auth/**", sec_route)
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).click()

        expect(settings.get_by_role("alert")).to_have_text("Could not load active devices.")
        expect(settings.get_by_text("No active server sessions found.", exact=True)).to_have_count(0)
        settings.get_by_role("button", name="Try again", exact=True).click()

        expect(settings.get_by_text("No passkeys saved yet.", exact=True)).to_be_visible()
        expect(settings.get_by_text("Chrome on Windows", exact=True)).to_be_visible()
        expect(settings.get_by_text("Habuilt Android", exact=True)).to_be_visible()
        expect(settings.get_by_text("This device", exact=True)).to_be_visible()

        settings.get_by_role("button", name="Add passkey", exact=True).click()
        settings.get_by_role("textbox", name="Passkey name", exact=True).fill("Desk Key")
        settings.get_by_role("button", name="Create passkey", exact=True).click()
        expect(settings.get_by_text("Desk Key", exact=True)).to_be_visible()

        settings.get_by_role("button", name="Rename passkey Desk Key", exact=True).click()
        settings.get_by_role("textbox", name="Passkey name", exact=True).fill("Studio Key")
        settings.get_by_role("button", name="Save", exact=True).click()
        expect(settings.get_by_text("Studio Key", exact=True)).to_be_visible()

        step_switch = settings.get_by_role("switch").first
        step_switch.click()
        expect(step_switch).to_have_attribute("aria-checked", "true")

        # Sign out other devices triggers step-up verification seamlessly.
        settings.get_by_role("button", name="Sign out other devices", exact=True).click()
        expect(settings.get_by_text("Habuilt Android", exact=True)).to_have_count(0)
        expect(settings.get_by_text("Chrome on Windows", exact=True)).to_be_visible()

        step_switch.click()
        expect(step_switch).to_have_attribute("aria-checked", "false")

        settings.get_by_role("button", name="Remove passkey Studio Key", exact=True).click()
        expect(settings.get_by_text("No passkeys saved yet.", exact=True)).to_be_visible()

        assert settings.evaluate("el => el.scrollWidth <= el.clientWidth")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Settings Account passkeys, step-up challenge, and active devices flow cleanly", flush=True)


def check_flexible_goals_and_date_bounds(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, [
            {"id": "daily-walk", "name": "Walk outside", "startTime": "09:00", "endTime": "09:30", "scheduleType": "daily", "points": 1},
        ])
        page.goto(url, wait_until="domcontentloaded")
        expect(today(page).get_by_text("Walk outside", exact=True)).to_be_visible()
        today(page).get_by_role("button", name="Add habit", exact=True).click()
        dialog = page.get_by_role("dialog", name="Add a habit", exact=True)
        dialog.get_by_role("textbox", name="Habit name", exact=True).fill("Strength training")
        dialog.get_by_role("tab", name="Schedule", exact=True).click()
        dialog.get_by_role("button", name="Times per week", exact=True).click()
        dialog.get_by_role("button", name="3×", exact=True).click()
        dialog.get_by_label("Starts on", exact=True).fill("2026-12-10")
        dialog.get_by_label("Ends on", exact=True).fill("2026-12-05")
        dialog.get_by_role("button", name="Create habit", exact=True).click()
        expect(dialog.get_by_role("alert")).to_contain_text("End date must be on or after the start date")
        dialog.get_by_label("Starts on", exact=True).fill("2026-12-07")
        dialog.get_by_label("Ends on", exact=True).fill("2026-12-31")
        dialog.get_by_role("button", name="Create habit", exact=True).click()
        expect(dialog).to_have_count(0)

        expect(today(page).get_by_text("0/3 this week", exact=True)).to_be_visible()
        saved = next(h for h in modes["settings"]["custom_habits"] if h["name"] == "Strength training")
        assert saved["scheduleType"] == "weekly" and saved["weeklyTarget"] == 3
        assert saved["startsOn"] == "2026-12-07" and saved["endsOn"] == "2026-12-31"
        today(page).get_by_role("button", name="Strength training", exact=False).click()
        expect(today(page).get_by_role("status")).to_have_text("1 of 2 kept")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()

        # Verify met quota leaves Today on subsequent day and surfaces in Review & Calendar note.
        met_habit = {"id": "gym", "name": "Gym session", "startTime": "18:00", "endTime": "19:00", "scheduleType": "weekly", "weeklyTarget": 3, "points": 2}
        # FIXED_TIME is Monday 2026-12-07 — shift clock to Thursday 2026-12-10 with Mon/Tue/Wed already kept!
        met_ctx, met_page, _ = account_context(browser, width, 900, [
            met_habit,
            {"id": "water", "name": "Drink water", "startTime": "08:00", "endTime": "08:15", "scheduleType": "daily", "points": 1},
        ], rows=[
            {"habit_id": "gym", "month_key": "2026-12", "day": 7, "points": 2, "completed_on": "2026-12-07"},
            {"habit_id": "gym", "month_key": "2026-12", "day": 8, "points": 2, "completed_on": "2026-12-08"},
            {"habit_id": "gym", "month_key": "2026-12", "day": 9, "points": 2, "completed_on": "2026-12-09"},
        ])
        met_page.clock.set_fixed_time(datetime(2026, 12, 10, 3, 45, tzinfo=timezone.utc))
        met_page.goto(url, wait_until="domcontentloaded")
        expect(today(met_page).get_by_text("Drink water", exact=True)).to_be_visible()
        expect(today(met_page).get_by_text("Gym session", exact=True)).to_have_count(0)

        met_page.get_by_role("navigation", name="Habuilt", exact=True).get_by_role("button", name="Review", exact=True).click()
        goals = met_page.get_by_role("group", name="Weekly goals", exact=True)
        expect(goals).to_be_visible()
        expect(goals).to_contain_text("Gym session")
        expect(goals).to_contain_text("3/3")
        expect(goals).to_contain_text("met")

        open_account_view(met_page, "Settings")
        settings = met_page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Account", exact=True).click()
        settings.get_by_role("button", name="Calendar export (.ics)", exact=True).click()
        cal_dialog = met_page.get_by_role("dialog", name="Calendar export (.ics)", exact=True)
        expect(cal_dialog).to_contain_text("1 flexible weekly habit stays out of calendar exports")
        expect(cal_dialog.get_by_text("Gym session", exact=True)).to_have_count(0)
        assert met_page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        met_ctx.close()
        print(f"PASS {width}px flexible weekly quota, date bounds validation, met-goal rest day, Review pill, and Calendar exclusion", flush=True)


def check_quantitative_and_floor_habits(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, [
            {"id": "daily-walk", "name": "Walk outside", "startTime": "09:00", "endTime": "09:30", "scheduleType": "daily", "points": 1},
        ])
        page.goto(url, wait_until="domcontentloaded")
        expect(today(page).get_by_text("Walk outside", exact=True)).to_be_visible()

        today(page).get_by_role("button", name="Add habit", exact=True).click()
        dialog = page.get_by_role("dialog", name="Add a habit", exact=True)
        dialog.get_by_role("textbox", name="Habit name", exact=True).fill("Hydrate well")
        dialog.locator("#habit-points").fill("4")
        dialog.get_by_role("tab", name="Helpers", exact=True).click()
        dialog.get_by_role("button", name="Count", exact=True).click()
        dialog.get_by_label("Target", exact=True).fill("2000")
        dialog.get_by_label("Unit", exact=True).fill("ml")
        dialog.get_by_label("Quick add step", exact=False).fill("500")
        dialog.get_by_label("Floor description", exact=True).fill("One glass")
        dialog.get_by_label("Floor target", exact=True).fill("1000")
        dialog.get_by_role("button", name="Create habit", exact=True).click()
        expect(dialog).to_have_count(0)

        saved = next(h for h in modes["settings"]["custom_habits"] if h["name"] == "Hydrate well")
        assert saved["trackingMode"] == "count" and saved["targetValue"] == 2000 and saved["unit"] == "ml"
        assert saved["stepValue"] == 500 and saved["floorValue"] == 1000 and saved["floorLabel"] == "One glass"

        # Inline +500 ml logs partial progress (0 pts, stays open on Today).
        actions = today(page).get_by_role("group", name="Quick actions for Hydrate well", exact=True)
        expect(actions).to_be_visible()
        actions.get_by_role("button", name="+500 ml", exact=True).click()
        expect(today(page).get_by_text("500 / 2000 ml", exact=True)).to_be_visible()
        expect(today(page).get_by_role("status")).to_have_text("0 of 2 kept")
        expect(today(page).get_by_text("0 pts earned", exact=True)).to_be_visible()

        # Stepping again hits Floor (1000 ml -> kept, default ceil(4/2) = 2 pts).
        actions.get_by_role("button", name="+500 ml", exact=True).click()
        expect(today(page).get_by_role("status")).to_have_text("1 of 2 kept")
        expect(today(page).get_by_text("2 pts earned", exact=True)).to_be_visible()

        # Expand Kept today and upgrade Floor -> Full (4 pts).
        today(page).get_by_role("button", name="Kept today", exact=False).click()
        kept_list = today(page).get_by_role("list", name="Kept habits", exact=True)
        expect(kept_list).to_contain_text("Floor · 1000 / 2000 ml")
        kept_list.get_by_role("button", name="Upgrade to full", exact=True).click()
        expect(today(page).get_by_text("4 pts earned", exact=True)).to_be_visible()
        expect(kept_list).to_contain_text("2000 / 2000 ml")

        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px quantitative count, partial progress, floor tier, and full upgrade flow cleanly", flush=True)


def check_appearance_and_accessibility(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, [
            {"id": "daily-walk", "name": "Walk outside", "startTime": "09:00", "endTime": "09:30", "scheduleType": "daily", "points": 1},
        ])
        page.goto(url, wait_until="domcontentloaded")
        expect(today(page).get_by_text("Walk outside", exact=True)).to_be_visible()

        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Appearance", exact=True).click()
        expect(settings.get_by_role("heading", name="Theme", exact=True)).to_be_visible()

        # Switch to Dark mode
        settings.get_by_role("button", name="Dark", exact=False).click()
        expect(page.locator("html")).to_have_attribute("data-theme", "dark")
        expect(page.locator("body")).to_have_css("background-color", "rgb(14, 18, 15)")
        assert page.evaluate("document.querySelector('meta[name=\"theme-color\"]').content") == "#0E120F"

        # Enable High contrast (AAA Dark)
        contrast_switch = settings.get_by_role("switch", name="High contrast", exact=True)
        contrast_switch.click()
        expect(contrast_switch).to_have_attribute("aria-checked", "true")
        expect(page.locator("html")).to_have_attribute("data-contrast", "high")
        expect(page.locator("body")).to_have_css("background-color", "rgb(8, 10, 8)")
        glow = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--circadian-glow').trim()")
        assert glow == "none", f"Expected circadian glow disabled in HC, got: {glow}"

        # Switch to Extra large (125%) text size and verify zero horizontal overflow
        settings.get_by_role("button", name="Extra large", exact=False).click()
        expect(page.locator("html")).to_have_attribute("data-text-size", "xl")
        expect(page.locator("html")).to_have_css("font-size", "20px")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Set Week starts on = Sunday and verify Reset to default leaves weekStart untouched.
        settings.get_by_role("group", name="Week starts on", exact=True).get_by_role("button", name="Sunday", exact=False).click()

        # Confirm server payload received
        assert modes["settings"]["appearance_preferences"] == {
            "themeMode": "dark",
            "highContrast": True,
            "textSize": "xl",
            "weekStart": "sun",
        }

        # Close Settings, check Today contrast & overflow
        settings.get_by_role("button", name="Close settings", exact=True).click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Reload preserves appearance immediately from localStorage / server
        page.reload(wait_until="domcontentloaded")
        expect(page.locator("html")).to_have_attribute("data-theme", "dark")
        expect(page.locator("html")).to_have_attribute("data-contrast", "high")
        expect(page.locator("html")).to_have_attribute("data-text-size", "xl")

        # Reset to default restores Calm Ivory Light cleanly WITHOUT resetting weekStart=sun!
        open_account_view(page, "Settings")
        settings = page.get_by_role("dialog", name="Settings", exact=True)
        settings.get_by_role("button", name="Appearance", exact=True).click()
        settings.get_by_role("button", name="Reset to default", exact=True).click()
        expect(page.locator("html")).to_have_attribute("data-theme", "light")
        expect(page.locator("html")).to_have_attribute("data-contrast", "normal")
        expect(page.locator("html")).to_have_attribute("data-text-size", "md")
        expect(page.locator("body")).to_have_css("background-color", "rgb(246, 247, 241)")
        assert modes["settings"]["appearance_preferences"]["weekStart"] == "sun"
        settings.get_by_role("button", name="Close settings", exact=True).click()

        # Verify HabitFormModal reorders Custom days (Sun first) and updates quota copy
        today(page).get_by_role("button", name="Add habit", exact=True).click()
        hform = page.get_by_role("dialog", name="Add a habit", exact=True)
        hform.get_by_role("tab", name="Schedule", exact=True).click()
        hform.get_by_role("button", name="Custom days", exact=True).click()
        expect(hform.locator("#habit-days button").first).to_have_text("Sun")
        hform.get_by_role("button", name="Times per week", exact=True).click()
        expect(hform).to_contain_text("Sunday–Saturday week")
        hform.get_by_role("button", name="Close habit form", exact=True).click()

        # Verify Habits Calendar grid starts with Sun
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        page.locator("#habits").get_by_role("button", name="Calendar", exact=True).click()
        expect(page.locator(".habit-calendar__weekday").first).to_have_text("Sun")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Appearance Dark, High Contrast AAA, 125% text, weekStart Sunday parity, and Reset to default", flush=True)


def check_weekly_experiment(browser, url):
    for width in (390, 800, 1440):
        habits = [
            {"id": "walk", "name": "Walk outside", "category": "fitness", "points": 2, "isTimed": True, "startTime": "07:00", "endTime": "07:30", "time": "07:00", "timeSlot": "morning", "scheduleType": "daily"},
            {"id": "read", "name": "Read 20 pages", "category": "rest", "points": 2, "isTimed": True, "startTime": "21:00", "endTime": "21:30", "time": "21:00", "timeSlot": "evening", "scheduleType": "daily"},
        ]
        rows = [
            {"habit_id": "walk", "month_key": MONTH, "day": 7, "points": 2, "completion_tier": "full"},
            {"habit_id": "walk", "month_key": MONTH, "day": 8, "points": 2, "completion_tier": "full"},
            {"habit_id": "walk", "month_key": MONTH, "day": 9, "points": 2, "completion_tier": "full"},
        ]
        context, page, modes = account_context(browser, width, 900, habits, rows)
        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=2))  # Wed 2026-12-09
        history = [{"from": "2026-11-30", "habits": habits}]
        modes["settings"]["habit_schedule_history"] = history
        page.route("**/api/sunday-review?date=2026-12-09", lambda route: route.fulfill(json={
            "title": "Week of 7-9 Dec",
            "week_start": "2026-12-07",
            "week_start_day": "mon",
            "week_end": "2026-12-09",
            "completed_slots": 3,
            "scheduled_completed_slots": 3,
            "unknown_schedule_days": 0,
            "open_slots": 1,
            "missed_slots": 2,
            "streak": 3,
            "days": [
                {"date": "2026-12-07", "label": "Mon", "day": 7, "scheduled": 2, "completed": 1, "scheduledCompleted": 1, "scheduleKnown": True, "isToday": False, "isFuture": False},
                {"date": "2026-12-08", "label": "Tue", "day": 8, "scheduled": 2, "completed": 1, "scheduledCompleted": 1, "scheduleKnown": True, "isToday": False, "isFuture": False},
                {"date": "2026-12-09", "label": "Wed", "day": 9, "scheduled": 2, "completed": 1, "scheduledCompleted": 1, "scheduleKnown": True, "isToday": True, "isFuture": False},
                {"date": "2026-12-10", "label": "Thu", "day": 10, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
                {"date": "2026-12-11", "label": "Fri", "day": 11, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
                {"date": "2026-12-12", "label": "Sat", "day": 12, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
                {"date": "2026-12-13", "label": "Sun", "day": 13, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
            ],
            "weekly_goals": [],
            "last_week": {
                "week_start": "2026-11-30",
                "week_end": "2026-12-02",
                "elapsed_days": 3,
                "completed_slots": 2,
                "scheduled_completed_slots": 2,
                "open_slots": 0,
                "missed_slots": 4,
                "unknown_schedule_days": 0,
                "full_week_completed_slots": 5,
                "full_week_scheduled_completed_slots": 5,
            },
            "habit_comparisons": {
                "walk": {"kept": 2, "scheduled": 3, "missed": 1, "scheduleKnown": True},
                "read": {"kept": 0, "scheduled": 3, "missed": 3, "scheduleKnown": True},
            },
            "share_text": "Week of 7-9 Dec\nCompleted: 3\nOpen today: 1\nMissed: 2\nStreak: 3 days",
        }))

        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Review", exact=True).click()
        review = page.locator("#weekly-review")

        # Delta row & Keep doing highlight
        expect(review.locator(".week-hero__delta")).to_contain_text("+1 kept vs. last week (3 vs. 2, first 3 days)")
        expect(review.locator(".week-hero__delta")).to_contain_text("Last week full: 5 kept")
        expect(review.locator(".week-hero__keep-doing")).to_contain_text("Walk outside")

        # Draft an unsaved reflection note, then apply Pause 1 week and verify note survives.
        note = review.get_by_label("What will you try next week?")
        note.fill("Keep evening lighter")

        exp_card = review.locator(".week-exp-card")
        exp_card.get_by_role("button", name="Pause 1 week", exact=True).click()
        expect(exp_card.locator(".week-exp-preview")).to_contain_text("Pause 7 days (2026-12-10 to 2026-12-16)")
        exp_card.get_by_role("button", name="Apply experiment", exact=True).click()

        expect(exp_card.locator(".week-exp-active")).to_be_visible()
        expect(exp_card.locator(".week-exp-active")).to_contain_text("Active")
        expect(note).to_have_value("Keep evening lighter")

        # Verify today (2026-12-09) was not added to skippedDates, and tomorrow..+7 were.
        read_habit = next(h for h in modes["settings"]["custom_habits"] if h["id"] == "read")
        assert "2026-12-09" not in read_habit.get("skippedDates", [])
        assert "2026-12-10" in read_habit.get("skippedDates", [])
        assert "2026-12-16" in read_habit.get("skippedDates", [])

        # Revert restores cleanly and records history.
        exp_card.get_by_role("button", name="Revert", exact=True).click()
        expect(exp_card.locator(".week-exp-active")).to_have_count(0)
        expect(exp_card.locator("details.week-exp-history")).to_be_visible()
        exp_card.locator("details.week-exp-history summary").click()
        expect(exp_card.locator("details.week-exp-history")).to_contain_text("Reverted")
        expect(note).to_have_value("Keep evening lighter")
        read_after = next(h for h in modes["settings"]["custom_habits"] if h["id"] == "read")
        assert not read_after.get("skippedDates")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Phase 5C-1 delta row, Keep doing, Pause 1 week, Revert, history, and unsaved notes preservation", flush=True)


def check_habit_stacking(browser, url):
    for width in (390, 800, 1440):
        habits = [
            {"id": "wake", "name": "Wake up early", "category": "rest", "points": 1, "isTimed": True, "startTime": "06:00", "endTime": "06:15", "time": "06:00", "timeSlot": "morning", "scheduleType": "daily"},
            {"id": "walk", "name": "Morning walk", "category": "fitness", "points": 2, "isTimed": True, "startTime": "07:00", "endTime": "07:30", "time": "07:00", "timeSlot": "morning", "scheduleType": "daily"},
        ]
        context, page, modes = account_context(browser, width, 900, habits, [])
        page.goto(url, wait_until="domcontentloaded")

        # Create a stacked habit via Helpers tab using quick anchor cue chip + 5 min follow-up alert
        today(page).get_by_role("button", name="Add habit", exact=True).click()
        form = page.get_by_role("dialog", name="Add a habit", exact=True)
        form.get_by_role("textbox", name="Habit name").fill("Take vitamins")
        form.get_by_role("tab", name="Helpers", exact=True).click()
        form.get_by_role("button", name="After morning coffee", exact=True).click()
        expect(form.locator("#habit-cue")).to_have_value("After morning coffee")
        form.locator("#habit-after").select_option("walk")
        form.get_by_role("button", name="5 min later", exact=True).click()
        expect(form).to_contain_text("On web, delayed alerts fire while Habuilt stays open")
        form.get_by_role("button", name="Create habit", exact=True).click()
        expect(form).to_have_count(0)

        # Verify stacked chip + 1-level indent right under Morning walk on Today
        stacked_item = page.locator("li.today-plan__stacked-item")
        expect(stacked_item).to_be_visible()
        expect(stacked_item).to_contain_text("After Morning walk")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Verify Habits list also shows the stacked chip & zero overflow
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        expect(page.locator(".habit-schedule-badge--stack")).to_contain_text("After Morning walk")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Back to Today: complete Morning walk -> Next up in stack handoff banner appears
        nav.get_by_role("button", name="Today", exact=True).click()
        walk_btn = today(page).locator('li[data-habit-id="walk"] [data-today-check-in]')
        walk_btn.click()
        banner = page.locator(".today-plan__stack-banner")
        expect(banner).to_be_visible()
        expect(banner).to_contain_text("Take vitamins")
        expect(banner).to_contain_text("After Morning walk")

        # Undo Morning walk from Kept today -> handoff banner clears cleanly
        today(page).locator("[data-today-kept-toggle]").click()
        today(page).locator('#today-kept-list button', has_text="Morning walk").click()
        expect(banner).to_have_count(0)

        # Delete parent habit -> stacked link clears cleanly on child
        nav.get_by_role("button", name="Habits", exact=True).click()
        page.get_by_role("button", name="Edit habit: Morning walk", exact=True).click()
        edit_form = page.get_by_role("dialog", name="Edit habit", exact=True)
        edit_form.get_by_role("tab", name="Schedule", exact=True).click()
        edit_form.get_by_role("button", name="Delete habit", exact=True).click()
        edit_form.get_by_role("button", name="Confirm deletion", exact=True).click()
        expect(edit_form).to_have_count(0)
        child = next(h for h in modes["settings"]["custom_habits"] if h["name"] == "Take vitamins")
        assert not child.get("afterHabitId")
        assert child.get("followUpDelayMinutes") is None
        context.close()
        print(f"PASS {width}px Phase 5C-2a habit stacking, indent, handoff banner, undo, and delete cleanup", flush=True)


def check_routine_sharing(browser, url):
    import base64
    import json

    for width in (390, 800, 1440):
        habits = [
            {"id": "walk", "name": "Morning walk", "category": "fitness", "points": 2, "isTimed": True, "startTime": "07:00", "endTime": "07:30", "time": "07:00", "timeSlot": "morning", "scheduleType": "daily", "hint": "Shoes by the door"},
        ]
        context, page, modes = account_context(browser, width, 900, habits, [])
        page.goto(url, wait_until="domcontentloaded")

        # Open from Habits -> Share & print
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        page.locator("#habits-btn-share").click()
        modal = page.get_by_role("dialog", name="Routine card, share & starters", exact=True)
        expect(modal).to_be_visible()

        # Print card: toggle 7-day grid and verify weekday header
        modal.get_by_role("button", name="7-day grid", exact=True).click()
        expect(modal.locator(".rs-sheet-table")).to_contain_text("Mon")
        expect(modal.locator(".rs-sheet-table")).to_contain_text("Morning walk")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Share & QR: QR image renders cleanly
        modal.get_by_role("tab", name="Share & QR", exact=True).click()
        expect(modal.locator("img.rs-qr-img")).to_be_visible()

        # Starters -> Preview & edit -> defaults to Add new only
        modal.get_by_role("tab", name="Starters", exact=True).click()
        expect(modal).to_contain_text("Morning reset")
        modal.locator(".rs-starter-card", has_text="Morning reset").get_by_role("button", name="Preview & edit", exact=True).click()
        expect(modal.get_by_role("button", name="Add new only", exact=True)).to_have_attribute("aria-pressed", "true")
        modal.get_by_role("button", name="Close routine share dialog", exact=True).click()
        expect(modal).to_have_count(0)

        # Open a stateless /#routine=j.<base64url> link -> opens Import preview, imports additively, clears hash
        payload = {
            "v": 1,
            "title": "Shared test pack",
            "habits": [
                {"id": "s1", "name": "Evening journal", "points": 1, "category": "rest", "isTimed": True, "startTime": "21:00", "endTime": "21:15", "timeSlot": "evening", "scheduleType": "daily"},
            ],
        }
        encoded = "j." + base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii").rstrip("=")
        page.goto(f"{url}#routine={encoded}", wait_until="domcontentloaded")
        modal = page.get_by_role("dialog", name="Routine card, share & starters", exact=True)
        expect(modal).to_be_visible()
        expect(modal).to_contain_text("Shared test pack")
        assert "#routine=" not in page.url
        modal.get_by_role("button", name="Add 1 habit", exact=True).click()
        expect(modal).to_have_count(0)
        assert any(h["name"] == "Evening journal" for h in modes["settings"]["custom_habits"])
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Phase 5C-2b print card, QR share, starters, and /#routine= import preview", flush=True)


def check_reward_refinements(browser, url):
    for width in (390, 800, 1440):
        context, page, modes = account_context(browser, width, 900, HABITS, [
            {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 2},
            {"habit_id": "tidy", "month_key": MONTH, "day": DAY, "points": 3},
        ])
        modes["rewards_payload"] = {
            "balance": 5,
            "earned": 5,
            "spent": 0,
            "rewards": [
                {"id": "tea", "name": "Loose leaf tea", "cost_points": 2, "is_favorite": False},
                {"id": "meal", "name": "Favorite lunch", "cost_points": 8, "is_favorite": False},
                {"id": "hike", "name": "Weekend hike", "cost_points": 15, "is_favorite": False},
            ],
            "redemptions": [],
        }
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        # Quiet dot appears on Today while button accessible name stays strictly "Rewards"
        rewards_btn = nav.get_by_role("button", name="Rewards", exact=True)
        expect(rewards_btn).to_be_visible()
        expect(rewards_btn.locator("[data-reward-ready-dot]")).to_be_visible()
        # sr-only hint stays linked via aria-describedby without overflowing into Review
        expect(rewards_btn).to_have_attribute("aria-describedby", "rewards-ready-hint")
        hint = page.locator("#rewards-ready-hint")
        hint_box = hint.bounding_box()
        assert hint_box is not None and hint_box["width"] <= 2 and hint_box["height"] <= 2, f"rewards-ready-hint not visually hidden: {hint_box}"
        nav_box = nav.bounding_box()
        review_box = nav.get_by_role("button", name="Review", exact=True).bounding_box()
        assert nav_box is not None and review_box is not None and review_box["x"] + review_box["width"] <= nav_box["x"] + nav_box["width"] + 1
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Visiting Rewards clears dot and stays clear on Today until balance grows
        rewards_btn.click()
        rewards = page.locator("#rewards")
        expect(rewards.get_by_text("Next target: Favorite lunch")).to_be_visible()
        nav.get_by_role("button", name="Today", exact=True).click()
        expect(rewards_btn.locator("[data-reward-ready-dot]")).to_have_count(0)

        # Favorite Weekend hike -> pinned first and becomes hero Pinned target
        rewards_btn.click()
        rewards.get_by_role("button", name="Favorite Weekend hike", exact=True).click()
        expect(rewards.get_by_text("Pinned target: Weekend hike")).to_be_visible()
        expect(rewards.locator("[data-reward-card]").first).to_have_attribute("data-reward-card", "hike")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Two-step inline confirm: Escape cancels cleanly without deducting points
        tea_card = rewards.locator('[data-reward-card="tea"]')
        tea_card.get_by_role("button", name="Redeem now", exact=True).click()
        expect(tea_card.get_by_role("button", name="Confirm redeem", exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        expect(tea_card.get_by_role("button", name="Redeem now", exact=True)).to_be_visible()
        expect(rewards.locator(".reward-shop__value strong")).to_have_text("5")

        # Confirm redeem -> calm receipt banner + append-only history summary totals
        tea_card.get_by_role("button", name="Redeem now", exact=True).click()
        tea_card.get_by_role("button", name="Confirm redeem", exact=True).click()
        receipt = rewards.locator("[data-reward-receipt]")
        expect(receipt).to_contain_text("Claimed: Loose leaf tea")
        expect(receipt).to_contain_text("3 pts left")
        expect(rewards.locator(".reward-shop__value strong")).to_have_text("3")
        rewards.locator(".reward-shop__history summary").click()
        summary = rewards.locator(".reward-ledger-summary")
        expect(summary).to_contain_text("5 pts")
        expect(summary).to_contain_text("2 pts")
        expect(summary).to_contain_text("3 pts")
        receipt.get_by_role("button", name="Dismiss claimed reward message", exact=True).click()
        expect(receipt).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()

        # Empty catalog one-tap starter chip adds reward cleanly
        context, page, modes = account_context(browser, width, 900, HABITS)
        modes["rewards_payload"] = {"balance": 0, "earned": 0, "spent": 0, "rewards": [], "redemptions": []}
        page.goto(url, wait_until="domcontentloaded")
        page.get_by_role("navigation", name="Habuilt", exact=True).get_by_role("button", name="Rewards", exact=True).click()
        rewards = page.locator("#rewards")
        rewards.get_by_role("button", name="Coffee or tea outside 4 pts", exact=True).click()
        expect(rewards.get_by_role("heading", name="Coffee or tea outside", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Phase 5D-1 reward defaults, favorites, confirm, receipt, ledger totals, and nav dot", flush=True)


def check_partner_refinements(browser, url):
    for width in (390, 800, 1440):
        # Pending invite lifecycle + redacted preview
        context, page, modes = account_context(browser, width, 900, HABITS)
        modes["partner_mock"] = {
            "connected": False,
            "partner_nudges_enabled": False,
            "connections": [{
                "id": "pend-1",
                "user_id": USER["id"],
                "partner_user_id": None,
                "invite_code": "HAB-INITIAL",
                "status": "pending",
                "expires_at": "2026-12-14T03:45:00Z",
                "is_expired": False,
            }],
            "incoming": [],
            "sent": [],
        }
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Partner")
        modal = page.get_by_role("dialog", name="Partner", exact=True)
        expect(modal).to_contain_text("HAB-INITIAL")
        expect(modal).to_contain_text("Expires in 7 days")
        expect(modal).to_contain_text("What your partner sees")
        expect(modal).to_contain_text("Habit names — hidden")
        modal.locator("#btn-regenerate-invite").click()
        expect(modal).not_to_contain_text("HAB-INITIAL")
        expect(modal).to_contain_text("HAB-")
        modal.locator("#btn-cancel-invite").click()
        expect(modal).to_contain_text("Invite canceled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()

        # Connected: inline confirm unpair, opt-in toggle, incoming banner, preset reaction
        context, page, modes = account_context(browser, width, 900, HABITS)
        modes["partner_mock"] = {
            "connected": True,
            "partner_nudges_enabled": False,
            "partner_status": "kept",
            "partner_metrics": {"date": "2026-12-07", "status": "kept"},
            "household_day": {
                "date": "2026-12-07",
                "you": {"status": "kept", "day_type": "home"},
                "partner": {"date": "2026-12-07", "status": "kept", "day_type": None},
                "your_anchors": [],
                "shared_anchors": [],
            },
            "connections": [{
                "id": "conn-1",
                "user_id": USER["id"],
                "partner_user_id": "partner-1",
                "invite_code": "HAB-LIVE",
                "status": "connected",
                "alias": "Alex",
                "is_expired": False,
            }],
            "incoming": [{"id": "sig-in-1", "kind": "reaction", "code": "cheering", "label": "Cheering you on", "day_key": "2026-12-07"}],
            "sent": [],
        }
        page.goto(url, wait_until="domcontentloaded")
        open_account_view(page, "Partner")
        modal = page.get_by_role("dialog", name="Partner", exact=True)
        expect(modal).to_contain_text("Active Partner Link: Alex")
        switch = modal.get_by_role("switch", name="Allow gentle partner pings", exact=False)
        expect(switch).to_have_attribute("aria-checked", "false")
        switch.click()
        expect(switch).to_have_attribute("aria-checked", "true")
        modal.get_by_role("button", name="Unpair", exact=True).click()
        expect(modal.get_by_role("button", name="Confirm unpair", exact=True)).to_be_visible()
        modal.get_by_role("button", name="Cancel", exact=True).click()
        expect(modal).to_contain_text("Active Partner Link: Alex")
        modal.get_by_role("button", name="Done", exact=True).click()

        # Expand collapsed Partner / Shared day section in Today footer
        page.locator("details.today-plan__household summary").click()
        card = page.locator("#household-day")
        expect(card.locator("[data-partner-incoming-signal]")).to_contain_text("Cheering you on")
        card.get_by_role("button", name="Dismiss partner note", exact=True).click()
        expect(card.locator("[data-partner-incoming-signal]")).to_have_count(0)
        nice_btn = card.get_by_role("button", name="Nice work", exact=True)
        nice_btn.click()
        expect(nice_btn).to_have_attribute("aria-pressed", "true")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Phase 5D-2 partner expiry, regenerate, cancel, inline unpair, redacted preview, and signals", flush=True)


def check_website_utilities(browser, url):
    for width in (390, 800, 1440):
        # Homepage footer exposes Help and What's new without altering first fold
        context = browser.new_context(viewport={"width": width, "height": 900}, service_workers="block", reduced_motion="reduce")
        context.route("**/*", route_public)
        context.route("**/help", lambda route: route.fulfill(path="dist/index.html", content_type="text/html"))
        context.route("**/changelog", lambda route: route.fulfill(path="dist/index.html", content_type="text/html"))
        page = context.new_page()
        page.set_default_timeout(18000)
        page.goto(url, wait_until="domcontentloaded")
        footer = page.locator("footer")
        expect(footer.get_by_role("link", name="Help", exact=True)).to_be_visible()
        expect(footer.get_by_role("link", name="What’s new", exact=True)).to_be_visible()

        # Navigate directly to /help (SPA fallback route matches Main.vue)
        page.goto(f"{url}help", wait_until="domcontentloaded")
        expect(page.get_by_role("heading", name="Simple answers for daily check-ins", exact=True)).to_be_visible()
        preview = page.locator("[data-help-partner-preview]")
        expect(preview).to_contain_text("Kept")
        page.get_by_role("button", name="Not yet", exact=True).click()
        expect(preview).to_contain_text("Not yet")
        expect(page.get_by_role("link", name="Download Android app", exact=True)).to_have_attribute("href", "/downloads/habuilt.apk")
        search = page.locator("#help-faq-search")
        search.fill("offline")
        expect(page.get_by_text("1 answer shown", exact=True)).to_be_visible()
        search.fill("no-match-xyz")
        expect(page.get_by_text("0 answers shown", exact=True)).to_be_visible()
        page.get_by_role("button", name="Clear search", exact=True).click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Navigate to /changelog
        page.goto(f"{url}changelog", wait_until="domcontentloaded")
        expect(page.get_by_role("heading", name="Habuilt updates", exact=True)).to_be_visible()
        expect(page.locator("main")).to_contain_text("Partner invite expiry, gentle pings, and privacy preview")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Phase 5D-3 /help guide, partner explainer, install cards, FAQ search, and /changelog", flush=True)


def check_natural_habit_setup(browser, url):
    for width in (390, 800, 1440):
        habits = [
            {"id": "walk", "name": "Morning walk", "category": "fitness", "points": 2, "isTimed": True, "startTime": "07:00", "endTime": "07:30", "time": "07:00", "timeSlot": "morning", "scheduleType": "daily"},
        ]
        context, page, modes = account_context(browser, width, 900, habits)
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Habits", exact=True).click()
        page.locator("#habits-btn-add").click()
        dialog = page.get_by_role("dialog", name="Add a habit", exact=True)
        expect(dialog.get_by_role("textbox", name="Habit name", exact=True)).to_be_focused()

        nlp_input = dialog.locator("#habit-nlp-input")
        nlp_input.fill("Stretch for 20 minutes after Morning walk on weekdays, or at least 5 minutes")
        nlp_input.press("Enter")
        # Pressing Enter inside Describe a habit must fill draft, NOT close/submit modal
        expect(dialog).to_be_visible()
        expect(dialog.get_by_role("textbox", name="Habit name", exact=True)).to_have_value("Stretch")
        expect(dialog.locator(".habit-nlp__chips")).to_contain_text("20 min")
        expect(dialog.locator(".habit-nlp__chips")).to_contain_text("Weekdays")
        expect(dialog.locator(".habit-nlp__chips")).to_contain_text("After Morning walk")
        expect(dialog.locator(".habit-nlp__chips")).to_contain_text("Floor: 5 min")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Undo fill restores prior blank name
        dialog.get_by_role("button", name="Undo fill", exact=True).click()
        expect(dialog.get_by_role("textbox", name="Habit name", exact=True)).to_have_value("")

        # Refill and explicitly create habit
        dialog.get_by_role("button", name="Fill draft", exact=True).click()
        expect(dialog.get_by_role("textbox", name="Habit name", exact=True)).to_have_value("Stretch")
        dialog.get_by_role("button", name="Create habit", exact=True).click()
        expect(dialog).to_have_count(0)
        saved = next(h for h in modes["settings"]["custom_habits"] if h["name"] == "Stretch")
        assert saved["trackingMode"] == "duration"
        assert saved["targetValue"] == 20
        assert saved["scheduleType"] == "weekdays"
        assert saved["afterHabitId"] == "walk"
        assert saved["floorValue"] == 5

        # Edit habit must NOT show Describe a habit bar
        page.get_by_role("button", name="Edit habit: Stretch", exact=True).click()
        edit_dialog = page.get_by_role("dialog", name="Edit habit", exact=True)
        expect(edit_dialog.locator("[data-habit-nlp]")).to_have_count(0)
        context.close()
        print(f"PASS {width}px Pilot natural-language habit setup, chips, Undo fill, and Edit guard", flush=True)


def check_review_assistant(browser, url):
    for width in (390, 800, 1440):
        habits = [
            {"id": "walk", "name": "Walk outside", "category": "fitness", "points": 2, "isTimed": True, "startTime": "07:00", "endTime": "07:30", "time": "07:00", "timeSlot": "morning", "scheduleType": "daily"},
            {"id": "read", "name": "Read 20 pages", "category": "rest", "points": 2, "isTimed": True, "startTime": "21:00", "endTime": "21:30", "time": "21:00", "timeSlot": "evening", "scheduleType": "daily", "trackingMode": "count", "targetValue": 20, "unit": "pages"},
        ]
        rows = [
            {"habit_id": "walk", "month_key": MONTH, "day": 7, "points": 2, "completion_tier": "full"},
            {"habit_id": "walk", "month_key": MONTH, "day": 8, "points": 2, "completion_tier": "full"},
            {"habit_id": "walk", "month_key": MONTH, "day": 9, "points": 2, "completion_tier": "full"},
        ]
        context, page, modes = account_context(browser, width, 900, habits, rows)
        page.clock.set_fixed_time(FIXED_TIME + timedelta(days=2))  # Wed 2026-12-09
        modes["settings"]["habit_schedule_history"] = [{"from": "2026-11-30", "habits": habits}]
        page.route("**/api/sunday-review?date=2026-12-09", lambda route: route.fulfill(json={
            "title": "Week of 7-9 Dec",
            "week_start": "2026-12-07",
            "week_start_day": "mon",
            "week_end": "2026-12-09",
            "completed_slots": 3,
            "scheduled_completed_slots": 3,
            "unknown_schedule_days": 0,
            "open_slots": 1,
            "missed_slots": 2,
            "streak": 3,
            "days": [
                {"date": "2026-12-07", "label": "Mon", "day": 7, "scheduled": 2, "completed": 1, "scheduledCompleted": 1, "scheduleKnown": True, "isToday": False, "isFuture": False},
                {"date": "2026-12-08", "label": "Tue", "day": 8, "scheduled": 2, "completed": 1, "scheduledCompleted": 1, "scheduleKnown": True, "isToday": False, "isFuture": False},
                {"date": "2026-12-09", "label": "Wed", "day": 9, "scheduled": 2, "completed": 1, "scheduledCompleted": 1, "scheduleKnown": True, "isToday": True, "isFuture": False},
                {"date": "2026-12-10", "label": "Thu", "day": 10, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
                {"date": "2026-12-11", "label": "Fri", "day": 11, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
                {"date": "2026-12-12", "label": "Sat", "day": 12, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
                {"date": "2026-12-13", "label": "Sun", "day": 13, "scheduled": 2, "completed": 0, "scheduledCompleted": 0, "scheduleKnown": True, "isToday": False, "isFuture": True},
            ],
            "weekly_goals": [],
            "last_week": {
                "week_start": "2026-11-30",
                "week_end": "2026-12-02",
                "elapsed_days": 3,
                "completed_slots": 4,
                "scheduled_completed_slots": 4,
                "open_slots": 0,
                "missed_slots": 2,
                "unknown_schedule_days": 0,
                "full_week_completed_slots": 8,
                "full_week_scheduled_completed_slots": 8,
            },
            "habit_comparisons": {
                "walk": {"kept": 2, "scheduled": 3, "missed": 1, "scheduleKnown": True},
                "read": {"kept": 2, "scheduled": 3, "missed": 1, "scheduleKnown": True},
            },
            "share_text": "Week of 7-9 Dec\nCompleted: 3\nOpen today: 1\nMissed: 2\nStreak: 3 days",
        }))

        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Habuilt", exact=True)
        nav.get_by_role("button", name="Review", exact=True).click()
        review = page.locator("#weekly-review")
        assistant = review.locator(".week-assistant")
        expect(assistant).to_be_visible()
        expect(assistant).to_contain_text("Private review assistant")
        expect(assistant).to_contain_text("3 of 6 scheduled check-ins kept so far (-17% vs last week).")
        expect(assistant).to_contain_text("Read 20 pages")
        expect(assistant).to_contain_text("Missed 2 times this week")
        expect(assistant).to_contain_text("down from 2 of 3 last week")
        expect(assistant).to_contain_text("Based on check-in totals only. Your private notes are never read.")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        # Clicking Use suggestion pre-fills the Experiment builder without auto-saving.
        assistant.get_by_role("button", name="Use suggestion", exact=True).click()
        expect(review.locator("#week-exp-habit")).to_have_value("read")
        expect(review.locator("#week-exp-habit")).to_be_focused()
        expect(review.get_by_role("button", name="Trim target / floor", exact=True)).to_have_attribute("aria-pressed", "true")
        expect(review.locator(".week-exp-active")).to_have_count(0)
        assert not (modes["settings"].get("weekly_reviews") or {}).get("activeExperiment")

        # Dismiss for this week hides the card and persists across reload.
        assistant.get_by_role("button", name="Dismiss for this week", exact=True).click()
        expect(assistant).to_have_count(0)
        page.reload(wait_until="domcontentloaded")
        nav.get_by_role("button", name="Review", exact=True).click()
        expect(review.locator(".week-assistant")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px Release 2 private review assistant, pre-fill without auto-apply, and weekly dismiss persistence", flush=True)


def check():
    server = FixtureServer(("127.0.0.1", 0), partial(SilentHandler, directory="dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    print("Local preview serving the built app", flush=True)
    try:
        with sync_playwright() as playwright:
            print("Launching browser", flush=True)
            browser = playwright.chromium.launch(headless=True)
            check_public_startup(browser, url)
            check_public_copy(browser, url)
            check_signup_entry(browser, url)
            check_preview_tabs(browser, url)
            check_public_phase5_entry(browser, url)
            check_privacy_sections(browser, url)
            context, page, modes = account_context(browser, 390, 844, HABITS, [
                {"habit_id": "water", "month_key": MONTH, "day": DAY, "points": 1},
            ])
            startup_size = watch_startup_assets(page)
            page.goto(url, wait_until="domcontentloaded", timeout=15000)
            content = today(page)
            expect(content.get_by_role("heading", name="Today")).to_be_visible()
            expect(content.get_by_role("status")).to_have_text("1 of 6 kept")
            remaining = content.get_by_role("group", name="Habits remaining today")
            expect(remaining.get_by_role("button")).to_have_count(5)
            expect(remaining.get_by_role("button").first).to_contain_text("Walk outside")
            expect(content.get_by_text("Due now")).to_be_visible()
            size = startup_size()
            assert size <= TODAY_BUDGET, f"Today startup {size} bytes exceeds {TODAY_BUDGET}"
            print(f"PASS Today startup compressed CSS and JS ({size} bytes)", flush=True)
            assert page.locator("body").evaluate("(body) => body.scrollWidth <= innerWidth")


            content.get_by_role("button", name="Walk outside", exact=False).press("Enter")
            expect(content.get_by_role("status")).to_have_text("2 of 6 kept")
            assert "walk" in modes["post"]
            assert page.evaluate("Boolean(document.activeElement.closest('[data-today-check-in], [data-today-kept-toggle]'))")
            content.get_by_role("button", name="Kept today", exact=False).click()
            content.get_by_role("list", name="Kept habits").get_by_role("button", name="Walk outside", exact=False).click()
            expect(content.get_by_role("status")).to_have_text("1 of 6 kept")
            assert "walk" in modes["delete"]

            modes["reject"].add("tidy")
            content.get_by_role("button", name="Clear the desk", exact=False).click()
            expect(content.get_by_role("button", name="Clear the desk", exact=False)).to_contain_text("Couldn’t save")
            expect(content.get_by_role("status")).to_have_text("1 of 6 kept")
            assert "tidy" not in modes["delete"]
            modes["reject"].clear()
            content.get_by_role("button", name="Clear the desk", exact=False).click()
            expect(content.get_by_role("status")).to_have_text("2 of 6 kept")

            modes["network_down"] = True
            page.evaluate("window.dispatchEvent(new Event('offline'))")
            content.get_by_role("button", name="Stretch for five minutes", exact=False).click()
            expect(content.get_by_role("button", name="Stretch for five minutes", exact=False)).to_contain_text("Waiting to sync")
            expect(content.get_by_role("status")).to_have_text("2 of 6 kept")
            modes["network_down"] = False
            page.evaluate("window.dispatchEvent(new Event('online'))")
            expect(content.get_by_role("status")).to_have_text("3 of 6 kept")
            page.reload()
            expect(today(page).get_by_role("status")).to_have_text("3 of 6 kept")
            print("PASS mobile scheduled list, keyboard check-in, undo, rejection, retry and offline recovery", flush=True)
            context.close()

            context, page, _ = account_context(browser, 1440, 940, HABITS)
            page.goto(url + "?month=11&year=2026")
            expect(today(page).get_by_role("status")).to_have_text("0 of 6 kept")
            expect(today(page).locator("time")).to_have_attribute("datetime", "2026-12-07")

            print("PASS desktop and historical link returns Today to the local date", flush=True)
            context.close()

            for width in (390, 800, 1440):
                context, page, modes = account_context(browser, width, 900, [])
                page.goto(url, wait_until="domcontentloaded")
                modes["hold_settings"] = True
                today(page).get_by_role("button", name="Add a habit").click()
                dialog = page.get_by_role("dialog", name="Add a habit")
                field = dialog.get_by_role("textbox", name="Habit name")
                expect(field).to_be_focused()
                field.fill("Journal")
                dialog.get_by_role("button", name="Create habit").click()
                expect(dialog.get_by_role("button", name="Saving…")).to_be_disabled()
                expect(today(page).get_by_role("button", name="Journal")).to_have_count(0)
                for _ in range(50):
                    if "held_settings" in modes:
                        break
                    page.wait_for_timeout(100)
                assert "held_settings" in modes and not modes["post"]
                modes["hold_settings"] = False
                modes["save_settings"](modes.pop("held_settings"))
                expect(dialog).to_have_count(0)
                today(page).get_by_role("button", name="Journal").click()
                expect(today(page).get_by_role("status")).to_have_text("1 of 1 kept")
                assert len(modes["post"]) == 1
                print(f"PASS {width}px first habit saves before its first check-in", flush=True)
                context.close()

            context, page, _ = account_context(browser, 390, 844, [
                {"id": "weekend", "name": "Weekend walk", "scheduleType": "weekends"},
            ])
            page.goto(url)
            expect(today(page).get_by_text("Nothing scheduled today")).to_be_visible()
            today(page).get_by_role("button", name="View your habits").click()
            expect(today(page)).to_have_count(0)
            print("PASS planned rest day and navigation to Habits", flush=True)
            context.close()
            check_review_open_slots(browser, url)
            check_historical_schedule(browser, url)
            check_today_checklist_structure(browser, url)
            check_habits_badge_contrast(browser, url)
            check_point_targets(browser, url)
            check_daily_filters(browser, url)
            check_first_habit(browser, url)
            check_focus_flow(browser, url)
            check_review_reflection(browser, url)
            check_insights_flow(browser, url)
            check_export_formats(browser, url)
            check_account_rewards(browser, url)
            check_phase3_features(browser, url)
            check_backup_import(browser, url)
            check_backup_exports(browser, url)
            check_pause_and_skip(browser, url)
            check_pause_auto_resume(browser, url)
            check_duplicate_habit(browser, url)
            check_habit_search(browser, url)
            check_review_habit_suggestions(browser, url)
            check_starter_selection(browser, url)
            check_install_entry(browser, url)
            check_reminder_delivery(browser, url)
            check_reminder_center_and_habit_overrides(browser, url)
            check_notification_owner_scope(browser, url)
            check_reminder_save_retry(browser, url)
            check_coach_sharing(browser, url)
            check_calendar_focus(browser, url)
            check_internal_tab_links(browser, url)
            check_calendar_accuracy(browser, url)
            check_calendar_export(browser, url)
            check_passkeys_and_active_sessions(browser, url)
            check_flexible_goals_and_date_bounds(browser, url)
            check_quantitative_and_floor_habits(browser, url)
            check_appearance_and_accessibility(browser, url)
            check_weekly_experiment(browser, url)
            check_habit_stacking(browser, url)
            check_routine_sharing(browser, url)
            check_reward_refinements(browser, url)
            check_partner_refinements(browser, url)
            check_website_utilities(browser, url)
            check_natural_habit_setup(browser, url)
            check_review_assistant(browser, url)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    check()
