/**
 * UI layout check: the desktop window with premium ON and OFF at several window sizes.
 *
 *   npm run dev            (in another terminal; the premium override only exists in dev builds)
 *   node scripts/uicheck/run.mjs [--origin http://localhost:5173] [--out <dir>]
 *        [--sizes 1680x920,1366x768,1280x800,1080x720] [--views matches,statistics,rp-20,rp-50,rp-all]
 *        [--states free,premium] [--channel msedge|chrome]
 *        [--views all] [--snapshot <file.json>] [--compare <file.json>] [--theme light|dark] [--eval <fn.js>]
 *
 * --snapshot / --compare: computed-style snapshot of every element per run (state × view × size),
 * compared element by element (font, spacing, radius, colors, shadow, box size; not text).
 * Used to prove a token conversion changed nothing: exit code 2 when anything differs.
 * --views all = every view (match detail tabs, statistics sub-tabs, favorites, tier table, settings).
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
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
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
/** --theme light|dark: color theme to load (ThemeProvider reads localStorage 'apex-trace-theme'). Default: app default. */
const THEME = opt('theme', null);
/** --lang <code>: UI language (i18n reads localStorage 'app_language'), e.g. es-ES for long labels. Views that open by English button text (match / statistics sub-tabs) only work in en. */
const LANG = opt('lang', null);
/**
 * Clicks (in order) that open each view. rp-*: sidebar RP chart range toggle on the Matches tab.
 * 'expand-first' opens the first match row unless a match is already open.
 */
const RP_TOGGLE = '[role="group"][aria-label="RP"] button';
const MATCH_TAB = (label) => `[data-match-id] button:has-text("${label}")`;
const STATS_TAB = (label) => `button:has-text("${label}") >> nth=0`;
const VIEW_BUTTON = {
    matches: ['#nav-dashboard', '#records-matches'],
    'match-overview': ['#nav-dashboard', '#records-matches', 'expand-first', MATCH_TAB('Overview')],
    'match-details': ['#nav-dashboard', '#records-matches', 'expand-first', MATCH_TAB('Details')],
    'match-combat': ['#nav-dashboard', '#records-matches', 'expand-first', MATCH_TAB('Combat')],
    'match-loadout': ['#nav-dashboard', '#records-matches', 'expand-first', MATCH_TAB('Loadout')],
    statistics: ['#nav-dashboard', '#nav-statistics'],
    'stats-maps': ['#nav-dashboard', '#nav-statistics', STATS_TAB('Maps')],
    'stats-legends': ['#nav-dashboard', '#nav-statistics', STATS_TAB('Legends')],
    'stats-weapons': ['#nav-dashboard', '#nav-statistics', STATS_TAB('Weapons')],
    'stats-teammates': ['#nav-dashboard', '#nav-statistics', STATS_TAB('Teammates')],
    favorites: ['#nav-favorites'],
    'tier-table': ['#nav-tier-table'],
    settings: ['#nav-settings'],
    'rp-20': ['#nav-dashboard', '#records-matches', `${RP_TOGGLE}:nth-child(1)`],
    'rp-50': ['#nav-dashboard', '#records-matches', `${RP_TOGGLE}:nth-child(2)`],
    'rp-all': ['#nav-dashboard', '#records-matches', `${RP_TOGGLE}:nth-child(3)`],
};
/** Every view, for --views all (style snapshots before/after a token conversion). */
const ALL_VIEWS = Object.keys(VIEW_BUTTON).filter((v) => v !== 'rp-20' && v !== 'rp-all');
if (VIEWS.length === 1 && VIEWS[0] === 'all') VIEWS.splice(0, 1, ...ALL_VIEWS);

const SNAPSHOT_OUT = opt('snapshot', null);
/**
 * --eval <file.js>: the file holds one function expression `() => value`, run in the desktop frame
 * right after each view opens (before scrolling). Its result goes into report.json as measure,
 * e.g. element boxes to check that controls line up.
 */
const EVAL_FILE = opt('eval', null);
const EVAL_SRC = EVAL_FILE ? readFileSync(EVAL_FILE, 'utf8') : null;
const COMPARE_WITH = opt('compare', null);

/**
 * Runs inside the desktop frame: computed style of every element (scrolled out of view or not),
 * keyed by DOM path. Text content is left out on purpose (demo times like "40m ago" move).
 */
const SNAPSHOT = () => {
    const PROPS = [
        'font-size', 'font-weight', 'line-height', 'letter-spacing',
        'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'row-gap', 'column-gap',
        'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
        'border-top-width', 'border-top-color', 'border-left-color',
        'color', 'background-color', 'background-image', 'box-shadow', 'opacity', 'outline-color',
        'fill', 'stroke',
    ];
    const out = {};
    const pathOf = (el) => {
        const parts = [];
        for (let e = el; e && e !== document.body; e = e.parentElement) {
            let i = 1;
            for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === e.tagName) i++;
            parts.push(`${e.tagName.toLowerCase()}:${i}`);
        }
        return parts.reverse().join('>');
    };
    for (const el of document.body.querySelectorAll('*')) {
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none') continue;
        const row = PROPS.map((p) => cs.getPropertyValue(p)).join('|');
        const r = el.getBoundingClientRect();
        out[pathOf(el)] = `${row}|${Math.round(r.width)}x${Math.round(r.height)}`;
    }
    return out;
};
const SNAPSHOT_PROPS = [
    'font-size', 'font-weight', 'line-height', 'letter-spacing',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'row-gap', 'column-gap',
    'radius-tl', 'radius-tr', 'radius-br', 'radius-bl',
    'border-top-width', 'border-top-color', 'border-left-color',
    'color', 'background-color', 'background-image', 'box-shadow', 'opacity', 'outline-color',
    'fill', 'stroke', 'size',
];
const snapshots = {};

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
            await ctx.addInitScript(([premium, theme, lang]) => {
                try {
                    localStorage.setItem('dev_premium', premium ? '1' : '0');
                    if (theme) localStorage.setItem('apex-trace-theme', theme);
                    if (lang) localStorage.setItem('app_language', lang);
                } catch { /* opaque origin */ }
            }, [state === 'premium', THEME, LANG]);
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
                    if (sel === 'expand-first') {
                        const open = await frame.$('[data-match-id] [aria-expanded="true"]');
                        if (open) continue;
                    }
                    const target = sel === 'expand-first' ? '[data-match-id] [aria-expanded="false"] >> nth=0' : sel;
                    const ok = await frame.click(target, { timeout: 5000 }).then(() => true, () => false);
                    if (!ok) errors.push(`uicheck: could not click ${sel} (${view})`);
                    await page.waitForTimeout(sel === 'expand-first' ? 2500 : 1500);
                }
                if (SNAPSHOT_OUT || COMPARE_WITH) snapshots[`${state}|${view}|${w}x${h}`] = await frame.evaluate(SNAPSHOT);
                const measure = EVAL_SRC ? await frame.evaluate(`(${EVAL_SRC.trim()})()`) : undefined;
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
                report.push({ state, view, size: `${w}x${h}`, shot, issues, errors: [...errors], ...(measure !== undefined ? { measure } : {}) });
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

// ---------- style snapshots ----------
if (SNAPSHOT_OUT) {
    writeFileSync(SNAPSHOT_OUT, JSON.stringify(snapshots));
    console.log(`snapshot: ${SNAPSHOT_OUT} (${Object.keys(snapshots).length} runs)`);
}
if (COMPARE_WITH) {
    const base = JSON.parse(readFileSync(COMPARE_WITH, 'utf8'));
    let total = 0;
    const lines = [];
    for (const [run, now] of Object.entries(snapshots)) {
        const before = base[run];
        if (!before) { lines.push(`[${run}] not in base snapshot`); continue; }
        const keys = new Set([...Object.keys(before), ...Object.keys(now)]);
        let diffs = 0;
        // Object URLs (blob:…/<uuid>) are new on every load: compare them as equal.
        const norm = (v) => v?.replace(/blob:[^")\s]+/g, 'blob:*');
        for (const k of keys) {
            const a = norm(before[k]);
            const b = norm(now[k]);
            if (a === b) continue;
            diffs++;
            if (diffs > 15) continue;
            if (!a || !b) { lines.push(`[${run}] ${a ? 'removed' : 'added'}: ${k}`); continue; }
            const av = a.split('|');
            const bv = b.split('|');
            const changed = SNAPSHOT_PROPS.map((p, i) => (av[i] !== bv[i] ? `${p}: ${av[i]} → ${bv[i]}` : null)).filter(Boolean);
            lines.push(`[${run}] ${k.split('>').slice(-4).join('>')}\n      ${changed.join('; ')}`);
        }
        if (diffs > 15) lines.push(`[${run}] … ${diffs - 15} more`);
        total += diffs;
    }
    console.log(`\nstyle diff vs ${COMPARE_WITH}: ${total} element(s)`);
    for (const l of lines) console.log(`  ${l}`);
    if (total > 0) process.exitCode = 2;
}
