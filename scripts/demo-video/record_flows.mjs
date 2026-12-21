// Drives real product flows with Playwright (Chromium) and records each scene.
// Usage: node scripts/demo-video/record_flows.mjs [outDir] [sceneName...]
// DEMO_BASE overrides the deployment (default: the Render production URL).
import { chromium } from "playwright";
import { mkdir, rename, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const BASE = (process.env.DEMO_BASE ?? "https://patchline-3i4e.onrender.com").replace(/\/$/, "");
const OUT = path.resolve(process.argv[2] ?? path.join(ROOT, ".tmp", "video", "screen"));
const ONLY = process.argv.slice(3);
const ADMIN = { email: "admin@patchline.demo", password: "patchline-demo" };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function installCursor() {
  if (window.__demoCursorInstalled) return;
  window.__demoCursorInstalled = true;
  const mount = () => {
    if (document.getElementById("__demo_cursor")) return;
    const el = document.createElement("div");
    el.id = "__demo_cursor";
    Object.assign(el.style, {
      position: "fixed", left: "8px", top: "8px", width: "22px", height: "22px",
      marginLeft: "-11px", marginTop: "-11px", borderRadius: "50%",
      background: "rgba(199,243,107,0.95)", border: "2px solid rgba(7,16,17,0.85)",
      boxShadow: "0 0 0 6px rgba(199,243,107,0.22)", zIndex: "2147483647",
      pointerEvents: "none", transition: "box-shadow 90ms linear",
    });
    document.documentElement.appendChild(el);
    const move = (e) => { el.style.left = `${e.clientX}px`; el.style.top = `${e.clientY}px`; };
    window.addEventListener("mousemove", move, true);
    window.addEventListener("mousedown", () => { el.style.boxShadow = "0 0 0 15px rgba(199,243,107,0.14)"; }, true);
    window.addEventListener("mouseup", () => { el.style.boxShadow = "0 0 0 6px rgba(199,243,107,0.22)"; }, true);
    move({ clientX: 960, clientY: 560 });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
}

async function apiLogin() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ADMIN),
  });
  if (!res.ok) throw new Error(`login failed ${res.status}`);
  const cookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
  const raw = cookies.find((c) => c.includes("patchline_session=")) ?? "";
  const value = raw.split("patchline_session=")[1]?.split(";")[0];
  if (!value) throw new Error("no session cookie returned");
  const body = await res.json();
  return { cookie: value, tenantId: body.user.tenantId };
}

async function apiGet(session, pathname) {
  const res = await fetch(BASE + pathname, { headers: { cookie: `patchline_session=${session}` } });
  if (!res.ok) throw new Error(`GET ${pathname} -> ${res.status}`);
  return res.json();
}

async function center(page, locator, settle = 120) {
  await locator.scrollIntoViewIfNeeded();
  await sleep(settle);
  const box = await locator.boundingBox();
  if (!box) throw new Error("element has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function hover(page, locator, hold = 450) {
  const { x, y } = await center(page, locator);
  await page.mouse.move(x, y, { steps: 10 });
  await sleep(hold);
}

async function click(page, locator, settle = 220) {
  const { x, y } = await center(page, locator);
  await page.mouse.move(x, y, { steps: 10 });
  await sleep(settle);
  await page.mouse.down();
  await sleep(80);
  await page.mouse.up();
  await sleep(140);
}

async function scroll(page, dy, steps = 24, hold = 34) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await sleep(hold);
  }
}

async function typeInto(page, locator, text, delay = 26) {
  await click(page, locator, 150);
  await page.keyboard.press("Control+A");
  await page.keyboard.type(text, { delay });
}

async function record(browser, name, session, fn) {
  if (ONLY.length && !ONLY.includes(name)) return null;
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
    deviceScaleFactor: 1,
    locale: "en-US",
    colorScheme: "dark",
  });
  await context.addInitScript(installCursor);
  if (session) {
    await context.addCookies([{
      name: "patchline_session", value: session, domain: new URL(BASE).hostname, path: "/",
      httpOnly: true, secure: BASE.startsWith("https://"), sameSite: "Lax",
    }]);
  }
  const page = await context.newPage();
  const started = Date.now();
  const rawPath = path.join(OUT, `${name}-recording.webm`);
  try {
    await fn(page);
  } finally {
    const video = page.video();
    await page.close();
    await context.close();
    const produced = await video.path().catch(() => null);
    if (produced) {
      const final = path.join(OUT, `${name}.webm`);
      await rm(final, { force: true });
      await rename(produced, final).catch(async () => {
        const { copyFile } = await import("node:fs/promises");
        await copyFile(produced, final);
      });
      console.log(`[record] ${name}: ${((Date.now() - started) / 1000).toFixed(1)}s -> ${path.relative(ROOT, final)}`);
    }
  }
}

async function waitForServer(attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(`${BASE}/healthz`).catch(() => null);
    if (res?.ok) return;
    await sleep(5000);
  }
  throw new Error(`deployment not healthy at ${BASE}`);
}

async function main() {
  await waitForServer();
  await mkdir(OUT, { recursive: true });
  const { cookie: session } = await apiLogin();
  const { incidents } = await apiGet(session, "/api/incidents?q=PL-DEMO-2600001&limit=5");
  const water = incidents.find((i) => i.reference === "PL-DEMO-2600001") ?? incidents[0];
  if (!water) throw new Error("seeded demo incident missing");
  const detailUrl = `${BASE}/console/incidents/detail/?id=${water.id}`;
  console.log(`base=${BASE} incident=${water.reference} (${water.id})`);

  const browser = await chromium.launch({ headless: true });

  try {
    await record(browser, "concept", null, async (page) => {
      await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
      await sleep(900);
      await hover(page, page.locator("a.hero-call"), 1100);
      const phone = page.locator("#callback-phone");
      if (await phone.count()) {
        await typeInto(page, phone, "+256765162414", 28);
        await sleep(300);
        await hover(page, page.locator(".callback-form button[type=submit]"), 900);
      }
      await page.mouse.move(960, 620, { steps: 16 });
      await scroll(page, 720, 28, 34);
      await sleep(900);
      await hover(page, page.locator(".step-card").nth(1), 1000);
      await scroll(page, 700, 26, 34);
      await sleep(1100);
      await hover(page, page.locator(".audience-row").nth(0), 900);
      await scroll(page, 860, 28, 34);
      await sleep(1600);
      await hover(page, page.locator(".console-preview"), 900);
      await sleep(500);
    });

    await record(browser, "console", null, async (page) => {
      await page.goto(`${BASE}/console/login/`, { waitUntil: "networkidle" });
      await sleep(700);
      await hover(page, page.locator("button.demo-account").first(), 900);
      await click(page, page.locator("button.demo-account").first());
      await sleep(650);
      await hover(page, page.locator("form.auth-card button[type=submit]"), 700);
      await click(page, page.locator("form.auth-card button[type=submit]"));
      await page.waitForURL("**/console/**", { timeout: 20000 });
      await page.waitForSelector("text=Command centre", { timeout: 20000 });
      await sleep(2600);
      const firstMetric = page.locator(".metric").first();
      if (await firstMetric.count()) await hover(page, firstMetric, 700);
      const canvas = page.locator("canvas").first();
      if (await canvas.count()) {
        const box = await canvas.boundingBox();
        if (box) {
          await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 18 });
          await sleep(400);
          await page.mouse.down();
          await page.mouse.move(box.x + box.width * 0.5 + 190, box.y + box.height * 0.5 - 30, { steps: 28 });
          await sleep(420);
          await page.mouse.up();
          await sleep(900);
        }
      }
      await scroll(page, 560, 24, 34);
      await sleep(900);
      const incidentLink = page.locator('a[href*="/console/incidents/detail/"]').first();
      if (await incidentLink.count()) await hover(page, incidentLink, 1100);
      await sleep(600);
    });

    await record(browser, "calls", session, async (page) => {
      await page.goto(`${BASE}/console/calls/`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".call-item", { timeout: 30000 });
      await sleep(650);
      const liveItem = page.locator('.call-item:has-text("LIVE")').first();
      if (await liveItem.count()) {
        await hover(page, liveItem, 350);
        await click(page, liveItem, 100);
        await sleep(650);
      }
      const transcript = page.locator(".transcript").first();
      if (await transcript.count()) await hover(page, transcript, 650);
      const badge = page.locator(".transcript ~ .row .badge").first();
      if (await badge.count()) await hover(page, badge, 500);
      const textarea = page.locator('textarea[aria-label="Caller utterance"]');
      await typeInto(page, textarea, "There is no water coming from the pump at the North Gate community hall", 6);
      await sleep(180);
      const run = page.locator('button:has-text("Run simulated call")');
      await hover(page, run, 350);
      await click(page, run, 80);
      await page.waitForSelector(".result-box", { timeout: 90000 });
      await sleep(400);
      await hover(page, page.locator(".result-box"), 1600);
    });

    await record(browser, "incident", session, async (page) => {
      await page.goto(`${BASE}/console/incidents/`, { waitUntil: "networkidle" });
      await page.waitForSelector("tbody tr", { timeout: 20000 });
      await sleep(900);
      await hover(page, page.locator('a.ref:has-text("PL-DEMO-2600001")').first(), 900);
      await click(page, page.locator('a.ref:has-text("PL-DEMO-2600001")').first());
      await page.waitForSelector("text=Report evidence", { timeout: 20000 });
      await sleep(1100);
      await hover(page, page.locator(".stepper"), 900);
      await scroll(page, 520, 24, 36);
      await sleep(1000);
      await scroll(page, 520, 24, 36);
      await sleep(1100);
      await scroll(page, 520, 24, 36);
      await sleep(1200);
    });

    await record(browser, "dispatch", session, async (page) => {
      await page.goto(`${BASE}/console/dispatch/`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('button:has-text("Approve assignment")', { timeout: 30000 });
      await sleep(600);
      const approve = page.locator('button:has-text("Approve assignment")').first();
      await hover(page, approve, 450);
      await click(page, approve, 80);
      await sleep(1300);
      await page.goto(detailUrl, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('button:has-text("Mark work started")', { timeout: 30000 });
      await sleep(500);
      let step = page.locator('button:has-text("Mark work started")').first();
      await hover(page, step, 300);
      await click(page, step, 80);
      await page.waitForSelector('button:has-text("Mark work completed")', { timeout: 30000 });
      await sleep(250);
      step = page.locator('button:has-text("Mark work completed")').first();
      await hover(page, step, 300);
      await click(page, step, 80);
      // Verification requires field evidence: submit the crew's completion report first.
      await page.waitForSelector('textarea[aria-label="Verification notes"]', { timeout: 30000 });
      await sleep(350);
      const evidence = page.locator('input[aria-label="Evidence content"]');
      await hover(page, evidence, 300);
      await click(page, evidence, 80);
      await page.keyboard.type("Pump pressure restored; caretaker confirmed water flowing.", { delay: 7 });
      await sleep(180);
      const attach = page.locator('button:has-text("Attach")').first();
      await hover(page, attach, 280);
      await click(page, attach, 80);
      await page.waitForSelector('text=Pump pressure restored', { timeout: 30000 });
      await sleep(600);
      const notes = page.locator('textarea[aria-label="Verification notes"]');
      await hover(page, notes, 250);
      await click(page, notes, 80);
      await page.keyboard.type("Field evidence reviewed; repair confirmed.", { delay: 8 });
      await sleep(280);
      const verify = page.locator('button:has-text("Verify resolved")').first();
      await hover(page, verify, 420);
      await click(page, verify, 90);
      await page.waitForSelector('.badge.ok:has-text("Verified Resolved")', { timeout: 30000 });
      await sleep(800);
      await scroll(page, 560, 16, 30);
      await sleep(700);
    });

    await record(browser, "analytics", session, async (page) => {
      await page.goto(`${BASE}/console/analytics/`, { waitUntil: "networkidle" });
      await page.waitForSelector("text=Incident volume", { timeout: 20000 });
      await sleep(1000);
      const bar = page.locator(".chart-bar").first();
      if (await bar.count()) await hover(page, bar, 900);
      await scroll(page, 420, 22, 36);
      await sleep(1000);
      await hover(page, page.locator("text=Response timing").first(), 900);
      await scroll(page, 420, 22, 36);
      await sleep(900);
      await page.goto(`${BASE}/console/integrations/`, { waitUntil: "networkidle" });
      await page.waitForSelector("text=Twilio Voice", { timeout: 20000 }).catch(async () => {
        await page.waitForSelector("text=Twilio voice", { timeout: 20000 }).catch(() => {});
      });
      await sleep(900);
      await hover(page, page.locator('text=Twilio Voice').first(), 1000);
      const summary = page.locator("summary").first();
      if (await summary.count()) {
        await click(page, summary, 150);
        await sleep(800);
      }
      await scroll(page, 420, 22, 36);
      await sleep(1100);
    });
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
