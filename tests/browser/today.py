from datetime import datetime, timedelta, timezone
from functools import partial
from gzip import compress
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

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


def account_context(browser, width, height, habits, rows=()):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  timezone_id="Asia/Kolkata", service_workers="block", reduced_motion="reduce")
    settings = {"custom_habits": list(habits), "weekly_reviews": {"listSaved": True}, "updated_at": "2026-12-06"}
    ledger = {row["habit_id"]: row for row in rows}
    modes = {"network_down": False, "reject": set(), "post": [], "delete": [], "hold_settings": False}
    modes["coach_events"] = []
    coach = {"available": True, "enabled": False}

    def save_settings(route):
        settings.update(route.request.post_data_json)
        route.fulfill(json={"success": True, "updated_at": settings["updated_at"]})

    modes["save_settings"] = save_settings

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
                route.fulfill(json=list(ledger.values()))
                return
            data = route.request.post_data_json
            assert data["user_id"] == USER["id"] and data["day"] == DAY and data["month_key"] == MONTH
            habit_id = data["habit_id"]
            if modes["network_down"]:
                route.abort()
            elif method == "POST":
                modes["post"].append(habit_id)
                if habit_id in modes["reject"] or not any(str(habit["id"]) == habit_id for habit in settings["custom_habits"]):
                    route.fulfill(status=422, json={"error": "Unknown habit"})
                    return
                ledger[habit_id] = {"habit_id": habit_id, "month_key": MONTH, "day": DAY, "points": 3}
                route.fulfill(json={"success": True, "points": 3})
            elif method == "DELETE":
                modes["delete"].append(habit_id)
                ledger.pop(habit_id, None)
                route.fulfill(json={"success": True})
            return
        if path == "/api/partner-connections":
            route.fulfill(json=[])
            return
        route.fulfill(json={"success": True})

    context.route("**/*", route_request)
    context.add_init_script("localStorage.setItem('habuilt_onboarding_completed_beta-fixture', 'true')")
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
        expect(rewards_panel.get_by_role("button", name="Claimed").first).to_be_visible()
        expect(rewards_panel.get_by_text("1 pts ready")).to_be_visible()
        tabs.get_by_role("tab", name="Today", exact=True).click()
        walk_btn.click()
        tabs.get_by_role("tab", name="Rewards", exact=True).click()
        expect(rewards_panel.get_by_text("1 pts ready")).to_be_visible()
        expect(rewards_panel.get_by_role("button", name="Claimed")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        context.close()
        print(f"PASS {width}px preview tab navigation, panel associations, and focus return", flush=True)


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


def check():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SilentHandler, directory="dist"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    print("Local preview serving the built app", flush=True)
    try:
        with sync_playwright() as playwright:
            print("Launching browser", flush=True)
            browser = playwright.chromium.launch(headless=True)
            check_public_startup(browser, url)
            check_signup_entry(browser, url)
            check_preview_tabs(browser, url)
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
            check_today_checklist_structure(browser, url)
            check_habits_badge_contrast(browser, url)
            check_reminder_delivery(browser, url)
            check_coach_sharing(browser, url)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    check()
