// (0.50.0) The holder's grip in Chrome: the page's step player (its player with the holder's poser, runtimeFor) turns the jaws as a
// step plays, on a clock moved by hand, each frame the parts the compiler draws for that grip; for a reader who asked for less
// motion, Motion off shows each step as it ends. And <isometric-diagram> loads its holder part (isometric-holder.js) only for a
// drawing with a holder in it, under a CSP of 'self', and plays the grip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/iso-systems/holder-register.ts';
import { compile } from '../src/iso-systems/compile.ts';
import { bindMotion, motionOfSteps } from '../src/iso-objects/timeline.ts';
import { svgAt } from '../src/iso-objects/motion.ts';
import { renderPage } from '../src/iso-viewer/page.ts';
import { runtimeFor } from '../src/cli/isodiag.ts';
import { drivePage, type Driver } from './adapters/page-driver.ts';
// @ts-ignore plain JS helper
import { chromePath } from '../scripts/chrome.mjs';

const THEME = readFileSync(new URL('../themes/default.yaml', import.meta.url), 'utf8');
let chrome: string | undefined;
try { chrome = chromePath(); } catch { chrome = undefined; }
const opts = { skip: chrome ? false : 'no Chrome', timeout: 180000 } as const;
const SRC = `isodiag: 1
title: t
scenes:
  - id: s
    title: A holder
    loop: false
    regions:
      - { id: vice, kind: holder, holder: { grip: 0 }, nodes: [{ id: box, asset: block, size: [2.6, 2.6, 1.8] }] }
    steps:
      - { heading: Arrives, duration: 2000 }
      - { heading: Clamp, grip: { vice: { to: 1, duration: 1400 } }, duration: 3000 }
      - { heading: Held, duration: 2000 }
      - { heading: Release, grip: { vice: 0 }, duration: 3000 }
`;
const C = compile(SRC, THEME), S = C.scenes[0], TL = bindMotion(S, motionOfSteps(S));
/** a part's polygons, as the compiler draws them at a grip: what the page should show */
const polys = (svg: string, part: string) => { const a = svg.indexOf(`data-part="${part}"`), z = svg.indexOf('data-part=', a + 10); return [...svg.slice(a, z < 0 ? undefined : z).matchAll(/<polygon points="([^"]*)"/g)].map(m => m[1]); };
const go = `
  const st = window.__clk = { now: 0, q: new Map(), id: 0 };
  performance.now = () => st.now;
  window.requestAnimationFrame = f => { st.q.set(++st.id, f); return st.id; };
  window.cancelAnimationFrame = id => st.q.delete(id);
  const set0 = window.setTimeout; window.setTimeout = (f, ms, ...a) => (ms === 100 ? (st.id++, -st.id) : set0(f, ms, ...a));
  window.__go = (ms, n = 1) => { for (let i = 0; i < n; i++) { st.now += ms; const fs = [...st.q.values()]; st.q.clear(); for (const f of fs) f(st.now); } };`;
const shown = (d: Driver, part: string) => d.ev<string[]>(`return [...document.querySelector('svg [data-item="vice"][data-part="${part}"]').querySelectorAll('polygon')].map(p => p.getAttribute('points'));`);
const page = (run: (d: Driver) => Promise<void>, motion: 'no-preference' | 'reduce') => async () => {
  const html = renderPage(C, { runtime: runtimeFor(C), extraHead: `<script>window.__t={errors:[]};addEventListener('error',e=>__t.errors.push(e.message));${go}</script>` });
  await drivePage(chrome!, new Uint8Array(), '__t', async d => {
    await d.cdp('Page.bringToFront');
    await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
    await d.until('document.readyState === "complete"', 'the page');
    await d.ev('window.__before = true; location.reload();').catch(() => undefined);
    await d.until('!window.__before && document.readyState === "complete" && window.__go && document.querySelector(".dots")', 'the page, again');
    await run(d);
    assert.deepEqual(await d.ev('return B.errors;'), []);
  }, '1100,900', { html, csp: null });
};

test('the page turns the jaws as the step plays: each frame the compiler\'s parts for that grip', opts, page(async d => {
  await d.until('document.querySelector("[data-a=play]").textContent.includes("Pause")', 'it plays when in view');
  assert.deepEqual(await shown(d, 'jaw-2'), polys(S.rendered.svg, 'jaw-2'), 'released at first');
  await d.ev('__go(2000); __go(700);');   // 700 ms into the clamp
  const g = TL.at(2700).poses!.vice;
  assert.ok(g > 0.2 && g < 0.8, `half way: ${g}`);
  assert.deepEqual(await shown(d, 'jaw-2'), polys(svgAt(S, { poses: { vice: g } }), 'jaw-2'), 'turning');
  await d.ev('__go(2000);');
  assert.deepEqual(await shown(d, 'jaw-2'), polys(svgAt(S, { poses: { vice: 1 } }), 'jaw-2'), 'clamped');
  assert.deepEqual(await shown(d, 'block'), polys(svgAt(S, { poses: { vice: 1 } }), 'block'), 'what shows through the slot');
}, 'no-preference'));

test('with less motion asked for, Motion off shows a step as it ends: held is clamped, nothing turns', opts, page(async d => {
  await d.ev('document.querySelector("[data-a=motion]").click();');
  await d.ev('document.querySelectorAll(".dot")[2].click(); __go(16);');
  const held = await shown(d, 'jaw-2');
  assert.deepEqual(held, polys(svgAt(S, { poses: { vice: 1 } }), 'jaw-2'));
  await d.ev('__go(500, 4);');
  assert.deepEqual(await shown(d, 'jaw-2'), held, 'it stays');
}, 'reduce'));

test('<isometric-diagram> loads isometric-holder.js only for a drawing with a holder, once, and plays its grip: under a strict CSP', opts, async () => {
  const { playerIso } = await import('../scripts/build-iso.ts');
  const dir = mkdtempSync(join(tmpdir(), 'iso-holder-')), b = await playerIso(dir);
  assert.deepEqual(Object.keys(b.holder.metafile.inputs).filter(i => /^src\/(iso-objects|iso-viewer|iso-systems\/(compile|catalog|validate))/.test(i)), [], 'no engine in the holder part: it registers with the element\'s');
  const html = '<!doctype html><html><head><meta charset="utf-8"><title>holder</title></head><body><isometric-diagram id="a" mode="light"></isometric-diagram><script type="module" src="t.js"></script><script type="module" src="page.js"></script></body></html>';
  const t = "window.__t = { errors: [] }; addEventListener('error', e => __t.errors.push(e.message)); addEventListener('unhandledrejection', e => __t.errors.push(String(e.reason))); addEventListener('securitypolicyviolation', e => __t.errors.push('CSP ' + e.violatedDirective));";
  await drivePage(chrome!, readFileSync(join(dir, 'isometric-diagram.js')), '__t', async ({ ev, until, cdp }) => {
    await cdp('Page.bringToFront');
    const fetched = () => ev<string[]>('return performance.getEntriesByType("resource").map(e => new URL(e.name).pathname)');
    await until('!!customElements.get("isometric-diagram") && !!document.getElementById("a").shadowRoot', 'the element defined');
    await ev(`document.getElementById('a').source = ${JSON.stringify('isodiag: 1\nscenes:\n  - id: s\n    title: T\n    nodes: [{ id: a }]\n')}; return 0`);
    await until('document.getElementById("a").shadowRoot?.querySelector("svg [data-item=a]")', 'a drawing with no holder');
    assert.ok(!(await fetched()).includes('/isometric-holder.js'), 'no holder: no holder part fetched');
    await ev(`document.getElementById('a').source = ${JSON.stringify(SRC)}; return 0`);
    await until('document.getElementById("a").shadowRoot?.querySelector("svg [data-item=vice][data-part=jaw-2] .blk")', 'the holder drawn in parts');
    assert.equal((await fetched()).filter(f => f === '/isometric-holder.js').length, 1, 'fetched once');
    const at = () => ev<string>('return document.getElementById("a").shadowRoot.querySelector("svg [data-item=vice][data-part=jaw-2]").innerHTML');
    await ev('document.getElementById("a").transport.play(); return 0');   // (a source set again keeps the player, and its place)
    const seen = new Set<string>();
    for (let i = 0; i < 40 && seen.size < 3; i++) { seen.add(await at()); await new Promise(r => setTimeout(r, 200)); }
    assert.ok(seen.size >= 3, `the jaws turn as it plays (${seen.size} poses seen)`);
    assert.deepEqual(await ev('return __t.errors'), []);
  }, '1100,900', { html, csp: "default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'", files: { 'isometric-holder.js': readFileSync(join(dir, 'isometric-holder.js')), 't.js': t } });
});
