// Browser proof that SITE FRAME mode is sandboxed (Duet review 2026-12-02).
// npm i playwright && npx playwright install chromium && node tests/frame_sandbox_e2e.mjs .
import { chromium } from "playwright";
import { spawn } from "node:child_process";
const ROOT = process.argv[2], PORT = 8817, BASE = `http://127.0.0.1:${PORT}`;
const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ["--no-sandbox"] });
let fail = 0; const check = (n, ok, d = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " — " + d : ""}`); if (!ok) fail++; };
try {
  const page = await browser.newPage();
  // a same-origin page (like any other lokivelli316.github.io site) that tries to read the vault
  await page.route(`${BASE}/evil.html`, (r) => r.fulfill({ contentType: "text/html", body: `<script>
    let out = {};
    try { out.parentStorage = parent.localStorage.getItem("lokivelli.switchyard.urls.v1") ? "READ" : "empty"; } catch (e) { out.parentStorage = "blocked"; }
    try { out.ownStorage = localStorage.length >= 0 ? "available" : "?"; } catch (e) { out.ownStorage = "blocked"; }
    try { const req = indexedDB.open("lokivelli-switchyard-artifacts"); req.onsuccess = () => { out.vault = "OPENED"; parent.postMessage({probe: out}, "*"); }; req.onerror = () => { out.vault = "blocked"; parent.postMessage({probe: out}, "*"); }; }
    catch (e) { out.vault = "blocked"; parent.postMessage({probe: out}, "*"); }
  </script>` }));
  await page.goto(`${BASE}/index.html`);
  await page.evaluate((u) => { localStorage.setItem("lokivelli.switchyard.urls.v1", JSON.stringify({ custom: u })); }, `${BASE}/evil.html`);
  await page.reload();
  const probe = page.evaluate(() => new Promise((res) => addEventListener("message", (e) => e.data?.probe && res(e.data.probe))));
  await page.selectOption("#leftPlatform", "custom");
  await page.click('[data-side="left"][data-action="embed"]');
  const got = await Promise.race([probe, new Promise((r) => setTimeout(() => r({ timeout: true }), 8000))]);
  const sandbox = await page.$eval("#leftFrame", (f) => f.getAttribute("sandbox"));
  check("site frame is sandboxed", !!sandbox, sandbox || "none");
  check("same-origin page in site frame cannot read the parent's storage", got.parentStorage === "blocked", JSON.stringify(got));
  check("same-origin page in site frame cannot open the vault database", got.vault === "blocked", JSON.stringify(got));
  await page.click('[data-side="left"][data-action="local"]');
  await page.waitForTimeout(500);
  const own = await page.$eval("#leftFrame", (f) => ({ sb: f.getAttribute("sandbox"), src: f.getAttribute("src") }));
  check("own page mode stays unsandboxed (needs the shared vault)", own.sb === null && own.src.includes("/platforms/"), JSON.stringify(own));
} finally { await browser.close(); srv.kill(); }
process.exit(fail ? 1 : 0);
