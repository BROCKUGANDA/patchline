// Renders scripts/demo-video/thumbnail.html to a 1280x720 PNG + JPG.
// Usage: node scripts/demo-video/make_thumbnail.mjs [outDir]
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const outDir = path.resolve(process.argv[2] ?? path.join(ROOT, "docs", "demo"));
const tmp = path.join(ROOT, ".tmp", "video", "thumbnail@2x.png");

await mkdir(outDir, { recursive: true });
await mkdir(path.dirname(tmp), { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(__dirname, "thumbnail.html")).href, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: tmp, fullPage: false });
} finally {
  await browser.close();
}

// Downsample the 2x capture for crisp edges at YouTube's native 1280x720.
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-vf", "scale=1280:720:flags=lanczos", path.join(outDir, "patchline-thumbnail.png")]);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-vf", "scale=1280:720:flags=lanczos", "-q:v", "2", path.join(outDir, "patchline-thumbnail.jpg")]);
await rm(tmp, { force: true });
console.log(`thumbnail -> ${path.relative(ROOT, path.join(outDir, "patchline-thumbnail.png"))} + .jpg (1280x720)`);
