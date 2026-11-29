// (0.35.0) The exported animated SVG in Chrome (src/iso-objects/motion.ts animatedSvg): set to a moment, every moving thing's
// transform and opacity as Chrome computes them are svgAt's at that moment; alone in an <img> it plays by itself, and with
// reduced motion it stands (it is first on the page: Chrome doesn't play an image that is out of view). In the serial part of the suite. Skipped without Chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile } from '../src/iso-systems/compile.ts';
import { bindMotion } from '../src/iso-objects/timeline.ts';
import { animatedSvg, svgAt } from '../src/iso-objects/motion.ts';
import type { MotionDoc } from '../src/iso-objects/motion-doc.ts';
import { drivePage } from './adapters/page-driver.ts';
// @ts-ignore plain JS helper
import { chromePath } from '../scripts/chrome.mjs';

let chrome: string | undefined;
try { chrome = chromePath(); } catch { chrome = undefined; }
const THEME = readFileSync(new URL('../themes/default.yaml', import.meta.url), 'utf8');
const TEXT = `isodiag: 1
title: moves
scenes:
  - id: m
    title: moves
    regions:
      - id: floor
        kind: slab
        nodes:
          - { id: a, asset: block, label: a, nodes: [ { id: a2, asset: file } ] }
          - { id: b, asset: block, right-of: a, gap: 4, label: b }
    routes:
      - { id: r, from: a, to: b, kind: send }
`;
const DOC = { isomotion: 1, layers: [
  { lift: ['floor'], by: 30, duration: 1200 },
  { move: 'b', x: { times: [0, 1500], values: [0, 40] }, y: { times: [0, 1500], values: [0, -20] }, scale: { times: [0, 1500], values: [1, 1.4] }, opacity: { times: [1500, 2500], values: [1, 0.3] } },
] } as MotionDoc;

test('the export in Chrome: at a moment, what Chrome computes is svgAt\'s; in an <img> it plays, and with reduced motion it stands', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const c = compile(TEXT, THEME), s = c.scenes[0], tl = bindMotion(s, DOC, { kinds: c.theme!.kinds }), a = animatedSvg(s, tl, { step: 100 });
  const TIMES = [300, 800, 1400, 2000, 2400];
  const refs = TIMES.map(t => `<div id="ref${t}">${svgAt(s, tl.at(t, { ambient: 'off' })).replace(/ id="(m-mc\d+)"/g, ` id="$1-${t}"`).replace(/url\(#(m-mc\d+)\)/g, `url(#$1-${t})`)}</div>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#fff} svg,img{width:500px;display:block}</style></head><body><img id="alone" src="data:image/svg+xml;base64,${Buffer.from(a.svg).toString('base64')}"><div id="anim">${a.svg}</div>${refs}</body></html>`;
  for (const motion of ['no-preference', 'reduce']) await drivePage(chrome!, new Uint8Array(), '__n', async ({ ev, until, cdp }) => {
    // Chrome started with reduced motion (the gate's second pass) holds an image's own document to it; the protocol's
    // emulation reaches the page only, so the image is judged by how Chrome was started
    const forced = await ev<boolean>(`return matchMedia('(prefers-reduced-motion: reduce)').matches;`);
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
    await until(`document.getElementById('alone')?.complete && document.querySelector('#anim svg')`, 'the page');
    if (motion === 'reduce') assert.equal(await ev<number>(`return document.getElementById('anim').getAnimations({ subtree: true }).length;`), 0, 'reduced motion: the export runs no animation');
    if (motion === 'no-preference') {
      for (const t of TIMES) {
        // every thing in the export that moves, at t, against the same thing drawn by svgAt at t
        const bad = await ev<string[]>(`
          for (const an of document.getElementById('anim').getAnimations({ subtree: true })) { an.pause(); an.currentTime = ${t}; }
          await tick(30);
          const ref = document.getElementById('ref${t}'), out = [];
          const m = el => { const s = getComputedStyle(el).transform; return s === 'none' ? new DOMMatrix() : new DOMMatrix(s); };
          const r = el => { const l = el.transform.baseVal.consolidate(); return l ? DOMMatrix.fromMatrix(l.matrix) : new DOMMatrix(); };
          for (const el of document.querySelectorAll('#anim [class^="ma"]')) {
            const key = el.getAttribute('data-item') ?? el.getAttribute('data-route'), part = el.getAttribute('data-part');
            const twin = ref.querySelector('[data-' + (el.hasAttribute('data-route') ? 'route' : 'item') + '="' + key + '"][data-part="' + part + '"]');
            const A = m(el), B = r(twin), far = ['a','b','c','d','e','f'].some(k => Math.abs(A[k] - B[k]) > 0.02 * (k === 'e' || k === 'f' ? 25 : 1));
            const oa = Number(getComputedStyle(el).opacity), ob = Number(twin.getAttribute('opacity') ?? 1);
            if (far || Math.abs(oa - ob) > 0.02) out.push(key + '/' + part + ': ' + A.toString() + ' ' + oa + ' vs ' + B.toString() + ' ' + ob);
          }
          return out;`);
        assert.deepEqual(bad, [], `at ${t} ms`);
      }
    }
    // alone in an <img>: it plays (the picture changes), unless reduced motion asks it not to
    const box = await ev<{ x: number; y: number; width: number; height: number }>(`const r = document.getElementById('alone').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height };`);
    const seen = new Set<string>();
    for (let i = 0; i < 8; i++) { seen.add(((await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...box, scale: 1 } })) as { data: string }).data); await ev(`await tick(150);`); }
    if (motion === 'no-preference' || forced) assert.equal(seen.size > 1, !forced, forced ? 'Chrome started with reduced motion: the image stands' : 'the image plays');
  }, '600,900', { html, csp: null });
});
