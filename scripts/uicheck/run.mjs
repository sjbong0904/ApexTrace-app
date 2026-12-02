/**
 * UI layout check: the desktop window with premium ON and OFF at several window sizes.
 *
 *   npm run dev            (in another terminal; the premium override only exists in dev builds)
 *   node scripts/uicheck/run.mjs [--origin http://localhost:5173] [--out <dir>]
 *        [--sizes 1680x920,1366x768,1280x800,1080x720] [--views matches,statistics,rp-20,rp-50,rp-all]
 *        [--states free,premium] [--channel msedge|chrome]
 *
 * Same harness as scripts/loadbench: Overwolf APIs are stubbed, background.html loads first in a
 * hidden iframe, then index.html (desktop) in an iframe of the requested size. First-run demo data
 * is shown; localStorage `dev_premium` = '0' | '1' forces the free view (ads rail + locks) or the
 * premium view even over the demo unlock.
 *
 * Reported per run (only elements with their own visible text):
 *   page-hscroll  the window itself scrolls sideways
 *   clipped       text cut off by overflow hidden/clip (ellipsis is reported separately as `ellipsis`)
 *   spill         text wider than its box with overflow visible (runs into neighbours)
 *   offscreen     text box crosses the window's left/right edge
 *   overlap       two text boxes cover each other
 * Output: <out>/<state>-<view>-<WxH>.png and <out>/report.json. Exit code 1 when an issue appears
 * only in the free view (ads rail narrows the content), so regressions there stand out.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const ORIGIN = opt('origin', 'http://localhost:5173').replace(/\/$/, '');
const OUT = opt('out', join(tmpdir(), 'apextrace-uicheck'));
const SIZES = opt('sizes', '1680x920,1366x768,1280x800,1080x720').split(',').map((s) => s.split('x').map(Number));
const VIEWS = opt('views', 'matches,statistics').split(',');
const STATES = opt('states', 'free,premium').split(',');
/** Clicks (in order) that open each view. rp-*: sidebar RP chart range toggle on the Matches tab. */
const RP_TOGGLE = '[role="group"][aria-label="RP"] button';
const VIEW_BUTTON = {
    matches: ['#records-matches'],
    statistics: ['#nav-statistics'],
    'rp-20': ['#records-matches', `${RP_TOGGLE}:nth-child(1)`],
    'rp-50': ['#records-matches', `${RP_TOGGLE}:nth-child(2)`],
    'rp-all': ['#records-matches', `${RP_TOGGLE}:nth-child(3)`],
};

mkdirSync(OUT, { recursive: true });

const harness = (w, h) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000}iframe{border:0;display:block}</style></head><body>
<iframe id="bg" src="/background.html" style="display:none"></iframe>
<script>
  document.getElementById('bg').addEventListener('load', () => {
    const d = document.createElement('iframe');
    d.id = 'desktop'; d.src = '/index.html'; d.style.cssText = 'width:${w}px;height:${h}px';
    document.body.appendChild(d);
  });
</script></body></html>`;

/** Runs inside the desktop frame. */
const SCAN = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const issues = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) {
        issues.push({ type: 'page-hscroll', what: `scrollWidth ${doc.scrollWidth} > ${doc.clientWidth}` });
    }
    const ownText = (el) => {
        for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return n.textContent.trim();
        return null;
    };
    const describe = (el, text) => {
        const id = el.id ? `#${el.id}` : '';
        const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : '';
        return `${el.tagName.toLowerCase()}${id}${cls} "${text.slice(0, 40)}"`;
    };
    const visible = (el, cs, r) => {
        if (r.width < 1 || r.height < 1) return false;
        if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
        if (r.bottom <= 0 || r.top >= H) return false;
        // Hidden behind a scrolled/clipped ancestor?
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const pcs = getComputedStyle(p);
            if (pcs.overflowX === 'visible' && pcs.overflowY === 'visible') continue;
            const pr = p.getBoundingClientRect();
            if (r.bottom <= pr.top || r.top >= pr.bottom || r.right <= pr.left || r.left >= pr.right) return false;
        }
        return true;
    };
    const texts = [];
    for (const el of document.body.querySelectorAll('*')) {
        if (el.closest('svg, script, style, noscript, [aria-hidden="true"]')) continue;
        const text = ownText(el);
        if (!text) continue;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (!visible(el, cs, r)) continue;
        const what = describe(el, text);
        const clipsX = cs.overflowX !== 'visible';
        const clipsY = cs.overflowY !== 'visible';
        if (clipsX && el.scrollWidth > el.clientWidth + 1) {
            issues.push({ type: cs.textOverflow === 'ellipsis' ? 'ellipsis' : 'clipped', what, by: `${el.scrollWidth - el.clientWidth}px wide` });
        } else if (clipsY && el.scrollHeight > el.clientHeight + 1 && cs.overflowY !== 'auto' && cs.overflowY !== 'scroll') {
            issues.push({ type: 'clipped', what, by: `${el.scrollHeight - el.clientHeight}px tall` });
        } else if (!clipsX) {
            const range = document.createRange();
            range.selectNodeContents(el);
            const tr = range.getBoundingClientRect();
            if (tr.width > r.width + 1.5 && cs.display !== 'inline') {
                issues.push({ type: 'spill', what, by: `${Math.round(tr.width - r.width)}px` });
            }
        }
        if (r.right > W + 1 || r.left < -1) issues.push({ type: 'offscreen', what, by: `x ${Math.round(r.left)}..${Math.round(r.right)} of ${W}` });
        const range = document.createRange();
        range.selectNodeContents(el);
        const tr = range.getBoundingClientRect();
        if (tr.width >= 1 && tr.height >= 1) texts.push({ el, what, r: tr, pos: cs.position });
    }
    for (let i = 0; i < texts.length; i++) {
        for (let j = i + 1; j < texts.length; j++) {
            const a = texts[i];
            const b = texts[j];
            if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
            const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
            const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if (ix > 2 && iy > 2) issues.push({ type: 'overlap', what: `${a.what} × ${b.what}`, by: `${Math.round(ix)}×${Math.round(iy)}px` });
        }
    }
    return issues;
};

const browser = await chromium.launch({ channel: opt('channel', 'msedge'), headless: true });

// --selftest: run SCAN on a fixture with one known case per issue type (proves the checks still fire).
if (args.includes('--selftest')) {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.setContent(`<body style="margin:0;font:14px sans-serif">
      <div style="width:60px;overflow:hidden;white-space:nowrap">clipped text that is long</div>
      <div style="width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">ellipsis text that is long</div>
      <div style="width:60px;white-space:nowrap">spill text that is long</div>
      <div style="position:absolute;left:350px;top:120px;white-space:nowrap">offscreen text here</div>
      <div style="position:absolute;left:10px;top:200px">overlap A</div>
      <div style="position:absolute;left:14px;top:204px">overlap B</div>
      <div style="width:900px;height:4px"></div>
    </body>`);
    const found = new Set((await page.evaluate(SCAN)).map((i) => i.type));
    const want = ['page-hscroll', 'clipped', 'ellipsis', 'spill', 'offscreen', 'overlap'];
    const missing = want.filter((t) => !found.has(t));
    console.log(missing.length ? `selftest FAILED, missing: ${missing.join(', ')}` : `selftest ok: ${want.join(', ')}`);
    await browser.close();
    process.exit(missing.length ? 1 : 0);
}

const report = [];
try {
    for (const state of STATES) {
        for (const [w, h] of SIZES) {
            const ctx = await browser.newContext({ viewport: { width: w + 20, height: h + 20 }, serviceWorkers: 'block' });
            await ctx.addInitScript({ path: join(ROOT, 'scripts', 'loadbench', 'overwolf-stub.js') });
            await ctx.addInitScript((premium) => {
                try { localStorage.setItem('dev_premium', premium ? '1' : '0'); } catch { /* opaque origin */ }
            }, state === 'premium');
            await ctx.route(`${ORIGIN}/__uicheck`, (route) => route.fulfill({ contentType: 'text/html', body: harness(w, h) }));
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
            await page.goto(`${ORIGIN}/__uicheck`);
            const frameEl = await page.waitForSelector('#desktop', { timeout: 30000 });
            const frame = await frameEl.contentFrame();
            await frame.waitForSelector('#records-matches', { timeout: 60000 });
            await page.waitForTimeout(2500);
            for (const view of VIEWS) {
                for (const sel of VIEW_BUTTON[view] ?? []) {
                    const ok = await frame.click(sel, { timeout: 5000 }).then(() => true, () => false);
                    if (!ok) errors.push(`uicheck: could not click ${sel}`);
                    await page.waitForTimeout(1500);
                }
                const shot = `${state}-${view}-${w}x${h}.png`;
                await frameEl.screenshot({ path: join(OUT, shot) });
                // Scan every screenful of the main scroll area (the largest vertical scroller).
                const steps = await frame.evaluate(() => {
                    let best = null;
                    for (const el of document.querySelectorAll('*')) {
                        const oy = getComputedStyle(el).overflowY;
                        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 4
                            && (!best || el.clientWidth * el.clientHeight > best.clientWidth * best.clientHeight)) best = el;
                    }
                    if (!best) return 1;
                    best.setAttribute('data-uicheck-scroller', '');
                    return Math.min(20, Math.ceil(best.scrollHeight / best.clientHeight));
                });
                const seen = new Set();
                const issues = [];
                for (let s = 0; s < steps; s++) {
                    if (s > 0) {
                        await frame.evaluate((k) => {
                            const el = document.querySelector('[data-uicheck-scroller]');
                            if (el) el.scrollTop = k * el.clientHeight;
                        }, s);
                        await page.waitForTimeout(400);
                    }
                    for (const i of await frame.evaluate(SCAN)) {
                        const k = `${i.type}|${i.what}`;
                        if (!seen.has(k)) { seen.add(k); issues.push(i); }
                    }
                }
                await frame.evaluate(() => {
                    const el = document.querySelector('[data-uicheck-scroller]');
                    if (el) { el.scrollTop = 0; el.removeAttribute('data-uicheck-scroller'); }
                });
                report.push({ state, view, size: `${w}x${h}`, shot, issues, errors: [...errors] });
                const counts = issues.reduce((m, x) => ((m[x.type] = (m[x.type] ?? 0) + 1), m), {});
                console.log(`${state.padEnd(7)} ${view.padEnd(10)} ${`${w}x${h}`.padEnd(9)} ${JSON.stringify(counts)}${errors.length ? ` errors:${errors.length}` : ''}`);
            }
            await ctx.close();
        }
    }
} finally {
    await browser.close();
}

// Issues that show up only in the free view (same view + size, not present with premium).
const key = (x) => `${x.type}|${x.what}`;
const freeOnly = [];
for (const r of report.filter((x) => x.state === 'free')) {
    const p = report.find((x) => x.state === 'premium' && x.view === r.view && x.size === r.size);
    if (!p) continue;
    const seen = new Set(p.issues.map(key));
    for (const i of r.issues) if (i.type !== 'ellipsis' && !seen.has(key(i))) freeOnly.push({ view: r.view, size: r.size, ...i });
}
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ origin: ORIGIN, runs: report, freeOnly }, null, 2));
console.log(`\nfree-only issues: ${freeOnly.length}`);
for (const i of freeOnly) console.log(`  [${i.view} ${i.size}] ${i.type}: ${i.what} (${i.by ?? ''})`);
console.log(`report: ${join(OUT, 'report.json')}`);
process.exitCode = freeOnly.length ? 1 : 0;
