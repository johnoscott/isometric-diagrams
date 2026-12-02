// <isometric-diagram> (src/player/isometric-diagram.ts) in Chrome, its own bundle alone, under a CSP of one script: text in, a player out;
// its attributes, its faults in words, the links, and what a page without its script shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compile } from '../src/iso-systems/compile.ts';
import { stillsIn } from '../src/cli/stills.ts';
import { drivePage, bundlePage, type Driver } from './adapters/page-driver.ts';
// @ts-ignore plain JS helper
import { chromePath } from '../scripts/chrome.mjs';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
let chrome: string | undefined;
try { chrome = chromePath(); } catch { chrome = undefined; }
const opts = { skip: chrome ? false : 'no Chrome', timeout: 180000 } as const;
const STRICT = "default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'";
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const BUILD = read('test/fixtures/motion/stepped-build.yaml'), DEMO = read('examples/demo.yaml');
const MOVING = `${BUILD}    motion:\n${read('test/fixtures/motion/stepped-build.motion.yaml').split('\n').map(l => (l ? '      ' + l : l)).join('\n')}`;
const bundle = async () => (await bundlePage(fileURLToPath(new URL('../src/player/isometric-diagram.ts', import.meta.url)), ['../src/iso-systems/schema.json']));
/** a page of it: its errors gathered before anything else runs */
const page = (body: string, run: (d: Driver) => Promise<void>, o: { errors?: RegExp; bars?: boolean } = {}) => async () => {
  // (bars: scrollbars that take room, as on GitHub's Macs, on Windows, and where a mouse is plugged in: here they lie over the page)
  const pre = `${o.bars || process.env.BARS ? "{ const s = new CSSStyleSheet(); s.replaceSync('html::-webkit-scrollbar{width:15px}'); document.adoptedStyleSheets = [s]; } " : ''}window.__t = { errors: [] }; addEventListener('error', e => __t.errors.push(e.message)); addEventListener('unhandledrejection', e => __t.errors.push(String(e.reason))); addEventListener('securitypolicyviolation', e => __t.errors.push('CSP ' + e.violatedDirective + ' ' + e.blockedURI)); __t.events = []; for (const k of ['beat', 'play', 'pause', 'end', 'loop', 'isometric-ready', 'isometric-error']) addEventListener(k, e => __t.events.push(k + (k === 'beat' ? ':' + e.detail.beat.name : '')), true);\n`;
  const js = Buffer.concat([Buffer.from(pre), (await bundle()).outputFiles[0].contents]);
  await drivePage(chrome!, js, '__t', async d => {
    await d.until('document.querySelector("isometric-diagram")?.shadowRoot?.childElementCount', 'drawn');
    await d.cdp('Page.bringToFront');
    await run(d);
    assert.deepEqual((await d.ev<string[]>('return B.errors;')).filter(e => !o.errors?.test(e)), []);
    assert.equal(await d.ev('return performance.getEntriesByType("resource").filter(r => !r.name.endsWith("/page.js")).length;'), 0, 'nothing fetched');
    assert.equal(await d.ev('let n = 0; try { n = localStorage.length + sessionStorage.length; } catch {} return n;'), 0, 'nothing stored');
  }, '1000,900', { html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t</title></head><body>${body}<script type="module" src="page.js"></script></body></html>`, csp: STRICT });
};
const E0 = 'const el = document.querySelector("isometric-diagram"), r = el.shadowRoot, tr = el.transport;';

test('a drawing with motion: drawn from a script of YAML or from the element\'s own text, with its controls; its events', opts, page(`<isometric-diagram controls label="Built"><script type="text/yaml">\n${MOVING}</script></isometric-diagram><isometric-diagram id="b" controls>\n${esc(MOVING.split('\n').map(l => '    ' + l).join('\n'))}</isometric-diagram>`, async d => {
  const seen = await d.ev<{ n: number; dots: number[]; label: string; same: boolean }>(`${E0} const b = document.querySelector('#b').shadowRoot; return { n: r.querySelectorAll('[data-item]').length, dots: [r, b].map(x => x.querySelectorAll('.iso-play-dot').length), label: r.querySelector('.iso-play').getAttribute('aria-label'), same: r.querySelector('svg').isEqualNode(b.querySelector('svg')) };`);
  assert.ok(seen.n > 30); assert.deepEqual(seen.dots, [14, 14]); assert.equal(seen.label, 'Built'); assert.equal(seen.same, true, 'indented or not');
  await d.ev(`${E0} tr.play(); tr.seek(3100);`);
  await d.until('B.events.includes("beat:s2")', 'the second beat is told');
  await d.ev(`${E0} tr.seek(tr.duration - 60);`);
  await d.until('B.events.includes("end")', 'the end is told');
  assert.ok((await d.ev<string[]>('return B.events;')).includes('isometric-ready'));
}));

test('a reader who asked for less motion: the element plays, and has a Motion off button; with respect, none', opts, page(`<isometric-diagram controls autoplay><script type="text/yaml">\n${MOVING}</script></isometric-diagram>`, async d => {
  const has = `${E0} const b = r.querySelector('.still'); return !!b && b.getClientRects().length > 0;`;
  for (const [v, want] of [['no-preference', false], ['reduce', true]] as const) {
    await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: v }] });
    // drawn anew, as a page opened by that reader is
    await d.ev(`const el = document.querySelector("isometric-diagram"), p = el.parentNode, n = el.nextSibling; el.remove(); const c = el.cloneNode(true); p.insertBefore(c, n);`);
    await d.until('document.querySelector("isometric-diagram")?.shadowRoot?.childElementCount', 'drawn again');
    assert.equal(await d.ev(has), want, v);
    await d.until('(t => t.playing && t.time > 0)(document.querySelector("isometric-diagram").transport)', 'it plays');
  }
  await d.ev(`${E0} r.querySelector('.still').click();`);
  const t = await d.ev<number>(`${E0} return tr.time;`); await d.ev('await tick(300);');
  assert.deepEqual(await d.ev(`${E0} return [tr.time, tr.playing, r.querySelector('.still').getAttribute('aria-pressed')];`), [t, false, 'true']);
  await d.ev(`document.querySelector("isometric-diagram").setAttribute('reduced-motion', 'respect'); await tick(200);`);
  assert.equal(await d.ev(has), false);
}));

test('attributes: none, the drawing alone; loop, rate and ambient as it plays; mode draws again and keeps the place; scene', opts, page(`<isometric-diagram rate="2"><script type="text/yaml">\n${MOVING}</script></isometric-diagram>`, async d => {
  // (a reader who asked for less motion has one button here, its own test's)
  assert.deepEqual(await d.ev(`${E0} return [...r.querySelectorAll('button')].filter(b => !b.classList.contains('still')).map(b => b.className.replace('iso-play-btn ', ''));`), ['z-out', 'z-in', 'z-fit', 'iso-enlarge']);
  assert.deepEqual(await d.ev(`${E0} el.setAttribute('loop', ''); el.setAttribute('rate', '3'); el.setAttribute('ambient', 'off'); return [tr.rate, tr.loop, tr.ambient];`), [3, true, false]);
  assert.deepEqual(await d.ev(`${E0} el.removeAttribute('loop'); el.setAttribute('rate', 'no'); el.removeAttribute('ambient'); return [tr.rate, tr.loop, tr.ambient];`), [1, false, true]);
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await d.until('document.querySelector("isometric-diagram").shadowRoot.querySelector(".iso-play").dataset.mode === "light"', 'light to begin');
  const light = await d.ev<string>(`${E0} tr.seek(5000); return r.querySelector('svg polygon').getAttribute('fill') + r.querySelector('.iso-play').dataset.mode;`);
  const dark = await d.ev<{ look: string; t: number; same: boolean }>(`${E0} el.setAttribute('mode', 'dark'); await tick(200); return { look: r.querySelector('svg polygon').getAttribute('fill') + r.querySelector('.iso-play').dataset.mode, t: el.transport.time, same: el.transport === tr };`);
  assert.notEqual(dark.look, light); assert.match(dark.look, /dark$/); assert.equal(dark.t, 5000); assert.equal(dark.same, true);
  // the reader's own, when it isn't said
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await d.ev(`${E0} el.setAttribute('mode', 'light'); await tick(100); el.removeAttribute('mode');`);
  await d.until('document.querySelector("isometric-diagram").shadowRoot.querySelector(".iso-play").dataset.mode === "dark"', 'the reader\'s dark');
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await d.until('document.querySelector("isometric-diagram").shadowRoot.querySelector(".iso-play").dataset.mode === "light"', 'the reader\'s light');
  // the scene: one by its id, and a wrong one in words
  await d.ev(`${E0} el.setAttribute('scene', 'nope'); await tick(200);`);
  assert.match(await d.ev<string>(`${E0} return r.querySelector('[role=alert]').textContent;`), /no scene "nope" \(there is build\)/);
  await d.ev(`${E0} el.setAttribute('scene', 'build'); await tick(200);`);
  assert.equal(await d.ev(`${E0} return r.querySelectorAll('.iso-play').length;`), 1);
  await d.ev(`${E0} el.setAttribute('controls', '');`);
  await d.until('document.querySelector("isometric-diagram").shadowRoot.querySelectorAll("button").length > 10', 'controls');
}));

test('a drawing with steps and no motion plays its steps; one with neither is a drawing, with nothing to play', opts, page(`<isometric-diagram controls><script type="text/yaml">\n${DEMO}</script></isometric-diagram><isometric-diagram id="b" controls><script type="text/yaml">\nisodiag: 1\nscenes:\n  - id: s\n    title: T\n    nodes:\n      - { id: a, asset: block }\n</script></isometric-diagram>`, async d => {
  const n = await d.ev<number>(`${E0} return r.querySelectorAll('.iso-play-dot').length;`);
  assert.ok(n > 1);
  // each step as its page has it: its own callouts and marks, its own number, its connectors lit and the others dimmed
  const steps = await d.ev<{ shown: string[]; hidden: number; bright: string[]; faint: number; routes: [string, string | null][] }[]>(`${E0} const out = []; for (let i = 0; i < tr.timeline.beats.length; i++) { tr.seek(tr.timeline.beats[i].end - 1); const svg = r.querySelector('svg'), q = s => [...svg.querySelectorAll(s)];
    out.push({ shown: [...new Set(q('[data-step][visibility=visible]').map(e => e.dataset.step))], hidden: q('[data-step][visibility=hidden]').length, bright: q('[data-badge]:not([opacity])').map(e => e.dataset.badge), faint: q('[data-badge][opacity="0.14"]').length, routes: q('[data-route][data-part=line]').map(e => [e.dataset.route, e.getAttribute('opacity')]) }); } return out;`);
  const s0 = compile(DEMO, read('themes/default.yaml')).scenes[0], said = new Set([...s0.steps.says, ...s0.steps.marks].map(x => String(x.step)));
  assert.ok(said.size > 0);
  steps.forEach((x, i) => {
    assert.deepEqual(x.shown, said.has(String(i + 1)) ? [String(i + 1)] : [], `step ${i + 1}`);
    for (const b of x.bright) assert.equal(b, String(i + 1));
    for (const [id, o] of x.routes) { const there = s0.steps.vis[id]?.[i] ?? true; assert.equal(o, !there ? '0' : s0.steps.steps[i].lit.includes(id) ? null : '0.12', `step ${i + 1}: ${id}`); }
  });
  assert.deepEqual(await d.ev(`const b = document.querySelector('#b'); return [b.transport.duration, [...b.shadowRoot.querySelectorAll('button,input')].filter(x => !x.hidden && x.getClientRects().length).map(x => x.className.replace('iso-play-btn ', '')), b.shadowRoot.querySelectorAll('[data-item=a]').length > 0];`), [0, ['z-out', 'z-in', 'iso-enlarge'], true]);
}));

test('faults are said in words, as text, and mended by a new source; a fault while it plays keeps nothing half drawn', opts, page(`<isometric-diagram controls><script type="text/yaml">\nisodiag: 1\nscenes:\n  - id: s\n    title: "<img src=x>"\n    nodes:\n      - { id: a, right-of: nope }\n</script></isometric-diagram>`, async d => {
  assert.match(await d.ev<string>(`${E0} return r.querySelector('[role=alert]').textContent;`), /line \d+: .*nope/);
  assert.ok((await d.ev<string[]>('return B.events;')).includes('isometric-error'));
  await d.ev(`${E0} el.source = ${JSON.stringify(MOVING)}; await tick(300);`);
  assert.deepEqual(await d.ev(`${E0} return [r.querySelectorAll('[role=alert]').length, r.querySelectorAll('.iso-play').length, r.querySelectorAll('.iso-play-dot').length];`), [0, 1, 14]);
  await d.ev(`${E0} el.source = 'isodiag: 1\\nscenes: <b>'; await tick(300);`);
  assert.deepEqual(await d.ev(`${E0} return [r.querySelectorAll('[role=alert]').length, r.querySelectorAll('.iso-play').length, r.querySelectorAll('b').length, el.transport === undefined];`), [1, 0, 0, true]);
  // motion given as data, and a fault in it
  await d.ev(`${E0} el.source = ${JSON.stringify(BUILD)}; el.motion = { isomotion: 1, series: [{ sequence: { name: 'x', duration: 500 } }] }; await tick(300);`);
  assert.equal(await d.ev(`${E0} return tr.duration;`), 500);
  await d.ev(`${E0} el.motion = { isomotion: 1, series: [{ sequence: { duration: 'soon' } }] }; await tick(300);`);
  assert.match(await d.ev<string>(`${E0} return r.querySelector('[role=alert]').textContent;`), /series/);
  // taken out of the page and put back
  await d.ev(`${E0} el.motion = undefined; el.source = ${JSON.stringify(MOVING)}; await tick(200); el.remove(); await tick(50); document.body.append(el); await tick(300);`);
  assert.equal(await d.ev(`${E0} return r.querySelectorAll('.iso-play').length;`), 1);
}));

test('links, where they are asked for: #step, #t, #still', opts, page(`<isometric-diagram controls links autoplay><script type="text/yaml">\n${MOVING}</script></isometric-diagram>`, async d => {
  const open = async (hash: string) => { await d.ev(`const el = document.querySelector('isometric-diagram'); location.hash = ${JSON.stringify(hash)}; el.remove(); document.body.append(el); await tick(250);`); return d.ev<{ t: number; playing: boolean; frozen: boolean; shown: string }>(`${E0} return { t: tr.time, playing: tr.playing, frozen: r.querySelector('.iso-play').classList.contains('frozen'), shown: r.querySelector('.iso-play').dataset.time };`); };
  assert.equal((await d.ev<boolean>(`${E0} return tr.playing;`)), true);
  assert.deepEqual(await open('#step=3'), { t: 6400, playing: false, frozen: false, shown: '6400' });
  assert.deepEqual(await open('#step=3&t=0.5'), { t: 8000, playing: false, frozen: false, shown: '8000' });
  assert.equal((await open('#step=2&t=1')).t, 6399);
  assert.equal((await open('#step=99&t=1')).t, 14 * 3200);
  const still = await open('#step=2&still'); assert.equal(still.frozen, true); assert.equal(still.shown, String(3200 + 0.6 * 3200));
  assert.equal((await open('#elsewhere')).playing, true);
}));

test('black and white by attribute, the place kept; a still written in the page is what shows without the script, and not with it', opts, page(stillsIn(`<isometric-diagram controls mode="light"><script type="text/yaml">\n${MOVING}</script></isometric-diagram>`, read('themes/default.yaml')).html, async d => {
  const hues = () => d.ev<number>(`${E0} return [...r.querySelector('svg').outerHTML.matchAll(/#([0-9a-f]{6})/g)].filter(m => new Set([m[1].slice(0, 2), m[1].slice(2, 4), m[1].slice(4)]).size > 1).length;`);
  assert.ok(await hues() > 0);
  await d.ev(`${E0} tr.seek(40000); el.setAttribute('treatment', 'mono'); await tick(300);`);
  assert.equal(await hues(), 0); assert.equal(await d.ev(`${E0} return tr.time >= 40000 && r.querySelectorAll('.mono-pattern, .flow').length > 0;`), true);
  await d.ev(`${E0} el.setAttribute('treatment', 'sepia'); await tick(200);`);
  assert.match(await d.ev<string>(`${E0} return r.querySelector('[role=alert]').textContent;`), /sepia/);
  await d.ev(`${E0} el.removeAttribute('treatment'); await tick(300);`); assert.ok(await hues() > 0);
  // the page's own still: in the element, not drawn beside the player's
  assert.deepEqual(await d.ev(`const s = document.querySelector('isometric-diagram > svg[data-isometric-still]'); return [!!s, s.getClientRects().length];`), [true, 0]);
}));

test('a page whose script never runs shows the still', opts, async () => {
  const html = stillsIn(`<!doctype html><body><isometric-diagram><script type="text/yaml">\n${BUILD}</script></isometric-diagram>`, read('themes/default.yaml')).html;
  await drivePage(chrome!, new Uint8Array(), '__none', async ({ ev, until }) => {
    await until('document.readyState === "complete" && document.querySelector("svg")', 'the page');
    const box = await ev<number[]>('const r = document.querySelector("isometric-diagram > svg").getBoundingClientRect(); return [r.width, r.height];');
    assert.ok(box[0] > 300 && box[1] > 100, String(box));
    assert.equal(await ev('return document.body.innerText.includes("isodiag: 1");'), false, 'and not its text');
  }, '1000,800', { html, csp: "default-src 'none'" });
});

test('the script: no eval, nothing unsafe to inline, and its size', async () => {
  const b = (await bundlePage(fileURLToPath(new URL('../src/player/isometric-diagram.ts', import.meta.url)), ['../src/iso-systems/schema.json']));
  const js = b.outputFiles[0].text;
  assert.doesNotMatch(js, /\beval\(|new Function\(|localStorage|sessionStorage|\bfetch\(|XMLHttpRequest|WebSocket/);
  // its own sources: the app and the layers it is on, and nothing else of ours
  assert.deepEqual(Object.keys(b.metafile!.inputs).filter(f => f.startsWith('src/') && !/^src\/(player|iso-core|iso-objects|iso-viewer|iso-systems)\//.test(f)), []);
  console.log(`# isometric-diagram: ${js.length} bytes unminified, ${gzipSync(js).length} gzipped`);
});

// ---------- 0.18.0: a host's marks, and the enlarged view ----------
const marked = (id: string) => `isodiag: 1\ntitle: t\nscenes:\n  - id: ${id}\n    title: t\n    nodes:\n      - { id: a, asset: block, at: [0, 0], label: A, deco: [{ icon: ours }] }\n`;
const MARKS = `const marks = { icons: { ours: (k, b) => k.line3([b.x0, b.y0, b.z1], [b.x1, b.y1, b.z1], 'ico-ours') }, css: '.ico-ours{stroke:#d97757;stroke-width:3}' };`;
const module = `const M = await import(document.querySelector('script[type=module]').src);`;
test('registerMarks: elements already drawn are drawn again with them, and those that come after; a name nobody has is the placeholder', opts, page(`<isometric-diagram mode="light"><script type="text/yaml">\n${marked('a')}</script></isometric-diagram><isometric-diagram id="b" mode="dark"><script type="text/yaml">\n${marked('b')}</script></isometric-diagram>`, async d => {
  const look = () => d.ev<[number, number, boolean][]>(`return [...document.querySelectorAll('isometric-diagram')].map(e => [e.shadowRoot.querySelectorAll('.ico-ours').length, e.shadowRoot.querySelectorAll('.ico-unknown').length, e.shadowRoot.querySelector('svg').outerHTML.toLowerCase().includes('#d97757')]);`);
  assert.deepEqual(await look(), [[0, 1, false], [0, 1, false]]);
  await d.ev(`${module} ${MARKS} M.registerMarks(marks); await tick(150);`);
  assert.deepEqual(await look(), [[1, 0, true], [1, 0, true]], 'both, in both modes');
  await d.ev(`const el = document.createElement('isometric-diagram'); el.source = ${JSON.stringify(marked('c').replace('icon: ours', 'icon: theirs'))}; document.body.append(el); const e2 = document.createElement('isometric-diagram'); e2.source = ${JSON.stringify(marked('d'))}; document.body.append(e2); await tick(200);`);
  assert.deepEqual((await look()).slice(2), [[0, 1, false], [1, 0, true]]);
  await d.ev(`document.querySelector('isometric-diagram').setAttribute('treatment', 'mono'); await tick(200);`);
  assert.equal((await look())[0][0], 1, 'black and white has it too');
  // one that is gone from the page is not drawn
  await d.ev(`${module} const el = document.querySelector('#b'); el.remove(); M.registerMarks({ icons: {} }); await tick(100); document.body.append(el); await tick(150);`);
  assert.deepEqual((await look()).at(-1), [1, 0, true]);
}));

test('registerMarks while it plays: its place is kept, and it plays on', opts, page(`<isometric-diagram controls><script type="text/yaml">\n${MOVING}</script></isometric-diagram>`, async d => {
  await d.ev(`${E0} window.__tr = tr; tr.seek(9000); tr.play(); await tick(80); ${module} ${MARKS} M.registerMarks(marks); await tick(120);`);
  assert.deepEqual(await d.ev(`${E0} return [tr === window.__tr, tr.playing, tr.time > 9000 && tr.time < 14000];`), [true, true, true]);
}));

// the window, less a scrollbar that takes room: what a dialog may cover
const FULL = `const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight; const el = document.querySelector('isometric-diagram'), r = el.shadowRoot, full = () => r.querySelector('dialog'), btn = r.querySelector('.iso-enlarge'), tr = el.transport;`;
const key = (d: Driver, k: string, code: number, shift = false) => (async () => { for (const type of ['rawKeyDown', 'keyUp']) await d.cdp('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0 }); })();
const click = async (d: Driver, what: string) => { const p = await d.ev<{ x: number; y: number }>(`${FULL} const b = ${what}.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };`); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await d.cdp('Input.dispatchMouseEvent', { type, ...p, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); };
const TALL = `<p>before</p><isometric-diagram controls label="Built"><script type="text/yaml">\n${MOVING}</script></isometric-diagram><div id="gap"></div><p>after</p>`;
const LISTEN = `window.__ev = []; for (const k of ['expand', 'collapse', 'play', 'pause']) document.querySelector('isometric-diagram').addEventListener(k, () => __ev.push(k));`;

for (const bars of [false, true]) test(`enlarged: the same player, its time and playing kept, in a dialog nearly the window; Esc, the ✕ and collapse() put it back, and the focus${bars ? ' (scrollbars that take room)' : ''}`, opts, page(TALL, async d => {
  // (a frame first: the headless shell puts the scrollbar in on the next frame, a full Chrome at once)
  if (bars) assert.equal(await d.ev('document.body.style.minHeight = "3000px"; await tick(60); return innerWidth - document.documentElement.clientWidth;'), 15, 'a scrollbar');
  await d.ev(`${LISTEN} document.querySelector('#gap').style.height = '2000px'; scrollTo(0, 30); await tick(60);`);
  const place = () => d.ev<number[]>(`${FULL} const b = el.getBoundingClientRect(); return [scrollY, Math.round(b.top), Math.round(b.height), document.documentElement.scrollHeight];`);
  const before = await place();
  assert.deepEqual(await d.ev(`${FULL} return [btn.getAttribute('aria-label'), btn.getBoundingClientRect().width, btn.getBoundingClientRect().height, getComputedStyle(btn).opacity, el.expanded];`), ['Enlarge: Built', 36, 36, '0', false], 'there, and not seen until it is pointed at');
  const at = await d.ev<number[]>(`${FULL} const f = r.querySelector('.iso-frame').getBoundingClientRect(), b = btn.getBoundingClientRect(); return [Math.round(b.top - f.top), Math.round(f.right - b.right)];`); assert.deepEqual(at, [10, 10]);
  await d.ev(`${FULL} window.__tr = tr; window.__root = r.querySelector('.iso-play'); tr.seek(6400); tr.play(); btn.focus();`);
  for (const [how, shut] of [['Esc', () => key(d, 'Escape', 27)], ['the ✕', () => click(d, 'full().querySelector(".iso-full-close")')], ['collapse()', () => d.ev(`${FULL} el.collapse();`)]] as const) {
    await click(d, 'btn');
    await d.until(`document.querySelector('isometric-diagram').expanded`, `${how}: enlarged`);
    const on = await d.ev<Record<string, unknown>>(`${FULL} await tick(200); const b = full().querySelector('.iso-play').getBoundingClientRect(), s = full().querySelector('svg').getBoundingClientRect(); return { same: tr === __tr && full().querySelector('.iso-play') === __root, playing: tr.playing, modal: full().matches(':modal'), wide: b.width >= W - 40 && b.height >= H - 100, inside: s.right <= W && s.bottom <= H && s.width > 200 && s.height > 200, focus: full().contains(r.activeElement), name: full().getAttribute('aria-label') };`);
    assert.deepEqual(on, { same: true, playing: true, modal: true, wide: true, inside: true, focus: true, name: 'Built' }, how);
    assert.deepEqual((await place()).slice(1), before.slice(1), `${how}: the page behind is as it was`);
    await shut();
    await d.until(`!document.querySelector('isometric-diagram').expanded`, `${how}: back`);
    const off = await d.ev<Record<string, unknown>>(`${FULL} await tick(150); return { same: tr === __tr && r.querySelector('.iso-frame > .iso-play') === __root, playing: tr.playing, dialogs: r.querySelectorAll('dialog').length, focus: r.activeElement === btn, h: r.querySelector('.iso-frame').style.height };`);
    assert.deepEqual(off, { same: true, playing: true, dialogs: 0, focus: true, h: '' }, how);
    assert.deepEqual(await place(), before, `${how}: where it was`);
  }
  // opened by the page, with the focus on one of the player's own buttons: it goes in with the player, and back to that button
  assert.deepEqual(await d.ev(`${FULL} const n = __ev.length, next = r.querySelector('.next'); next.focus(); el.expand(); await tick(80); const inside = full().contains(r.activeElement); el.collapse(); await tick(80); __ev.length = n; return [inside, r.activeElement === next];`), [true, true]);
  assert.deepEqual(await d.ev('return __ev;'), ['play', 'expand', 'collapse', 'expand', 'collapse', 'expand', 'collapse'], 'told once each, and nothing paused');
}, { bars }));

test('enlarged: Tab stays in it, the arrows and Space work, and Motion off keeps', opts, page(TALL, async d => {
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await d.ev(`const el = document.querySelector('isometric-diagram'), p = el.parentNode, n = el.nextSibling; el.remove(); p.insertBefore(el.cloneNode(true), n); await tick(250); ${LISTEN}`);
  await d.ev(`document.querySelector('isometric-diagram').expand(); await tick(100);`);
  await key(d, 'ArrowRight', 39); await d.until(`document.querySelector('isometric-diagram').transport.time >= 3200`, 'the arrow steps');
  for (let i = 0; i < 45; i++) { await key(d, 'Tab', 9); const inside = await d.ev<boolean>(`const el = document.querySelector('isometric-diagram'); return document.activeElement === document.body || (document.activeElement === el && el.shadowRoot.querySelector('dialog').contains(el.shadowRoot.activeElement));`); assert.ok(inside, `Tab ${i}`); }
  await d.ev(`${FULL} r.querySelector('.still').click(); await tick(60); el.collapse(); await tick(60);`);
  assert.deepEqual(await d.ev(`${FULL} tr.play(); await tick(60); return [r.querySelector('.still').getAttribute('aria-pressed'), tr.playing, tr.time === tr.duration];`), ['true', false, true]);
  assert.equal(await d.ev(`${FULL} el.expand(); await tick(60); return full().querySelector('.still').getAttribute('aria-pressed');`), 'true');
}));

test('enlarged: expand="off" has no button and does nothing, and puts an open one back; a #still has none; with no controls it has; by hand, and shown where nothing hovers', opts, page(`<isometric-diagram expand="off"><script type="text/yaml">\n${MOVING}</script></isometric-diagram>`, async d => {
  const st = () => d.ev<unknown[]>(`${FULL} return [btn.hidden, btn.getClientRects().length > 0, el.expanded];`);
  assert.deepEqual(await st(), [true, false, false]); assert.equal(await d.ev(`${FULL} return el.expand();`), false);
  await d.ev(`${FULL} el.removeAttribute('expand');`); assert.deepEqual(await st(), [false, true, false], 'no controls: it has one');
  assert.equal(await d.ev(`${FULL} return el.expand();`), true); assert.equal(await d.ev(`${FULL} return el.expand();`), true, 'again: it is'); assert.equal(await d.ev(`${FULL} return r.activeElement === full().querySelector('.iso-play');`), true, 'the focus');
  await d.ev(`${FULL} el.setAttribute('expand', 'off'); await tick(60);`); assert.deepEqual(await st(), [true, false, false], 'put back');
  await d.ev(`${FULL} el.removeAttribute('expand'); el.setAttribute('links', ''); location.hash = '#step=2&still'; const p = el.parentNode; el.remove(); p.append(el); await tick(250);`);
  assert.deepEqual(await st(), [true, false, false], 'a picture'); assert.equal(await d.ev(`${FULL} return el.expand();`), false);
  await d.ev(`${FULL} location.hash = ''; const p = el.parentNode; el.remove(); p.append(el); await tick(250);`); assert.deepEqual(await st(), [false, true, false]);
  await d.cdp('Emulation.setTouchEmulationEnabled', { enabled: true }); await d.cdp('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 2, mobile: true }); assert.equal(await d.ev(`return matchMedia('(hover: none)').matches;`), true); assert.equal(await d.ev(`${FULL} return getComputedStyle(btn).opacity;`), '1', 'a touch screen');
  await d.cdp('Emulation.setTouchEmulationEnabled', { enabled: false }); await d.cdp('Emulation.clearDeviceMetricsOverride'); assert.equal(await d.ev(`${FULL} btn.blur(); return getComputedStyle(btn).opacity;`), '0');
  await d.ev('document.body.tabIndex = -1; document.body.focus();'); // after the player's own (under Reduce Motion it has a Motion off button)
  const order: string[] = []; for (let i = 0; i < 4 && order.at(-1) !== 'iso-enlarge'; i++) { await key(d, 'Tab', 9); order.push(await d.ev<string>(`${FULL} return r.activeElement?.className.replace('iso-play-btn ', '') ?? '';`)); }
  assert.deepEqual(order.filter(c => c !== 'still'), ['iso-play zooms', 'z-in', 'iso-enlarge']); assert.equal(await d.ev(`${FULL} return getComputedStyle(btn).opacity;`), '1', 'by keyboard');
}));

test('enlarged, and the page changes it: another mode, label, drawing, a fault, off the page and on again', opts, page(TALL, async d => {
  await d.ev(`${LISTEN} document.querySelector('isometric-diagram').expand(); await tick(60);`);
  const where = () => d.ev<unknown[]>(`${FULL} return [el.expanded, r.querySelectorAll('.iso-play').length, !!full()?.querySelector('.iso-play'), r.querySelectorAll('.iso-frame').length, r.querySelectorAll('.iso-enlarge').length];`);
  assert.deepEqual(await where(), [true, 1, true, 1, 1]);
  await d.ev(`${FULL} el.setAttribute('mode', 'dark'); await tick(150);`); assert.deepEqual(await where(), [true, 1, true, 1, 1], 'mode');
  await d.ev(`${FULL} el.setAttribute('label', 'Other'); await tick(150);`); assert.deepEqual(await where(), [true, 1, true, 1, 1], 'a label: the player is another'); assert.equal(await d.ev(`${FULL} return full().getAttribute('aria-label') + btn.getAttribute('aria-label');`), 'OtherEnlarge: Other');
  await d.ev(`${FULL} el.collapse(); await tick(60);`); assert.deepEqual(await where(), [false, 1, false, 1, 1], 'back, the one drawn anew');
  await d.ev(`${FULL} el.expand(); el.source = 'isodiag: 1\\nscenes: 3'; await tick(150);`); assert.deepEqual(await d.ev(`${FULL} return [el.expanded, r.querySelectorAll('[role=alert]').length, r.querySelectorAll('dialog').length];`), [false, 1, 0], 'a fault is said on the page');
  await d.ev(`${FULL} el.source = ${JSON.stringify(DEMO)}; await tick(200);`); assert.deepEqual(await where(), [false, 1, false, 1, 1]);
  await d.ev(`${FULL} __ev.length = 0; el.expand(); const p = el.parentNode; el.remove(); await tick(60); p.append(el); await tick(200);`); assert.deepEqual(await where(), [false, 1, false, 1, 1], 'off the page and on');
  assert.deepEqual(await d.ev(`${FULL} el.expand(); await tick(60); el.collapse(); return __ev.filter(k => k === 'expand' || k === 'collapse');`), ['expand', 'expand', 'collapse']);
}));

test('enlarged among several that play in view: it plays, and what is behind it doesn\'t; back, the one most in view', opts, page(`${[1, 2].map(i => `<isometric-diagram id="p${i}" autoplay="visible"><script type="text/yaml">\n${MOVING}</script></isometric-diagram>`).join('')}`, async d => {
  const playing = (a: boolean, b: boolean, what: string) => d.until(`(t => t(1) === ${a} && t(2) === ${b})(i => document.querySelector('#p' + i).transport?.playing)`, what);
  await d.ev('scrollTo(0, 0);'); await playing(true, false, 'the first');
  await d.ev(`document.querySelector('#p2').expand();`); await playing(false, true, 'the enlarged one');
  await d.ev('await tick(400);'); await playing(false, true, 'still');
  await d.ev(`document.querySelector('#p2').collapse();`); await playing(true, false, 'the first again');
}));

for (const bars of [false, true]) test(`enlarged on a phone, light and dark: nothing cut off, the ✕ clear of it${bars ? ' (scrollbars that take room)' : ''}`, opts, page(TALL, async d => {
  // (a frame first: the headless shell puts the scrollbar in on the next frame, a full Chrome at once)
  if (bars) assert.equal(await d.ev('document.body.style.minHeight = "3000px"; await tick(60); return innerWidth - document.documentElement.clientWidth;'), 15, 'a scrollbar');
  for (const [w, h2] of [[380, 760], [760, 380], [1400, 900]] as const) for (const mode of ['light', 'dark']) {
    await d.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h2, deviceScaleFactor: 1, mobile: false });
    const bad = await d.ev<string[]>(`${FULL} el.setAttribute('mode', '${mode}'); await tick(150); tr.seek(40000); el.expand(); await tick(200); const out = [], p = full().querySelector('.iso-play').getBoundingClientRect(), x = full().querySelector('.iso-full-close').getBoundingClientRect();
      if (p.left < 0 || p.right > W + 1 || p.bottom > H + 1) out.push('outside ' + JSON.stringify(p)); if (x.bottom > p.top) out.push('the ✕ over it'); if (x.width !== 44 || Math.round(W - x.right) !== 16 || Math.round(x.top) !== 16) out.push('the ✕ is ' + JSON.stringify(x));
      const s = full().querySelector('svg').getBoundingClientRect(); if (s.width < 120 || s.height < 100) out.push('the drawing is ' + s.width + ' × ' + s.height); if (full().querySelector('.iso-play').scrollWidth > full().querySelector('.iso-play').clientWidth + 1) out.push('scrolls sideways'); return out;`);
    assert.deepEqual(bad, [], `${w} ${mode}`);
    if (process.env.PLAYER_SHOTS) (await import('node:fs')).writeFileSync(`${process.env.PLAYER_SHOTS}/full-${mode}-${w}${bars ? '-bars' : ''}.png`, Buffer.from((await d.cdp('Page.captureScreenshot', { format: 'png' })).data!, 'base64'));
    await d.ev(`${FULL} el.collapse(); await tick(60);`);
  }
}, { bars }));

// ---------- 0.19.0: a reader's zoom and pan, and a file's own ants ----------
// where a point of the drawing is on the screen, and how many times closer than fitted it is, as the browser has it
const ZOOM = `${FULL} const root = r.querySelector('.iso-play'), svg = r.querySelector('.iso-play-stage svg'), st = svg.getBoundingClientRect(), vb = svg.getAttribute('viewBox');
  const at = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; }, own = window.__own ?? vb, o4 = own.split(' ').map(Number), v4 = vb.split(' ').map(Number);
  const times = Math.min(st.width / v4[2], st.height / v4[3]) / Math.min(st.width / o4[2], st.height / o4[3]);`;
const OWN = `window.__own = document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg').getAttribute('viewBox'); window.__w = []; addEventListener('wheel', e => __w.push(e.defaultPrevented));`;
const near = (a: number, b: number, e: number, what = '') => assert.ok(Math.abs(a - b) <= e, `${what} ${a} is not ${b}`);
/** a point of the drawing's stage, in parts of it */
const spot = (d: Driver, fx = 0.5, fy = 0.5) => d.ev<{ x: number; y: number }>(`${ZOOM} return { x: Math.round(st.left + st.width * ${fx}), y: Math.round(st.top + st.height * ${fy}) };`);
const wheel = async (d: Driver, p: { x: number; y: number }, deltaY: number, modifiers = 0) => { const n = await d.ev<number>('return __w.length;'); await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }); await d.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...p, deltaX: 0, deltaY, modifiers }); await d.until(`__w.length > ${n}`, 'the wheel'); await d.ev('await tick(40);'); };
const META = 4, CTRL = 2;
const press = async (d: Driver, p: { x: number; y: number }, type: string, n = 1) => { await d.cdp('Input.dispatchMouseEvent', { type, ...p, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: n }); };
const drag = async (d: Driver, a: { x: number; y: number }, b: { x: number; y: number }, held?: () => Promise<void>) => { await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...a }); await press(d, a, 'mousePressed'); for (let i = 1; i <= 5; i++) await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + (b.x - a.x) * i / 5, y: a.y + (b.y - a.y) * i / 5, button: 'left', buttons: 1 }); await held?.(); await press(d, b, 'mouseReleased'); await d.ev('await tick(40);'); };
const touch = async (d: Driver, type: string, pts: [number, number][]) => { await d.cdp('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); await d.ev('await tick(20);'); };
const typed = (d: Driver, k: string, modifiers = 0) => (async () => { for (const type of ['rawKeyDown', 'keyUp']) await d.cdp('Input.dispatchKeyEvent', { type, key: k, modifiers, windowsVirtualKeyCode: ({ ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 } as Record<string, number>)[k] ?? 0 }); await d.ev('await tick(20);'); })();
const view = (d: Driver) => d.ev<{ vb: string; times: number; closer: boolean; fit: boolean; out: boolean; in: boolean; own: boolean }>(`${ZOOM} const b = c => r.querySelector(c); return { vb, times, closer: root.classList.contains('closer'), fit: !b('.z-fit').hidden, out: !b('.z-out').disabled, in: !b('.z-in').disabled, own: vb === own };`);
const FITTED = { closer: false, fit: false, out: false, in: true, own: true };
const fitted = async (d: Driver, what: string) => { const { vb: _, times: __, ...x } = await view(d); assert.deepEqual(x, FITTED, what); };
const LONG = `<p>before</p><isometric-diagram id="e" label="Built"><script type="text/yaml">\n${MOVING}</script></isometric-diagram><div style="height:3000px" id="long"></div>`;
/** (0.27.1) the page at its top, and staying there: a wheel's smooth scroll may still be under way when it is put back, and carry
 *  it down again after a fixed wait (CI, 27 Nov: scrollY 40 where 0 was due). Put back at each frame it has moved, until it has read 0
 *  for three frames running (2 s at most) */
const TOP = `for (let n = 0, k = 0; n < 3 && k < 120; k++) { if (scrollY !== 0) { scrollTo(0, 0); n = 0; } else n++; await new Promise(r => requestAnimationFrame(r)); }`;
const tallPage = (d: Driver) => d.ev(`document.querySelector('#long')?.style.setProperty('height', '3000px'); scrollTo(0, 0); await tick(80); ${OWN}`);

for (const bars of [false, true]) test(`zoom: on the page the wheel scrolls it, and says once how to zoom; with ⌘ or Ctrl it zooms about the pointer, 1 to 8 times${bars ? ' (scrollbars that take room)' : ''}`, opts, page(LONG, async d => {
  await tallPage(d);
  const p = await spot(d, 0.4, 0.45);
  await wheel(d, p, 40); await d.until('scrollY > 0', 'the page scrolls');
  const said = () => d.ev<[boolean, string, string]>(`${FULL} const h = r.querySelector('.iso-zoom-hint'); return [getComputedStyle(h).visibility === 'visible', h.textContent, /Mac/.test(navigator.platform) ? '⌘ + scroll to zoom' : 'Ctrl + scroll to zoom'];`);
  const [on, words, want] = await said(); assert.equal(on, true, 'the hint'); assert.equal(words, want); await fitted(d, 'the wheel alone');
  await d.until(`getComputedStyle(document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-zoom-hint')).visibility === 'hidden'`, 'and it goes', 6000);
  await d.ev(TOP); await wheel(d, p, 40); assert.equal((await said())[0], false, 'once a page');
  await d.ev(TOP);
  for (const mod of [META, CTRL]) {
    const q = await spot(d, 0.5, 0.5), was = await d.ev<number[]>(`${ZOOM} return at(${q.x}, ${q.y});`);
    await wheel(d, q, -60, mod); await wheel(d, q, -60, mod);
    const v = await view(d), is = await d.ev<number[]>(`${ZOOM} return at(${q.x}, ${q.y});`);
    assert.ok(v.times > 1.2 && v.times < 2, `${mod}: ${v.times}`); assert.ok(v.closer && v.fit && v.out && v.in);
    near(is[0], was[0], 1, 'what is under the pointer'); near(is[1], was[1], 1, 'what is under the pointer');
    assert.equal(await d.ev('return scrollY;'), 0, 'the page stays');
    // closer still, off the middle, the point stays under the pointer too
    const q2 = await spot(d, 0.62, 0.4), a = await d.ev<number[]>(`${ZOOM} return at(${q2.x}, ${q2.y});`); await wheel(d, q2, -50, mod); const b = await d.ev<number[]>(`${ZOOM} return at(${q2.x}, ${q2.y});`);
    near(b[0], a[0], 1, 'off the middle'); near(b[1], a[1], 1, 'off the middle');
    for (let i = 0; i < 14; i++) await wheel(d, q, -2000, mod);
    const most = await view(d); near(most.times, 8, 0.02, 'the most'); assert.equal(most.in, false);
    // closer, the wheel alone still scrolls the page
    await wheel(d, q, 40); await d.until('scrollY > 0', 'closer, the page scrolls'); await d.ev(TOP); near((await view(d)).times, 8, 0.02);
    for (let i = 0; i < 14; i++) await wheel(d, q, 2000, mod);
    await fitted(d, 'all the way out');
  }
  // a wheel's notch with Ctrl is not a leap
  const q = await spot(d); await wheel(d, q, -100, CTRL); assert.ok((await view(d)).times < 1.4, String((await view(d)).times));
  // as the drawing is put elsewhere and back by a resize, still as close
  const t0 = (await view(d)).times; await d.cdp('Emulation.setDeviceMetricsOverride', { width: 700, height: 900, deviceScaleFactor: 1, mobile: false }); await d.ev('await tick(200);'); near((await view(d)).times, t0, 0.02, 'resized');
  assert.ok((await d.ev<number>(`${ZOOM} return Math.abs(st.width / st.height - o4[2] / o4[3]);`)) < 0.01, 'the shape it has on the page');
}, { bars }));

const NUMBERED = `isodiag: 1\nscenes:\n  - id: s\n    title: t\n    badges: true\n    nodes:\n      - { id: a, asset: block }\n      - { id: b, asset: block, right-of: a, gap: 5 }\n      - { id: c, asset: block, below: b, gap: 5 }\n      - { id: f, asset: block, below: a, gap: 5 }\n    routes:\n      - { id: r1, from: a, to: b, kind: send }\n      - { id: r2, from: b, to: c, kind: send }\n      - { id: r3, from: c, to: f, kind: send }\n    steps:\n      - { id: s1, kind: send, heading: One, animate: [ r1 ] }\n      - { id: s2, kind: send, heading: Two, animate: [ r2 ] }\n      - { id: s3, kind: send, heading: Three, animate: [ r3 ] }\n`;
test('zoom: a drag moves it once it is closer, not off its edge, and is not a click; a click on a step\'s number still is; a double click fits', opts, page(`<isometric-diagram id="e" controls><script type="text/yaml">\n${NUMBERED}</script></isometric-diagram>`, async d => {
  await d.ev(OWN);
  // a step's number, pressed: at 1 and closer
  const badge = (n: number) => d.ev<{ x: number; y: number }>(`${ZOOM} const b = svg.querySelector('[data-badge="${n}"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };`);
  const beat = () => d.ev<number>(`${ZOOM} return tr.beat?.index ?? -1;`);
  await press(d, await badge(2), 'mousePressed'); await press(d, await badge(2), 'mouseReleased'); await d.ev('await tick(60);'); assert.equal(await beat(), 1, 'a click');
  await drag(d, await spot(d, 0.3, 0.3), await spot(d, 0.6, 0.6)); await fitted(d, 'fitted, a drag does nothing');
  const b1 = await badge(1); for (let i = 0; i < 3; i++) await wheel(d, b1, -100, META);
  await d.ev(`${ZOOM} tr.pause(); tr.seek(tr.timeline.beats[2].start); await tick(60);`);
  const from = await badge(1), was = await d.ev<number[]>(`${ZOOM} return at(${from.x}, ${from.y});`), to = { x: from.x + 24, y: from.y + 16 };
  let held: unknown; await drag(d, from, to, async () => { held = await d.ev(`${ZOOM} return [root.classList.contains('dragging'), getComputedStyle(svg).cursor];`); });
  assert.deepEqual(held, [true, 'grabbing']); assert.equal(await d.ev(`${ZOOM} return root.classList.contains('dragging');`), false);
  assert.equal(await beat(), 2, 'a drag that began on a number isn\'t a click on it');
  const is = await d.ev<number[]>(`${ZOOM} return at(${to.x}, ${to.y});`); near(is[0], was[0], 2, 'it goes with the pointer'); near(is[1], was[1], 2, 'it goes with the pointer');
  const now = await badge(1); await press(d, now, 'mousePressed'); await press(d, { x: now.x + 2, y: now.y + 1 }, 'mouseMoved'); await press(d, now, 'mouseReleased'); await d.ev('await tick(60);'); assert.equal(await beat(), 0, 'closer, a click is one, and one that moved 2 px');
  // to the edge and no further
  for (let i = 0; i < 9; i++) await drag(d, await spot(d, 0.1, 0.15), await spot(d, 0.95, 0.95));
  const e = await d.ev<number[][]>(`${ZOOM} return [o4, v4];`); near(e[1][0], e[0][0], 1, 'its left edge'); near(e[1][1], e[0][1], 1, 'its top');
  const p = await spot(d, 0.3, 0.8); for (const n of [1, 2]) { await press(d, p, 'mousePressed', n); await press(d, p, 'mouseReleased', n); } await d.ev('await tick(60);'); await fitted(d, 'a double click');
  for (const n of [1, 2]) { await press(d, p, 'mousePressed', n); await press(d, p, 'mouseReleased', n); } await d.ev('await tick(60);'); await fitted(d, 'and fitted, nothing');
  // the right button, and a drag with the buttons over it, are not drags
  for (let i = 0; i < 3; i++) await wheel(d, p, -100, META);
  const vb = (await view(d)).vb, z = await d.ev<{ x: number; y: number }>(`${ZOOM} const b = r.querySelector('.z-fit').getBoundingClientRect(); return { x: b.left + 4, y: b.top + 18 };`); await drag(d, z, { x: z.x - 200, y: z.y + 200 }); assert.equal((await view(d)).vb, vb);
}));

test('zoom: its buttons and keys; the arrows still step; with Shift they move it; the focus is never lost; ⌘ + is the page\'s', opts, page(LONG.replace('<isometric-diagram id="e"', '<isometric-diagram id="e" controls'), async d => {
  await tallPage(d);
  assert.deepEqual(await d.ev(`${ZOOM} return [r.querySelector('.iso-zoom').getAttribute('role'), ...[...r.querySelectorAll('.iso-zoom button')].map(b => b.getAttribute('aria-label'))];`), ['group', 'Zoom out', 'Zoom in', 'Fit']);
  await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 990, y: 890 });
  const seen = () => d.ev<string>(`${ZOOM} return getComputedStyle(r.querySelector('.iso-zoom')).opacity;`);
  assert.equal(await d.ev(`${FULL} return matchMedia('(hover: none)').matches;`), false);
  if (await d.ev(`${FULL} return !el.matches(':hover');`)) assert.equal(await seen(), '0', 'not seen until it is pointed at');
  await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await spot(d) }); assert.equal(await seen(), '1', 'pointed at');
  await click(d, `r.querySelector('.z-in')`); near((await view(d)).times, 1.25, 0.02, '+'); await click(d, `r.querySelector('.z-in')`); near((await view(d)).times, 1.5625, 0.02, '+ again');
  await click(d, `r.querySelector('.z-out')`); near((await view(d)).times, 1.25, 0.02, '−');
  await click(d, `r.querySelector('.z-fit')`); await fitted(d, 'Fit');
  const focus = () => d.ev<string>(`${ZOOM} const a = r.activeElement; return a === root ? 'the drawing' : a?.className ?? 'lost';`);
  // by keyboard on the buttons: where a button goes or can do no more, the focus is the drawing's
  await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 }); assert.equal(await d.ev(`${ZOOM} return root.matches(':hover');`), false);
  await d.ev(`${ZOOM} r.querySelector('.z-in').focus();`); assert.equal(await seen(), '1', 'by keyboard');
  await d.ev(`${ZOOM} for (let i = 0; i < 4; i++) r.querySelector('.z-in').click(); await tick(20);`); assert.match(await focus(), /z-in/, 'it stays');
  await d.ev(`${ZOOM} for (let i = 0; i < 12; i++) r.querySelector('.z-in').click(); await tick(20);`); assert.equal((await view(d)).in, false); assert.equal(await focus(), 'the drawing', 'at the most');
  await d.ev(`${ZOOM} r.querySelector('.z-fit').focus(); r.querySelector('.z-fit').click(); await tick(20);`); assert.equal(await focus(), 'the drawing', 'fitted'); await fitted(d, 'fitted');
  await d.ev(`${ZOOM} r.querySelector('.z-in').click(); r.querySelector('.z-out').focus(); r.querySelector('.z-out').click(); await tick(20);`); assert.equal(await focus(), 'the drawing', 'all the way out');
  await d.ev(`${ZOOM} root.focus();`);
  for (const [k, t] of [['+', 1.25], ['=', 1.5625], ['-', 1.25], ['_', 1]] as const) { await typed(d, k, k === '+' || k === '_' ? 8 : 0); near((await view(d)).times, t, 0.02, k); }
  await typed(d, '+'); await typed(d, '+'); const a = await d.ev<{ v: number[]; i: number }>(`${ZOOM} return { v: v4, i: tr.beat?.index ?? -1 };`);
  await typed(d, 'ArrowRight', 8); const b = await d.ev<{ v: number[]; i: number }>(`${ZOOM} return { v: v4, i: tr.beat?.index ?? -1 };`); assert.ok(b.v[0] > a.v[0] + 5 && b.v[1] === a.v[1] && b.i === a.i, 'Shift and the right arrow: further right');
  for (const k of ['ArrowLeft', 'ArrowLeft']) await typed(d, k, 8); assert.ok((await d.ev<number>(`${ZOOM} return v4[0];`)) < a.v[0]);
  await typed(d, 'ArrowDown', 8); assert.ok((await d.ev<number>(`${ZOOM} return v4[1];`)) > a.v[1]); await typed(d, 'ArrowUp', 8); await typed(d, 'ArrowUp', 8); assert.ok((await d.ev<number>(`${ZOOM} return v4[1];`)) < a.v[1]);
  const t = await d.ev<number>(`${ZOOM} tr.pause(); return tr.beat?.index ?? -1;`); await typed(d, 'ArrowRight'); await d.until(`(document.querySelector('isometric-diagram').transport.beat?.index ?? -1) === ${t + 1}`, 'the arrow alone steps');
  const z = (await view(d)).times; for (const mod of [META, CTRL]) { await d.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: '-', modifiers: mod }); await d.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: '-', modifiers: mod }); } near((await view(d)).times, z, 1e-9, 'with ⌘ or Ctrl the keys are the browser\'s');
  // the scrubber keeps its own keys
  await d.ev(`${ZOOM} r.querySelector('.iso-play-bar').focus();`); await typed(d, '0'); near((await view(d)).times, z, 1e-9, 'on the scrubber');
  await d.ev(`${ZOOM} root.focus();`); await typed(d, '0'); await fitted(d, '0');
}));

test('zoom by touch: on the page two fingers zoom and move it and one scrolls the page; enlarged and closer, one moves it', opts, page(LONG, async d => {
  await d.cdp('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 2, mobile: true }); await d.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await tallPage(d); await d.ev(`window.__m = []; addEventListener('touchmove', e => __m.push([e.touches.length, e.defaultPrevented]), { passive: true }); window.__s2 = []; addEventListener('touchstart', e => __s2.push([e.touches.length, e.defaultPrevented]), { passive: true });`);
  const which = () => d.ev<string[]>(`${ZOOM} return [...r.querySelectorAll('.iso-zoom button')].filter(b => b.getClientRects().length).map(b => b.className.split(' ').pop());`);
  assert.deepEqual(await which(), [], 'no buttons over a phone\'s drawing until it is closer');
  const c = await spot(d), pinch = async (from: number, to: number, dx = 0, dy = 0) => { await touch(d, 'touchStart', [[c.x - from, c.y], [c.x + from, c.y]]); for (let i = 1; i <= 4; i++) { const k = from + (to - from) * i / 4; await touch(d, 'touchMove', [[c.x - k + dx * i / 4, c.y + dy * i / 4], [c.x + k + dx * i / 4, c.y + dy * i / 4]]); } await touch(d, 'touchEnd', []); };
  const was = await d.ev<number[]>(`${ZOOM} return at(${c.x}, ${c.y});`);
  await pinch(30, 75); const v = await view(d); near(v.times, 2.5, 0.1, 'the fingers apart'); assert.equal(await d.ev('return scrollY;'), 0); assert.ok((await d.ev<[number, boolean][]>('return __m;')).every(([n, p]) => n === 2 && p), 'the page\'s own pinch is not what happens');
  const is = await d.ev<number[]>(`${ZOOM} return at(${c.x}, ${c.y});`); near(is[0], was[0], 3); near(is[1], was[1], 3);
  assert.deepEqual(await d.ev('return __s2.filter(x => x[0] === 2);'), [[2, true]], 'from where it begins'); assert.equal(await d.ev('return visualViewport.scale;'), 1, 'the page is not zoomed'); assert.deepEqual(await which(), ['z-fit']);
  // two fingers together move it, and what is between them goes along
  const a = await d.ev<number[]>(`${ZOOM} return at(${c.x}, ${c.y});`); await pinch(40, 40, 30, 12); const b = await d.ev<number[]>(`${ZOOM} return at(${c.x + 30}, ${c.y + 12});`); near(b[0], a[0], 3); near(b[1], a[1], 3);
  // one finger: the page's, closer or not
  const vb = (await view(d)).vb; await d.ev('__m.length = 0;'); await touch(d, 'touchStart', [[c.x, c.y]]); for (let i = 1; i <= 6; i++) await touch(d, 'touchMove', [[c.x, c.y - 12 * i]]); await touch(d, 'touchEnd', []);
  assert.equal((await view(d)).vb, vb); assert.ok((await d.ev<[number, boolean][]>('return __m;')).every(([, p]) => !p)); await d.until('scrollY > 10', 'the page scrolls');
  await d.ev('scrollTo({ top: 0, behavior: "instant" }); await tick(400); scrollTo(0, 0); await tick(100);');
  // a tap on Fit
  const f = await d.ev<{ x: number; y: number }>(`${ZOOM} const b = r.querySelector('.z-fit').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };`); await touch(d, 'touchStart', [[f.x, f.y]]); await touch(d, 'touchEnd', []); await d.ev('await tick(400);'); await fitted(d, 'a tap on Fit');
  // enlarged
  await d.ev(`${FULL} el.expand(); await tick(200);`); assert.deepEqual(await which(), ['z-out', 'z-in']);
  const e = await spot(d), one = async (dx: number, dy: number) => { await touch(d, 'touchStart', [[e.x, e.y]]); for (let i = 1; i <= 4; i++) await touch(d, 'touchMove', [[e.x + dx * i / 4, e.y + dy * i / 4]]); await touch(d, 'touchEnd', []); };
  await one(40, 30); await fitted(d, 'fitted, one finger moves nothing');
  await touch(d, 'touchStart', [[e.x - 30, e.y], [e.x + 30, e.y]]); for (let i = 1; i <= 4; i++) await touch(d, 'touchMove', [[e.x - 30 - 30 * i, e.y], [e.x + 30 + 30 * i, e.y]]);
  near((await view(d)).times, 5, 0.3); await touch(d, 'touchEnd', []);
  // one of two fingers is lifted: the other goes on, with no jump (made by hand: the tools lift them all)
  await d.ev(`${ZOOM} window.__f = (type, xs) => { const pts = xs.map((x, identifier) => new Touch({ identifier, target: svg, clientX: x, clientY: ${e.y} })); svg.dispatchEvent(new TouchEvent(type, { touches: pts, changedTouches: pts, targetTouches: pts, bubbles: true, cancelable: true, composed: true })); }; __f('touchstart', [${e.x - 50}, ${e.x + 50}]); __f('touchmove', [${e.x - 40}, ${e.x + 50}]); await tick(30);`);
  const j = await view(d), h = await d.ev<number[]>(`${ZOOM} return at(${e.x - 40}, ${e.y});`); await d.ev(`__f('touchend', [${e.x - 40}]); __f('touchmove', [${e.x - 30}]); await tick(30);`);
  near((await view(d)).times, j.times, 0.02, 'lifted'); const h2 = await d.ev<number[]>(`${ZOOM} return at(${e.x - 30}, ${e.y});`); near(h2[0], h[0], 2, 'no jump'); near(h2[1], h[1], 2, 'no jump'); await d.ev(`__f('touchend', []);`);
  const a2 = await d.ev<number[]>(`${ZOOM} return at(${e.x}, ${e.y});`); await one(-30, 0); const b2 = await d.ev<number[]>(`${ZOOM} return at(${e.x - 30}, ${e.y});`); near(b2[0], a2[0], 3, 'one finger moves it'); near(b2[1], a2[1], 3);
  const t = (await view(d)).times; await d.ev(`${FULL} el.collapse(); await tick(200);`); near((await view(d)).times, t, 0.02, 'back on the page it is as close');
}));

test('zoom enlarged: the wheel alone zooms, the page behind stays; kept from the page to it and back, and over a document\'s camera; Esc closes', opts, page(LONG, async d => {
  await tallPage(d);
  const p = await spot(d); for (let i = 0; i < 4; i++) await wheel(d, p, -100, META);
  const t = (await view(d)).times, mid = () => d.ev<number[]>(`${ZOOM} return [v4[0] + v4[2] / 2, v4[1] + v4[3] / 2];`), m = await mid(), rest = await d.ev<number[]>('return [scrollY, document.documentElement.scrollHeight];');
  await d.ev(`${FULL} el.expand(); await tick(250);`); near((await view(d)).times, t, 0.02, 'as close'); const m2 = await mid(); near(m2[0], m[0], 2); near(m2[1], m[1], 2);
  assert.equal(await d.ev(`${ZOOM} return getComputedStyle(r.querySelector('.iso-zoom')).opacity;`), '1', 'its buttons always show there');
  const q = await spot(d); await wheel(d, q, -100); assert.ok((await view(d)).times > t * 1.2, 'the wheel alone'); await wheel(d, q, -100, META); for (let i = 0; i < 20; i++) await wheel(d, q, 200); await fitted(d, 'out'); assert.deepEqual(await d.ev('return [scrollY, document.documentElement.scrollHeight];'), rest);
  assert.equal(await d.ev(`${FULL} return getComputedStyle(r.querySelector('.iso-zoom-hint')).visibility;`), 'hidden');
  // the window made another shape while it is enlarged: as close, the stage filled, still on the drawing; at its edge too
  await d.ev(`${FULL} el.setAttribute('ambient', 'off'); tr.pause(); await tick(40);`);
  for (let i = 0; i < 4; i++) await wheel(d, q, -100); for (let i = 0; i < 4; i++) await drag(d, await spot(d, 0.2, 0.5), await spot(d, 0.95, 0.5));
  const edge = async (what: string) => { const g = await d.ev<{ times: number; shape: number; over: number }>(`${ZOOM} const k = Math.min(st.width / v4[2], st.height / v4[3]); return { times, shape: v4[2] / v4[3] - st.width / st.height, over: Math.max(o4[2] * k > st.width ? o4[0] - v4[0] : 0, o4[2] * k > st.width ? v4[0] + v4[2] - o4[0] - o4[2] : 0, o4[3] * k > st.height ? o4[1] - v4[1] : 0, o4[3] * k > st.height ? v4[1] + v4[3] - o4[1] - o4[3] : 0) }; `); near(g.shape, 0, 0.02, `${what}: the stage filled`); assert.ok(g.over < 1, `${what}: ${g.over} past its edge`); return g.times; };
  const w0 = await edge('at the edge'); for (const [w, h2] of [[500, 900], [1300, 500], [1000, 900]] as const) { await d.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h2, deviceScaleFactor: 1, mobile: false }); await d.ev('await tick(200);'); near(await edge(`${w} × ${h2}`), w0, 0.02, 'as close'); }
  await d.ev(`${ZOOM} r.querySelector('.z-fit').click(); await tick(40);`);
  for (let i = 0; i < 3; i++) await wheel(d, q, -100); const t2 = (await view(d)).times; await key(d, 'Escape', 27); await d.until(`!document.querySelector('isometric-diagram').expanded`, 'Esc'); await d.ev('await tick(150);'); near((await view(d)).times, t2, 0.02, 'back');
  // a document's camera: as close on top of where it looks, and gone with Fit
  await d.ev(`${FULL} el.motion = { isomotion: 1, series: [{ sequence: { name: 'x', duration: 2000, children: [{ camera: { focus: [0, 0, 300, 200] }, duration: 500 }] } }, { sequence: { name: 'y', duration: 1000 } }] }; await tick(200);`);
  const cams = await d.ev<{ free: number[]; closer: number[] }>(`${ZOOM} tr.pause(); tr.seek(900); await tick(40); const g = () => svg2().getAttribute('viewBox').split(' ').map(Number), svg2 = () => r.querySelector('.iso-play-stage svg'); const closer = g(); r.querySelector('.z-fit').click(); await tick(40); return { closer, free: g() };`);
  assert.ok(Math.abs(cams.free[2] - (await d.ev<number>(`${ZOOM} return o4[2];`))) > 50, 'the camera looks somewhere');
  assert.ok(cams.closer[2] < cams.free[2] / 1.2, `${cams.closer} on ${cams.free}`); assert.ok(cams.closer[0] >= cams.free[0] - 1 && cams.closer[0] + cams.closer[2] <= cams.free[0] + cams.free[2] + 1);
  // and over the camera's end the drawing's own view is back
  await d.ev(`${ZOOM} tr.seek(tr.duration); await tick(40);`); assert.equal(await d.ev(`${ZOOM} return vb === own;`), await d.ev(`${ZOOM} return !tr.state().camera;`));
}));

// Safari's trackpad pinch, as it says it (there is none in Chrome): its events, made by hand
const PINCH = `for (const [type, scale] of [['gesturestart', 1], ['gesturechange', 1.5], ['gesturechange', 2], ['gestureend', 2]]) { const e = new Event(type, { bubbles: true, cancelable: true, composed: true }); Object.assign(e, { scale, clientX: st.left + st.width * 0.6, clientY: st.top + st.height * 0.4 }); svg.dispatchEvent(e); window.__g = (window.__g ?? []).concat(e.defaultPrevented); }`;
test('zoom: Safari\'s own pinch events zoom about the pointer, once; a host that freezes a player puts it back', opts, page(LONG, async d => {
  await tallPage(d); const p = await spot(d, 0.6, 0.4), a = await d.ev<number[]>(`${ZOOM} return at(st.left + st.width * 0.6, st.top + st.height * 0.4);`);
  await d.ev(`${ZOOM} ${PINCH} await tick(40);`); near((await view(d)).times, 2, 0.01); const b = await d.ev<number[]>(`${ZOOM} return at(st.left + st.width * 0.6, st.top + st.height * 0.4);`); near(b[0], a[0], 1, `at ${p.x}`); near(b[1], a[1], 1);
  assert.deepEqual(await d.ev('return __g.slice(0, 3);'), [true, true, true], 'not the page\'s pinch');
  await d.ev(`${ZOOM} ${PINCH} await tick(40);`); near((await view(d)).times, 4, 0.02, 'again, from where it is');
  // mountPlayer: no zoom unless it is asked for; frozen, it is the moment as drawn, and it stays so
  assert.deepEqual(await d.ev(`${module} const el = document.querySelector('isometric-diagram'), out = []; for (const zoom of [undefined, true]) { const h = document.createElement('div'), svgText = el.shadowRoot.querySelector('.iso-play-stage svg').cloneNode(true); svgText.setAttribute('viewBox', __own); document.body.prepend(h); const p = M.mountPlayer(h, { scene: { id: 'x', rendered: { svg: new XMLSerializer().serializeToString(svgText), viewBox: __own.split(' ').map(Number) } }, controls: false, zoom }); const vb = () => p.root.querySelector('svg').getAttribute('viewBox'); out.push(p.root.querySelectorAll('.iso-zoom').length); p.root.querySelector('.z-in')?.click(); out.push(vb() === __own); p.freeze(0); out.push(vb() === __own); p.dispose(); h.remove(); } return out;`), [0, true, true, 1, false, true]);
}));

test('zoom: kept when it is drawn again (mode, marks), not for another drawing; off with zoom="off"; none on a #still; with Motion off it zooms; printed, no buttons', opts, page(LONG, async d => {
  await tallPage(d);
  const p = await spot(d); for (let i = 0; i < 3; i++) await wheel(d, p, -100, META);
  const v = await view(d);
  await d.ev(`${FULL} el.setAttribute('mode', 'dark'); await tick(150); el.setAttribute('mode', 'light'); await tick(150);`); assert.equal((await view(d)).vb, v.vb, 'mode');
  await d.ev(`${module} ${MARKS} M.registerMarks(marks); await tick(150);`); assert.equal((await view(d)).vb, v.vb, 'marks');
  await d.ev(`${FULL} tr.seek(9000); await tick(60);`); assert.equal((await view(d)).vb, v.vb, 'as it plays');
  await d.ev(`${FULL} el.motion = undefined; el.source = ${JSON.stringify(MOVING.replace(/id: build\b/, 'id: other'))}; await tick(250);`); await fitted(d, 'another drawing');
  for (let i = 0; i < 3; i++) await wheel(d, p, -100, META);
  await d.ev(`${FULL} el.source = ${JSON.stringify(MOVING)}; await tick(250);`); await fitted(d, 'and back');
  // off: nothing of it, and the wheel with ⌘ or Ctrl is the page's
  await d.ev(`${FULL} el.setAttribute('zoom', 'off'); await tick(200);`);
  const none = () => d.ev<unknown[]>(`${ZOOM} return [r.querySelectorAll('.iso-zoom, .iso-zoom-hint').length, root.hasAttribute('tabindex'), vb === own];`);
  assert.deepEqual(await none(), [0, false, true]); await d.ev('__w.length = 0; addEventListener("wheel", e => e.preventDefault(), { passive: false });'); await wheel(d, p, -100, META); await wheel(d, p, -100, CTRL); assert.deepEqual(await d.ev('return __w;'), [false, false], 'not the player\'s'); assert.deepEqual(await none(), [0, false, true]);
  await d.ev(`${FULL} el.expand(); await tick(150);`); await wheel(d, p, -100); assert.deepEqual(await none(), [0, false, true], 'enlarged too'); await d.ev(`${FULL} el.collapse(); el.removeAttribute('zoom'); await tick(200);`); await fitted(d, 'on again'); for (let i = 0; i < 3; i++) await wheel(d, p, -100, META); assert.ok((await view(d)).times > 1.5);
  await d.cdp('Emulation.setEmulatedMedia', { media: 'print' }); assert.equal(await d.ev(`${ZOOM} return r.querySelector('.iso-zoom').getClientRects().length;`), 0, 'printed'); await d.cdp('Emulation.setEmulatedMedia', { media: '' });
  // a reader who asked for less motion, with Motion off: it zooms, at once, and plays nothing
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await d.ev(`${FULL} el.setAttribute('controls', ''); await tick(250); r.querySelector('.still').click(); await tick(60);`); await d.ev('__w.length = 0;');
  await wheel(d, await spot(d), -100, META); assert.ok((await view(d)).times > 1.2); assert.deepEqual(await d.ev(`${FULL} return [tr.playing, tr.time === tr.duration, r.querySelector('.still').getAttribute('aria-pressed')];`), [false, true, 'true']);
  // a picture
  await d.ev(`${FULL} el.setAttribute('links', ''); location.hash = '#step=2&still'; const q = el.parentNode; el.remove(); q.prepend(el); await tick(250); ${OWN}`);
  assert.equal(await d.ev(`${ZOOM} return r.querySelector('.iso-zoom').getClientRects().length;`), 0); await d.ev('__w.length = 0;'); await wheel(d, await spot(d), -100, META); assert.equal(await d.ev('return __w[0];'), false, 'the wheel is the page\'s'); await d.ev(`${ZOOM} window.__k = []; addEventListener('keydown', e => __k.push(e.defaultPrevented)); root.focus(); ${PINCH}`); await typed(d, '+'); assert.deepEqual(await d.ev('return __k;'), [false], 'and the key'); assert.equal(await d.ev(`${ZOOM} return vb === own && !root.classList.contains('closer');`), true, 'a #still stands');
}));

for (const [w, h2, mobile] of [[320, 640, true], [400, 800, true], [760, 380, true], [1000, 900, false]] as const) test(`zoom: its buttons clear of Enlarge, within the drawing, big enough: ${w} × ${h2}`, opts, page(LONG, async d => {
  await d.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h2, deviceScaleFactor: 1, mobile }); if (mobile) await d.cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  await tallPage(d); await d.ev(`${ZOOM} tr.seek(40000); el.setAttribute('mode', 'light'); await tick(150); root.focus();`); for (let i = 0; i < 4; i++) await typed(d, '+');
  for (const where of ['page', 'full'] as const) {
    if (where === 'full') await d.ev(`${FULL} el.expand(); await tick(200);`);
    if (!mobile) await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await spot(d) });
    const bad = await d.ev<string[]>(`${ZOOM} const out = [], s = r.querySelector('.iso-play-stage').getBoundingClientRect(), bs = [...r.querySelectorAll('.iso-zoom button')].filter(b => b.getClientRects().length), other = [btn, r.querySelector('.iso-full-close')].filter(b => b && b.getClientRects().length && (!el.expanded || b !== btn));
      const rs = bs.map(b => b.getBoundingClientRect()); if (rs.length !== ${mobile ? (`${where === 'full' ? 3 : 1}`) : 3}) out.push(rs.length + ' buttons'); rs.forEach((a, i) => { if (a.width < 36 || a.height < 36) out.push('small'); if (a.left < s.left || a.right > s.right || a.top < s.top || a.bottom > Math.min(H, s.bottom)) out.push('outside'); for (const b of [...rs.slice(i + 1), ...other.map(x => x.getBoundingClientRect())]) if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push('over another'); if (!bs[i].matches(':disabled') && !bs[i].contains(r.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2))) out.push('covered'); });
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('scrolls sideways'); return out;`);
    assert.deepEqual(bad, [], where);
    if (process.env.PLAYER_SHOTS) (await import('node:fs')).writeFileSync(`${process.env.PLAYER_SHOTS}/zoom-${where}-${w}.png`, Buffer.from((await d.cdp('Page.captureScreenshot', { format: 'png' })).data!, 'base64'));
  }
}));

const ANTS = (ants: string) => `isodiag: 1\nscenes:\n  - id: s\n    title: t\n${ants}    nodes:\n      - { id: a, asset: block }\n      - { id: b, asset: block, right-of: a, gap: 3 }\n      - { id: c, asset: block, right-of: b, gap: 3 }\n    routes:\n      - { id: r1, from: a, to: b, kind: send }\n      - { id: r2, from: b, to: c, kind: send }\n`;
const el2 = (id: string, yaml: string, at = '') => `<isometric-diagram id="${id}" ${at} style="display:block;width:300px"><script type="text/yaml">\n${yaml}</script></isometric-diagram>`;
test('a file\'s own ants march with no motion and no controls; only those it asks for; ambient="off", Motion off, respect, off the page: they stand', opts, page([el2('all', ANTS('    ants: true\n')), el2('some', ANTS('    ants: [r2]\n')), el2('none', ANTS('')), el2('off', ANTS('    ants: true\n'), 'ambient="off"'), el2('resp', ANTS('    ants: true\n'), 'reduced-motion="respect"')].join(''), async d => {
  const offs = (id: string) => d.ev<(string | null)[]>(`const r = document.querySelector('#${id}').shadowRoot; return ['r1', 'r2'].map(k => { const p = r.querySelector('[data-route="' + k + '"][data-part=line]') ?? r.querySelector('[data-id="' + k + '"]'); const e = p.matches('path') ? p : p.querySelector('path'); return e.style.strokeDashoffset || null; });`);
  const marches = async (id: string) => { const a = await offs(id); let m = [false, false]; for (let i = 0; i < 12 && !m.every(Boolean); i++) { await d.ev('await tick(60);'); const b = await offs(id); m = m.map((x, k) => x || a[k] !== b[k]); } return m; };
  for (const motion of ['no-preference', 'reduce']) {
    await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
    await d.ev(`for (const el of [...document.querySelectorAll('isometric-diagram')]) el.replaceWith(el.cloneNode(true)); scrollTo(0, 0); await tick(300);`);
    const see = (id: string) => d.ev(`document.querySelector('#${id}').scrollIntoView({ block: 'center' }); await tick(250);`);
    await see('all'); assert.deepEqual(await marches('all'), [true, true], motion); await see('some'); assert.deepEqual(await marches('some'), [false, true], motion); await see('none'); assert.deepEqual(await marches('none'), [false, false]); await see('off'); assert.deepEqual(await marches('off'), [false, false], 'ambient="off"');
    await see('resp'); assert.deepEqual(await marches('resp'), motion === 'reduce' ? [false, false] : [true, true], `${motion}: respect`);
    // Motion off, for a reader who asked for less: there with nothing else to play, and it stops them
    await see('all'); const still = await d.ev<boolean>(`const b = document.querySelector('#all').shadowRoot.querySelector('.still'); return !!b && b.getClientRects().length > 0;`); assert.equal(still, motion === 'reduce');
    if (still) { await d.ev(`document.querySelector('#all').shadowRoot.querySelector('.still').click(); await tick(60);`); assert.deepEqual(await marches('all'), [false, false], 'Motion off'); await d.ev(`document.querySelector('#all').shadowRoot.querySelector('.still').click(); await tick(60);`); assert.deepEqual(await marches('all'), [true, true], 'and on again'); }
    // the page turns them off and on as they go, and draws again
    await d.ev(`document.querySelector('#all').setAttribute('ambient', 'off');`); assert.deepEqual(await marches('all'), [false, false]); await d.ev(`document.querySelector('#all').removeAttribute('ambient');`); assert.deepEqual(await marches('all'), [true, true]);
    await d.ev(`document.querySelector('#all').setAttribute('mode', 'dark'); await tick(150);`); assert.deepEqual(await marches('all'), [true, true], 'dark');
    assert.deepEqual(await d.ev(`const t = document.querySelector('#all').transport; return [t.duration, t.timeline.beats.length, t.playing];`), [0, 0, false]);
  }
  // with controls: the ambient switch, and nothing that plays
  await d.ev(`const el = document.querySelector('#some'); el.setAttribute('controls', ''); await tick(250); el.scrollIntoView({ block: 'center' }); await tick(200);`);
  assert.deepEqual(await d.ev(`return [...document.querySelector('#some').shadowRoot.querySelectorAll('.iso-play-row .iso-play-btn, .iso-play-row input')].filter(b => b.getClientRects().length && !b.classList.contains('still')).map(b => b.className.split(' ').pop());`), ['ambient']);
  await d.ev(`document.querySelector('#some').shadowRoot.querySelector('.ambient').click();`); assert.deepEqual(await marches('some'), [false, false]);
}));

test('autoplay="visible" plays once: at its end a scroll, away and back, Enlarge and a redraw leave it there; Play begins again; one that loops goes on', opts, page(`<isometric-diagram id="e" controls autoplay="visible" rate="20"><script type="text/yaml">\n${MOVING}</script></isometric-diagram><div style="height:3000px" id="long"></div>`, async d => {
  await d.ev(`document.querySelector('#long').style.setProperty('height', '3000px'); window.__n = 0; document.querySelector('isometric-diagram').addEventListener('play', () => __n++); scrollTo(0, 0);`);
  await d.until('(t => !t.playing && t.time > 0 && t.time === t.duration)(document.querySelector("isometric-diagram").transport)', 'to its end');
  const n = await d.ev<number>('return __n;');
  // what shows: the pieces that aren't hidden
  const shown = () => d.ev<number>(`${FULL} return [...r.querySelectorAll('.iso-play-stage svg [data-item]')].filter(e => { for (let x = e; x && x.localName !== 'svg'; x = x.parentElement) if (x.getAttribute('opacity') === '0' || x.style.opacity === '0') return false; return true; }).length;`), all = await shown();
  assert.ok(all > 20, `${all} pieces`);
  for (const y of [60, 200, 330, 450, 2500, 400, 200, 0]) await d.ev(`scrollTo(0, ${y}); await tick(120);`);
  await d.ev(`${FULL} el.expand(); await tick(150); el.collapse(); await tick(150); el.setAttribute('mode', 'dark'); await tick(150);`);
  assert.deepEqual(await d.ev(`${FULL} return [__n, tr.playing, tr.time === tr.duration];`), [n, false, true]);
  assert.equal(await shown(), all, 'all of it still');
  await d.ev(`${FULL} r.querySelector('.play').click(); await tick(60);`); assert.deepEqual(await d.ev(`${FULL} return [__n, tr.playing, tr.time < tr.duration];`), [n + 1, true, true], 'Play');
  await d.ev(`${FULL} tr.seek(tr.duration); await tick(60); r.querySelector('.again').click(); await tick(60); __n = 0; tr.pause(); tr.seek(tr.duration); tr.play(); await tick(60);`); assert.deepEqual(await d.ev(`${FULL} return [__n, tr.playing, tr.time < tr.duration];`), [1, true, true], 'the page\'s own play()');
  // stopped part way by leaving, it goes on from there; looping, it has no end
  await d.ev(`${FULL} tr.pause(); el.setAttribute('rate', '1'); tr.seek(5000); el.remove(); await tick(60); document.body.prepend(el); await tick(60);`);
  await d.until('document.querySelector("isometric-diagram").transport?.playing', 'put back, it begins'); await d.ev('scrollTo(0, 2500); await tick(300);'); assert.equal(await d.ev(`${FULL} return tr.playing;`), false, 'away');
  const at = await d.ev<number>(`${FULL} return tr.time;`); await d.ev('scrollTo(0, 0);'); await d.until('document.querySelector("isometric-diagram").transport.playing', 'back'); assert.ok(await d.ev<number>(`${FULL} return tr.time;`) >= at, 'on from there');
  await d.ev(`${FULL} el.setAttribute('loop', ''); tr.seek(tr.duration - 100);`); await d.until('(t => t.playing && t.time > 0 && t.time < 5000)(document.querySelector("isometric-diagram").transport)', 'loops');
  // a reader who asked for less motion: Motion off and on begins it again, as before
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await d.ev(`${FULL} el.removeAttribute('loop'); el.setAttribute('rate', '20'); const p = el.parentNode; el.remove(); await tick(60); p.prepend(el); await tick(60); scrollTo(0, 0);`); await d.until('(t => !!t && !t.playing && t.time > 0 && t.time === t.duration)(document.querySelector("isometric-diagram").transport)', 'to its end again');
  await d.ev(`${FULL} el.setAttribute('rate', '1'); r.querySelector('.still').click(); await tick(60); r.querySelector('.still').click();`); await d.until('(t => t.playing && t.time > 0 && t.time < 5000)(document.querySelector("isometric-diagram").transport)', 'Motion off, and on again');
}));

// ---------- 0.40.0: a stack in the element, opened ----------
// A host's group drawn in the element: el.stack and opening/open. What renderStackSvg draws (each floor's name, the badges,
// the rings and glyphs), fitted when it opens; zoomed and moved by the reader, no station is under another floor's slab and
// every letter in view is on top (asked of Chrome, in the element's own shadow root); a double click fits; enlarged, it is all there.
const FOUR_FLOORS = (() => { const m = JSON.parse(read('test/fixtures/stack/four-floors.stack.json')); m.floors[1].problems = 2; return m; })();
const COUNTED = { lettering: '[data-lettering]', glyphs: '[data-glyph]', rings: '[data-ring]', badges: '.st-problems' };
const COVER = `const floors = ${JSON.stringify([...FOUR_FLOORS.floors.map((f: { id: string }) => f.id), `${FOUR_FLOORS.id}-roof`])};
  const ids = ${JSON.stringify(FOUR_FLOORS.floors.flatMap((f: { manager: { id: string }; members: { id: string }[] }) => [f.manager, ...f.members].map(x => x.id)))};
  const res = { stations: 0, points: 0, covered: [], letters: 0, hidden: [] }, inside = (x, y) => x > st.left + 1 && x < st.right - 1 && y > st.top + 1 && y < st.bottom - 1;
  const floorOf = e => { const g = e.closest('[class*="st-f"]'); const k = g && /\\bst-f(\\d+)\\b/.exec(g.getAttribute('class')); return k ? Number(k[1]) : -1; };
  for (const id of ids) {
    const parts = [...svg.querySelectorAll('[data-item="' + id + '"][data-part="block"], [data-item="' + id + '-plinth"][data-part="block"]')];
    if (!parts.length) continue;
    const k = floorOf(parts[0]); let seen = false;
    for (const part of parts) {
      const b = part.getBoundingClientRect();
      for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
        const x = b.left + b.width * i / 8, y = b.top + b.height * j / 8;
        if (!inside(x, y)) continue;
        const stack = r.elementsFromPoint(x, y), mine = stack.findIndex(e => part.contains(e));
        if (mine < 0) continue; res.points++; seen = true;
        const over = stack.slice(0, mine).find(e => { const it = e.closest('[data-item]'); return it && floors.includes(it.getAttribute('data-item')) && floors.indexOf(it.getAttribute('data-item')) !== k; });
        if (over) res.covered.push(id + ' under ' + over.closest('[data-item]').getAttribute('data-item'));
      }
    }
    if (seen) res.stations++;
  }
  for (const t of svg.querySelectorAll('[data-lettering] text')) {
    const m = t.getScreenCTM();
    for (let i = 0; i < t.getNumberOfChars(); i++) {
      if (!t.textContent[i].trim()) continue;
      const e = t.getExtentOfChar(i), p = new DOMPoint(e.x + e.width / 2, e.y + e.height * 0.6).matrixTransform(m);
      if (!inside(p.x, p.y)) continue;
      res.letters++;
      const top = r.elementFromPoint(p.x, p.y);
      if (top !== t) res.hidden.push(t.closest('[data-lettering]').getAttribute('data-lettering') + '[' + i + '] under ' + (top ? top.outerHTML.slice(0, 80) : 'nothing'));
    }
  }
  return res;`;
test('a stack in the element (0.40.0): opened all and drawers as the still draws it, fitted; zoomed and moved, nothing covered; a double click fits; enlarged', opts, async () => {
  const { renderStackSvg } = await import('../src/iso-systems/stack/index.ts');
  const THEME = read('themes/default.yaml');
  for (const opening of ['all', 'drawers'] as const) {
    const still = renderStackSvg(FOUR_FLOORS, { theme: THEME, opening, open: true, mode: 'light' });
    const want = Object.fromEntries(Object.entries(COUNTED).map(([k, sel]) => [k, (still.match(new RegExp(sel.startsWith('.') ? `class="${sel.slice(1)}"` : `${sel.slice(1, -1)}="`, 'g')) ?? []).length]));
    assert.deepEqual([want.lettering, want.badges], [4, 1], 'the still: four names, one badge');
    assert.ok(want.glyphs > 0 && want.rings > 0, 'the still: glyphs and rings');
    await page(`<isometric-diagram id="e" mode="light" opening="${opening}" open label="Group"></isometric-diagram>`, async d => {
      await d.ev(`document.querySelector('isometric-diagram').stack = ${JSON.stringify(FOUR_FLOORS)};`);
      await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg [data-lettering]')`, 'the stack drawn');
      await d.ev(OWN);
      const got = await d.ev<Record<string, number> & { vb: string; label: string }>(`${ZOOM} return { ${Object.entries(COUNTED).map(([k, sel]) => `${k}: svg.querySelectorAll('${sel}').length`).join(', ')}, vb, label: root.getAttribute('aria-label') };`);
      assert.deepEqual({ lettering: got.lettering, glyphs: got.glyphs, rings: got.rings, badges: got.badges }, want, `${opening}: what the still has`);
      assert.equal(got.vb, /viewBox="([^"]+)"/.exec(still)![1], `${opening}: the still's view`);
      assert.equal(got.label, 'Group');
      await fitted(d, `${opening}: fitted when it opens`);
      // the opened pose is the still's: a floor's transform as Chrome has it
      const pose = await d.ev<string>(`${ZOOM} return getComputedStyle(svg.querySelector('.st-f2')).transform;`);
      assert.notEqual(pose, 'none', `${opening}: posed open`);
      const whole = await d.ev<{ stations: number; points: number; covered: string[]; letters: number; hidden: string[] }>(`${ZOOM} ${COVER}`);
      assert.equal(whole.stations, 16, `${opening}: fitted, every station in view`);
      assert.deepEqual([whole.covered, whole.hidden], [[], []], `${opening}: fitted, nothing covered`);
      assert.ok(whole.letters >= 20, `${opening}: fitted, the names sampled (${whole.letters})`);
      // closer, on the first floor's name, and moved
      const name = await d.ev<{ x: number; y: number }>(`${ZOOM} const b = svg.querySelectorAll('[data-lettering] text')[1].getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };`);
      for (let i = 0; i < 4; i++) await wheel(d, name, -100, META);
      await drag(d, await spot(d, 0.5, 0.5), await spot(d, 0.6, 0.55));
      const v = await view(d);
      assert.ok(v.closer && v.times > 1.5, `${opening}: closer (${v.times.toFixed(2)} times)`);
      const near_ = await d.ev<{ stations: number; points: number; covered: string[]; letters: number; hidden: string[] }>(`${ZOOM} ${COVER}`);
      assert.ok(near_.stations >= 2 && near_.points > 50, `${opening}: closer, stations in view (${near_.stations}, ${near_.points} points)`);
      assert.ok(near_.letters >= 3, `${opening}: closer, a name in view (${near_.letters} letters)`);
      assert.deepEqual([near_.covered, near_.hidden], [[], []], `${opening}: closer, nothing covered`);
      const p = await spot(d, 0.5, 0.5);
      for (const n of [1, 2]) { await press(d, p, 'mousePressed', n); await press(d, p, 'mouseReleased', n); }
      await d.ev('await tick(60);'); await fitted(d, `${opening}: a double click fits`);
      // enlarged: the same picture, in the dialog
      const big = await d.ev<{ open: boolean; lettering: number; badges: number }>(`${FULL} el.expand(); await tick(80); const s = r.querySelector('dialog .iso-play-stage svg'); return { open: el.expanded, lettering: s?.querySelectorAll('[data-lettering]').length ?? 0, badges: s?.querySelectorAll('.st-problems').length ?? 0 };`);
      assert.deepEqual(big, { open: true, lettering: 4, badges: 1 }, `${opening}: enlarged`);
      await d.ev(`${FULL} el.collapse(); await tick(60);`);
    })();
  }
});

test('a stack in the element (0.40.0): the opening changed by attribute, a fault said in words, and the text again when it is unset', opts, page(`<isometric-diagram mode="light"><script type="text/yaml">\n${BUILD}</script></isometric-diagram>`, async d => {
  const S = `const el = document.querySelector('isometric-diagram'), r = el.shadowRoot, f2 = () => getComputedStyle(r.querySelector('.iso-play-stage svg .st-f2')).transform;`;
  await d.ev(`${S} el.stack = ${JSON.stringify(FOUR_FLOORS)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('svg [data-lettering]')`, 'the stack drawn');
  const closed = await d.ev<string>(`${S} return f2();`);
  const all = await d.ev<string>(`${S} el.setAttribute('opening', 'all'); el.setAttribute('open', ''); await tick(1500); return f2();`);
  const drawers = await d.ev<string>(`${S} el.setAttribute('opening', 'drawers'); await tick(1500); return f2();`);
  // ((0.43.0) a new opening moves in place: read once the floors are there)
  assert.equal(new Set([closed, all, drawers]).size, 3, 'closed, all and drawers, each its own pose');
  const one = await d.ev<string>(`${S} el.setAttribute('opening', 'one'); el.setAttribute('open', '${FOUR_FLOORS.floors[2].id}'); await tick(1500); return f2();`);
  assert.notEqual(one, closed, 'one: that floor out');
  const fault = await d.ev<string>(`${S} el.setAttribute('opening', 'sideways'); await tick(80); return r.querySelector('.iso-play-problem')?.textContent ?? '';`);
  assert.match(fault, /no opening "sideways"/);
  assert.ok((await d.ev<string[]>('return B.events;')).includes('isometric-error'));
  const back = await d.ev<{ stack: boolean; items: number }>(`${S} el.removeAttribute('opening'); el.removeAttribute('open'); el.stack = undefined; await tick(80); const s = r.querySelector('.iso-play-stage svg'); return { stack: !!s?.querySelector('[data-lettering]'), items: s?.querySelectorAll('[data-item]').length ?? 0 };`);
  assert.equal(back.stack, false); assert.ok(back.items > 10, 'the text drawn again');
}));

// (0.40.0) A stack in a box with a height of its own: fitted both ways, the smaller scale winning: a short wide box and a tall
// narrow one hold the whole opened drawing; the same after a zoom and a double click, after Enlarge, and when the box changes.
// In a box of the drawing's own height, as before: its width.
test('a stack in the element (0.40.0): fitted to the box both ways, short and wide or tall and narrow; after a double click, Enlarge, and a new size', opts, page(`<isometric-diagram id="wide" mode="light" opening="all" open></isometric-diagram><isometric-diagram id="tall" mode="light" opening="all" open></isometric-diagram><isometric-diagram id="free" mode="light" opening="all" open></isometric-diagram>`, async d => {
  // (sizes as CSSOM: the page's CSP takes no style attribute)
  await d.ev(`const S = (id, w, h) => Object.assign(document.getElementById(id).style, { width: w, height: h }); S('wide', '900px', '300px'); S('tall', '300px', '700px'); S('free', '600px', '');`);
  await d.ev(`for (const el of document.querySelectorAll('isometric-diagram')) el.stack = ${JSON.stringify(FOUR_FLOORS)};`);
  await d.until(`[...document.querySelectorAll('isometric-diagram')].every(el => el.shadowRoot.querySelector('.iso-play-stage svg [data-lettering]'))`, 'the stacks drawn');
  await d.ev('await tick(100);');
  /** the box, the drawing's box, and whatever of the drawing (names, stations, slabs) is outside the box */
  const inside = (id: string) => d.ev<{ box: number[]; svg: number[]; out: string[]; things: number }>(`
    const el = document.getElementById('${id}'), b = el.getBoundingClientRect(), s = el.shadowRoot.querySelector('.iso-play-stage svg'), r = s.getBoundingClientRect();
    const out = [], parts = s.querySelectorAll('[data-lettering] text, [data-part="block"]');
    for (const p of parts) { const q = p.getBoundingClientRect(); if (q.left < b.left - 1 || q.right > b.right + 1 || q.top < b.top - 1 || q.bottom > b.bottom + 1) out.push((p.closest('[data-item]')?.getAttribute('data-item') ?? p.closest('[data-lettering]')?.getAttribute('data-lettering')) + ' ' + [q.left, q.top, q.right, q.bottom].map(Math.round).join(',')); }
    return { box: [b.left, b.top, b.right, b.bottom].map(Math.round), svg: [r.left, r.top, r.right, r.bottom].map(Math.round), out, things: parts.length };`);
  const whole = async (id: string, what: string) => {
    const x = await inside(id);
    assert.ok(x.things > 40, `${id}: ${what}: the drawing's parts (${x.things})`);
    assert.deepEqual(x.out, [], `${id}: ${what}: all of it inside the box ${x.box.join(',')} (the drawing at ${x.svg.join(',')})`);
    return x;
  };
  const w = await whole('wide', 'opened'), t = await whole('tall', 'opened');
  assert.ok(w.svg[3] - w.svg[1] <= 300 && w.svg[3] - w.svg[1] >= 290, `wide: as tall as the box (${w.svg[3] - w.svg[1]})`);
  assert.ok(t.svg[2] - t.svg[0] >= 295, `tall: as wide as the box (${t.svg[2] - t.svg[0]})`);
  // a box of its own height: the drawing's width, as before
  const free = await d.ev<{ w: number; h: number; vb: number[] }>(`const s = document.getElementById('free').shadowRoot.querySelector('.iso-play-stage svg'), r = s.getBoundingClientRect(); return { w: r.width, h: r.height, vb: s.getAttribute('viewBox').split(' ').map(Number) };`);
  near(free.w, 600, 1, 'free: the width'); near(free.h, 600 * free.vb[3] / free.vb[2], 2, 'free: its own height');
  // closer, then a double click: fitted, and whole
  await d.ev(OWN);
  for (let i = 0; i < 3; i++) await wheel(d, await spot(d, 0.5, 0.5), -100, META);
  assert.ok((await view(d)).closer, 'wide: closer');
  const p = await spot(d, 0.5, 0.5);
  for (const n of [1, 2]) { await press(d, p, 'mousePressed', n); await press(d, p, 'mouseReleased', n); }
  await d.ev('await tick(60);'); await fitted(d, 'wide: a double click fits'); await whole('wide', 'after a double click');
  // enlarged: the dialog's size, not the box's; back: the box's again
  const big = await d.ev<number>(`${FULL} el.expand(); await tick(80); return r.querySelector('dialog .iso-play-stage svg').getBoundingClientRect().height;`);
  assert.ok(big > 400, `enlarged: taller than the box (${Math.round(big)})`);
  await d.ev(`${FULL} el.collapse(); await tick(80);`);
  await whole('wide', 'back from Enlarge');
  // the box changed
  await d.ev(`document.getElementById('wide').style.height = '200px'; document.getElementById('tall').style.width = '220px'; await tick(150);`);
  const w2 = await whole('wide', 'at 200 px'); await whole('tall', 'at 220 px wide');
  assert.ok(w2.svg[3] - w2.svg[1] <= 200, 'wide: as tall as the new box');
  await d.ev(`document.getElementById('wide').style.height = ''; await tick(150);`);
  const grown = await d.ev<number>(`return document.getElementById('wide').shadowRoot.querySelector('.iso-play-stage svg').getBoundingClientRect().height;`);
  assert.ok(grown > 300, `wide: with no height of its own, its width's (${Math.round(grown)})`);
}));

// (0.40.1) In the element, each member wears its avatar: orb the orb, session and none the session box; the same after the
// mode changes by attribute and by the reader's preference (drawn again).
test('a stack in the element (0.40.1): each member its avatar, in light, in dark and the reader\'s dark again', opts, page(`<isometric-diagram mode="light" opening="all" open></isometric-diagram>`, async d => {
  const WEARS = ['orb', 'session', undefined];
  const m = structuredClone(FOUR_FLOORS), wears: Record<string, string | undefined> = {};
  let i = 0;
  for (const f of m.floors) for (const x of [f.manager, ...f.members]) { const a = WEARS[i++ % WEARS.length]; if (a) x.avatar = a; else delete x.avatar; wears[x.id] = a; }
  for (const x of m.roof.members) delete x.avatar;
  const want = Object.fromEntries(Object.keys(wears).map(id => [id, wears[id] === 'orb']));
  const worn = () => d.ev<Record<string, boolean>>(`const s = document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg'); return Object.fromEntries(${JSON.stringify(Object.keys(wears))}.map(id => [id, !!s.querySelector('[data-item="' + id + '"][data-part="block"] > .orb')]));`);
  const drawn = (mode: string) => d.until(`document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play')?.dataset.mode === '${mode}' && !!document.querySelector('isometric-diagram').shadowRoot.querySelector('svg [data-lettering]')`, `drawn ${mode}`);
  await d.ev(`document.querySelector('isometric-diagram').stack = ${JSON.stringify(m)};`);
  await drawn('light');
  assert.deepEqual(await worn(), want, 'light');
  await d.ev(`document.querySelector('isometric-diagram').setAttribute('mode', 'dark');`); await d.ev('await tick(80);'); await drawn('dark');
  assert.deepEqual(await worn(), want, 'dark, by attribute');
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await d.ev(`document.querySelector('isometric-diagram').removeAttribute('mode');`); await d.ev('await tick(80);'); await drawn('light');
  await d.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await d.ev('await tick(120);'); await drawn('dark');
  assert.deepEqual(await worn(), want, 'the reader\'s dark');
  const orbs = await d.ev<number>(`return document.querySelector('isometric-diagram').shadowRoot.querySelectorAll('.iso-play-stage svg .orb').length;`);
  assert.equal(orbs, Object.values(want).filter(Boolean).length, 'the orbs asked for, no other (the roof\'s member says none)');
}));

// ---------- 0.41.0: a host's own picture (a space, from space-render.js) ----------
// el.picture = renderParts(text, state): the space's picture under the element's CSP (no inline style), its stylesheet
// adopted and its style attributes as CSSOM, so it looks as the still does; fitted to the box both ways, zoomed and fitted
// again, enlarged; a still with its own <style> (render) the same; a fault in words; the text again, and the last of stack
// and picture set wins.
// (the space's picture comes from the space editor's space-render.js, which the public engine doesn't carry: there, skipped;
// the picture test after it is the element's own, with a picture of its own)
const SPACE_RENDER = new URL('../dist-portable/space-render.js', import.meta.url);
const spaceOpts = { ...opts, skip: opts.skip || (existsSync(SPACE_RENDER) ? false : "no space-render.js here (the space editor's, not the public engine's)") };
test('a picture in the element (0.41.0): a space from renderParts, styled under the CSP, fitted both ways, zoomed, enlarged; render() the same', spaceOpts, async () => {
  const S = await import(pathToFileURL(fileURLToPath(SPACE_RENDER)).href) as { render(t: string, s?: unknown, o?: object): string; renderParts(t: string, s?: unknown, o?: object): { svg: string; css: string } };
  const text = read('test/fixtures/space-state/example-space.space.yaml'), state = JSON.parse(read('test/fixtures/space-state/attention.json'));
  const parts = { light: S.renderParts(text, state, { theme: 'light' }), dark: S.renderParts(text, state, { theme: 'dark' }) }, raw = S.render(text, state, { theme: 'light' });
  assert.doesNotMatch(parts.light.svg, /<style|\sstyle="/, 'renderParts: no style element, no style attribute');
  assert.ok(parts.light.css.length > 1000, 'renderParts: its stylesheet');
  const items = (raw.match(/data-item="/g) ?? []).length;
  assert.ok(items > 10, `the still's things (${items})`);
  await page(`<isometric-diagram id="wide"></isometric-diagram><isometric-diagram id="tall"></isometric-diagram><isometric-diagram id="raw"></isometric-diagram>`, async d => {
    await d.ev(`const S = (id, w, h) => Object.assign(document.getElementById(id).style, { width: w, height: h }); S('wide', '900px', '260px'); S('tall', '320px', '700px'); S('raw', '600px', '');
      const L = ${JSON.stringify(parts.light)}; document.getElementById('wide').picture = L; document.getElementById('tall').picture = { ...L, label: 'The space' }; document.getElementById('raw').picture = { svg: ${JSON.stringify(raw)} };`);
    await d.until(`['wide', 'tall', 'raw'].every(id => document.getElementById(id).shadowRoot.querySelector('.iso-play-stage svg [data-item]'))`, 'the pictures drawn');
    await d.ev('await tick(100);');
    const look = (id: string) => d.ev<{ items: number; bg: string; font: string; styled: number; inline: number; label: string; out: string[]; h: number; w: number }>(`
      const el = document.getElementById('${id}'), r = el.shadowRoot, s = r.querySelector('.iso-play-stage svg'), b = el.getBoundingClientRect(), q = s.getBoundingClientRect();
      const out = [...s.querySelectorAll('[data-item]')].map(e => [e.getAttribute('data-item'), e.getBoundingClientRect()]).filter(([, x]) => x.width && (x.left < b.left - 1 || x.right > b.right + 1 || x.top < b.top - 1 || x.bottom > b.bottom + 1)).map(([k]) => k);
      const styled = [...s.querySelectorAll('[data-iso-style]')];
      return { items: s.querySelectorAll('[data-item]').length, bg: getComputedStyle(s).backgroundColor, font: getComputedStyle(s).fontFamily, styled: styled.length, inline: styled.filter(e => e.style.cssText).length, label: r.querySelector('.iso-play').getAttribute('aria-label'), out, h: q.height, w: q.width };`);
    const wide = await look('wide'), tall = await look('tall'), rawOne = await look('raw');
    for (const [id, x] of [['wide', wide], ['tall', tall], ['raw', rawOne]] as const) {
      assert.equal(x.items, items, `${id}: every thing the still has`);
      assert.notEqual(x.bg, 'rgba(0, 0, 0, 0)', `${id}: its stylesheet applies (the background)`);
      assert.match(x.font, /system-ui/, `${id}: its stylesheet applies (the font)`);
      assert.ok(x.styled > 10 && x.inline === x.styled, `${id}: its style attributes as CSSOM (${x.inline} of ${x.styled})`);
    }
    assert.equal(wide.label, /<svg\b[^>]*?\saria-label="([^"]*)"/.exec(raw)![1], 'the picture\'s own label');
    assert.equal(tall.label, 'The space', 'a label given');
    assert.deepEqual([wide.out, tall.out], [[], []], 'inside the box, both ways');
    assert.ok(wide.h <= 260 && tall.w <= 320, `fitted to the box (${Math.round(wide.h)} high, ${Math.round(tall.w)} wide)`);
    near(rawOne.w, 600, 1, 'no height of its own: its width');
    // zoomed and fitted again; enlarged and back
    await d.ev(OWN);
    for (let i = 0; i < 3; i++) await wheel(d, await spot(d, 0.5, 0.5), -100, META);
    assert.ok((await view(d)).closer, 'closer');
    const p = await spot(d, 0.5, 0.5);
    for (const n of [1, 2]) { await press(d, p, 'mousePressed', n); await press(d, p, 'mouseReleased', n); }
    await d.ev('await tick(60);'); await fitted(d, 'a double click fits');
    const big = await d.ev<{ open: boolean; items: number; bg: string }>(`${FULL} el.expand(); await tick(80); const s = r.querySelector('dialog .iso-play-stage svg'); return { open: el.expanded, items: s.querySelectorAll('[data-item]').length, bg: getComputedStyle(s).backgroundColor };`);
    assert.deepEqual(big, { open: true, items, bg: wide.bg }, 'enlarged, styled');
    await d.ev(`${FULL} el.collapse(); await tick(60);`);
    assert.deepEqual((await look('wide')).out, [], 'back, inside the box');
    // its dark: another picture, its own colours
    await d.ev(`document.getElementById('wide').picture = ${JSON.stringify(parts.dark)}; await tick(100);`);
    const dark = await look('wide');
    assert.notEqual(dark.bg, wide.bg, 'the dark picture: its own background'); assert.equal(dark.items, items);
  })();
});

test('a picture in the element (0.41.0): a fault in words; the last of stack and picture wins; unset, the text again', opts, page(`<isometric-diagram mode="light"><script type="text/yaml">\n${BUILD}</script></isometric-diagram>`, async d => {
  const E = `const el = document.querySelector('isometric-diagram'), r = el.shadowRoot, s = () => r.querySelector('.iso-play-stage svg');`;
  const fault = await d.ev<string>(`${E} el.picture = { svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>' }; await tick(80); return r.querySelector('.iso-play-problem')?.textContent ?? '';`);
  assert.match(fault, /no viewBox/);
  const pic = await d.ev<boolean>(`${E} el.picture = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>.k{fill:rgb(1, 2, 3)}</style><rect class="k" data-item="k" width="10" height="10"/></svg>' }; await tick(80); return getComputedStyle(s().querySelector('.k')).fill === 'rgb(1, 2, 3)';`);
  assert.equal(pic, true, 'its own <style>, adopted');
  const stack = await d.ev<boolean>(`${E} el.stack = ${JSON.stringify(FOUR_FLOORS)}; await tick(80); return !!s().querySelector('[data-lettering]') && el.picture === undefined;`);
  assert.equal(stack, true, 'a stack set after: the stack, and no picture');
  const again = await d.ev<boolean>(`${E} el.picture = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect data-item="k" width="10" height="10"/></svg>' }; await tick(80); return !s().querySelector('[data-lettering]') && !!s().querySelector('[data-item="k"]') && el.stack === undefined;`);
  assert.equal(again, true, 'a picture set after: the picture, and no stack');
  const back = await d.ev<{ items: number; sheets: number }>(`${E} el.picture = undefined; await tick(80); return { items: s().querySelectorAll('[data-item]').length, sheets: r.adoptedStyleSheets.length };`);
  assert.ok(back.items > 10, 'the text drawn again'); assert.equal(back.sheets, 1, 'the picture\'s stylesheet gone');
}));

// ---------- 0.42.0: a group's objects, live: el.set() in place; floors moved in place, the agents painted back to front ----------
const STUDIO = await (async () => {
  const { stackFromSpaces } = await import('../src/iso-systems/stack/index.ts');
  const f = JSON.parse(read('test/fixtures/stack/studio.facts.json'));
  return stackFromSpaces(f.group, f.spaces, { words: { emptyDesk: 'desk · empty' }, agents: {}, wear: o => ({ shape: (['sphere', 'cone', 'dome', 'geodesic'] as const)[o.name.length % 4] }) });
})();
const S42 = `const el = document.querySelector('isometric-diagram'), r = el.shadowRoot, svg = () => r.querySelector('.iso-play-stage svg');`;

test('a group\'s objects in the element (0.42.0): el.set() names objects by id and swaps only what changes, in place; a fault said', opts, page(`<isometric-diagram mode="light" opening="one" open="town"></isometric-diagram>`, async d => {
  await d.ev(`${S42} el.objects = ${JSON.stringify(STUDIO.objects)}; el.stack = ${JSON.stringify(STUDIO.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-agent')`, 'the agents drawn');
  const before = await d.ev<{ n: number; rings: number }>(`${S42} const s = svg(); s.__mine = 1; s.querySelector('[data-agent="town--painter"]').__mine = 1; return { n: s.querySelectorAll('.st-agent').length, rings: s.querySelectorAll('[data-ring]').length };`);
  assert.deepEqual(before, { n: 10, rings: 0 });
  const after = await d.ev<Record<string, unknown>>(`${S42} el.set({ 'engine/kit': { state: 'running', activity: 'waiting' }, 'town/mayor': { state: 'running', activity: 'working' }, 'town/builder': { screen: 'new' } }); await tick(60);
    const s = svg(), kit = s.querySelector('[data-agent="engine--kit"]'), mayor = s.querySelector('[data-agent="town--mayor"]'), builder = s.querySelector('[data-agent="town--builder"]');
    return { same: s.__mine === 1, painterKept: s.querySelector('[data-agent="town--painter"]').__mine === 1, kit: kit.getAttribute('data-eyes'), kitScreen: kit.getAttribute('data-screen'), mayor: mayor.getAttribute('data-eyes'), builder: builder.getAttribute('data-screen'),
      badge: s.querySelector('[data-lettering="engine"] .st-problems')?.textContent ?? '', fading: s.getAnimations({ subtree: true }).some(a => a.effect.getTiming().iterations !== Infinity), posed: mayor.style.transform !== '', calm: matchMedia('(prefers-reduced-motion: reduce)').matches };`);
  // (under reduced motion the swap is at once: nothing fades)
  assert.deepEqual(after, { same: true, painterKept: true, kit: 'needs-you', kitScreen: 'asked', mayor: 'working', builder: 'new', badge: '1', fading: !after.calm, posed: true, calm: after.calm });
  // partial: what a status doesn't say stays (builder's screen, set before, with its state now)
  const partial = await d.ev<string[]>(`${S42} el.set({ 'town/builder': { state: 'running', activity: 'working' } }); await tick(60); const b = svg().querySelector('[data-agent="town--builder"]'); return [b.getAttribute('data-eyes'), b.getAttribute('data-screen')];`);
  assert.deepEqual(partial, ['working', 'new']);
  const err = await d.ev<string>(`${S42} try { el.set({ 'nowhere/kit': 'idle' }); return ''; } catch (e) { return e.message; }`);
  assert.match(err, /nowhere\/kit/);
}));

test('a stack of agents in the element (0.42.0): a new open moves the floors in place; the agents painted back to front as they move, no pops; at rest, the front ones over the slab above', opts, page(`<isometric-diagram mode="light" opening="one"></isometric-diagram>`, async d => {
  await d.ev(`${S42} el.objects = ${JSON.stringify(STUDIO.objects)}; el.stack = ${JSON.stringify(STUDIO.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-agent')`, 'the agents drawn');
  // each frame of the move: town's agents' place (the floor of the part each is painted just after), and the svg the same one
  const seen = await d.ev<{ same: boolean; runs: Record<string, string[]>; frames: number; calm: boolean }>(`${S42} const s = svg(); s.__mine = 1;
    const ids = ['town--mayor', 'town--builder', 'town--painter'], runs = Object.fromEntries(ids.map(i => [i, []]));
    const place = id => { let p = s.querySelector('[data-agent="' + id + '"]').previousElementSibling; while (p && p.classList.contains('st-agent')) p = p.previousElementSibling; return /st-f(\\d+)/.exec(p?.getAttribute('class') ?? '')?.[1] ?? '-'; };
    let frames = 0; const t0 = performance.now(); el.setAttribute('open', 'town');
    await new Promise(done => { const f = () => { frames++; for (const i of ids) { const v = place(i), r = runs[i]; if (r[r.length - 1] !== v) r.push(v); } if (performance.now() - t0 < 1500) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
    return { same: svg().__mine === 1, runs, frames, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };`);
  assert.ok(seen.same, 'moved in place, not drawn again');
  assert.ok(seen.frames > 20, `${seen.frames} frames`);
  for (const [id, runs] of Object.entries(seen.runs)) {
    assert.equal(new Set(runs).size, runs.length, `${id}: no pop (${runs.join('→')})`);
    // (under reduced motion the floors are out at once: it may be in its place from the first frame)
    if (!seen.calm) assert.equal(runs[0], '1', `${id} starts with its floor`);
    assert.equal(runs.at(-1), '3', `${id} ends after the roof, in front of the floors above`);
  }
  // at rest: a point on mayor's body that the switch floor's slab also covers: mayor is on top
  const top = await d.ev<{ covered: boolean; mine: boolean }>(`${S42} const s = svg(), b = s.querySelector('[data-agent="town--mayor"] [data-part="body"]'), box = b.getBoundingClientRect();
    for (let y = box.top + 2; y < box.bottom - 2; y += 3) for (let x = box.left + 2; x < box.right - 2; x += 3) {
      const hits = r.elementsFromPoint(x, y), mine = hits.findIndex(e => b.contains(e)), slab = hits.findIndex(e => e.closest('[data-item="switch"]'));
      if (mine >= 0 && slab >= 0) return { covered: true, mine: mine < slab };
    }
    return { covered: false, mine: false };`);
  // ((0.49.2) at rest a floor's manager is clear of the slab above (the test 'nothing under a slab'): where they meet, it is in front)
  assert.ok(!top.covered || top.mine, 'where an agent meets the slab above, it is painted over it');
  // closed again: back with its floor
  const back = await d.ev<string>(`${S42} el.removeAttribute('open'); await tick(1600); let p = svg().querySelector('[data-agent="town--mayor"]').previousElementSibling; while (p.classList.contains('st-agent')) p = p.previousElementSibling; return /st-f(\\d+)/.exec(p.getAttribute('class'))[1];`);
  assert.equal(back, '1');
}));

test('a stack of agents in the element (0.42.0): pointed at, an agent turns to the viewer and back; its eyes move', opts, page(`<isometric-diagram mode="light" opening="all" open></isometric-diagram>`, async d => {
  await d.ev(`${S42} el.objects = ${JSON.stringify(STUDIO.objects)}; el.stack = ${JSON.stringify(STUDIO.model)}; await tick(80); el.set({ 'town/builder': { state: 'running', activity: 'idle' }, 'engine/kit': { state: 'running', activity: 'working' } });`);
  await d.until(`document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg [data-agent="town--builder"]')?.getAttribute('data-eyes') === 'idle'`, 'set');
  const face = `${S42} return !!svg().querySelector('[data-agent="town--builder"] [data-feat="face"]');`;
  assert.equal(await d.ev(face), false, 'away: no face');
  const p = await d.ev<{ x: number; y: number }>(`${S42} const b = svg().querySelector('[data-agent="town--builder"] [data-part="body"]').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };`);
  await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p });
  await d.ev('await tick(900);');
  assert.equal(await d.ev(face), true, 'turned to the viewer');
  await d.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  await d.ev('await tick(1500);');
  assert.equal(await d.ev(face), false, 'and back');
  // working: the eyes of a working agent drift (CSS), and its screen scrolls
  const moving = await d.ev<{ n: number; calm: boolean }>(`${S42} return { n: svg().querySelector('[data-agent="engine--kit"]').getAnimations({ subtree: true }).length, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };`);
  // (none under reduced motion)
  if (moving.calm) assert.equal(moving.n, 0); else assert.ok(moving.n >= 1, `${moving.n} animations`);
}));

// ---------- 0.43.0: a show over the stack: states, views, a timeline; the transport, seeking, the step event ----------
const SHOW_TEXT = read('test/fixtures/stack/studio.show.yaml');

test('a show in the element (0.43.0): its steps as the transport\'s; sought, the stack and the camera are the step\'s; stepped back, it cuts; played, it moves in place', opts, page(`<isometric-diagram mode="light" controls story="tour"></isometric-diagram>`, async d => {
  await d.ev(`${S42} window.__steps = []; el.addEventListener('step', e => __steps.push(e.detail.step)); el.objects = ${JSON.stringify(STUDIO.objects)}; el.stack = ${JSON.stringify(STUDIO.model)}; el.show = ${JSON.stringify(SHOW_TEXT)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-agent')`, 'the show drawn');
  const shape = await d.ev<{ dots: number; title: string }>(`${S42} await tick(100); return { dots: r.querySelectorAll('.iso-play-dots button, .iso-play-dots [data-go]').length, title: r.querySelector('.iso-play-say')?.textContent ?? '' };`);
  assert.ok(shape.title.includes('The studio group'), `the first step's caption (${shape.title})`);
  // sought into step 3's then: the engine out, kit needs a person, the camera on kit
  const s3 = await d.ev<Record<string, unknown>>(`${S42} const own = svg().getAttribute('viewBox').split(' ').map(Number); svg().__mine = 1; el.seek('7.9s'); await tick(120);
    const s = svg(), m = new DOMMatrix(getComputedStyle(s.querySelector('.g-blocks > .st-f0')).transform), vb = s.getAttribute('viewBox').split(' ').map(Number);
    return { same: s.__mine === 1, engineOut: m.e < -100, kit: s.querySelector('[data-agent="engine--kit"]').getAttribute('data-eyes'), closer: vb[2] < own[2] * 0.7, steps: __steps.slice() };`);
  assert.deepEqual({ ...s3, steps: undefined }, { same: true, engineOut: true, kit: 'needs-you', closer: true, steps: undefined });
  assert.equal((s3.steps as number[]).at(-1), 3, 'the step event: 3');
  // stepped back to 1: closed, kit working, the whole drawing; at once (nothing moves)
  const s1 = await d.ev<Record<string, unknown>>(`${S42} el.seek(1); await tick(80); const s = svg(), m = new DOMMatrix(getComputedStyle(s.querySelector('.g-blocks > .st-f0')).transform);
    return { closed: Math.abs(m.e) < 1, kit: s.querySelector('[data-agent="engine--kit"]').getAttribute('data-eyes'), moving: s.getAnimations({ subtree: true }).filter(a => a.effect.getTiming().iterations !== Infinity && a.playState === 'running').length };`);
  assert.deepEqual(s1, { closed: true, kit: 'working', moving: 0 });
  // played from step 1 into step 2: every floor out, in place, the floors moving
  const play = await d.ev<{ same: boolean; moved: boolean; out: boolean; calm: boolean }>(`${S42} const s = svg(); s.__mine = 2; el.seek('2.7s'); el.transport.play(); await tick(650);
    const moved = s.getAnimations({ subtree: true }).some(a => a.effect.getTiming().iterations !== Infinity && a.effect.target?.classList?.contains('st-f1'));
    await tick(1700); el.transport.pause(); const m = new DOMMatrix(getComputedStyle(svg().querySelector('.g-blocks > .st-f0')).transform);
    return { same: svg().__mine === 2, moved, out: m.e < -100, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };`);
  assert.equal(play.same, true, 'in place'); assert.equal(play.out, true, 'every floor out');
  assert.equal(play.moved, !play.calm, 'the floors move (at once under reduced motion)');
  // a fault said
  const bad = await d.ev<string>(`${S42} el.show = { show: 1, stories: { tour: { timeline: [{ view: 'nowhere' }] } } }; await tick(80); return r.querySelector('.iso-play-problem')?.textContent ?? '';`);
  assert.match(bad, /view/);
}));

test('a stack in the element (0.43.0): a new opening, the same model, moves the floors there in place, from where they were', opts, page(`<isometric-diagram mode="light" opening="one" open="engine"></isometric-diagram>`, async d => {
  await d.ev(`${S42} el.objects = ${JSON.stringify(STUDIO.objects)}; el.stack = ${JSON.stringify(STUDIO.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-agent')`, 'drawn');
  const r = await d.ev<{ same: boolean; moving: boolean; slots: number; out: boolean; calm: boolean }>(`${S42} await tick(1000); const s = svg(); s.__mine = 1;
    el.setAttribute('opening', 'all'); el.setAttribute('open', ''); await tick(120);
    const moving = svg().getAnimations({ subtree: true }).some(a => a.effect.getTiming().iterations !== Infinity && /st-f\\d/.test(a.effect.target?.getAttribute?.('class') ?? ''));
    await tick(1800); const m = new DOMMatrix(getComputedStyle(svg().querySelector('.g-blocks > .st-f2')).transform);
    return { same: svg().__mine === 1, moving, slots: svg().querySelectorAll('.st-slot').length, out: m.e < -100, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };`);
  assert.equal(r.same, true, 'the same svg'); assert.equal(r.out, true, 'every floor out'); assert.ok(r.slots >= 1, 'the opening\'s slot shells');
  assert.equal(r.moving, !r.calm, 'moving (at once under reduced motion)');
}));

// ---------- 0.44.0: select and click to open or close; the floors as buttons with keys; a click pauses a show ----------
test('a stack in the element (0.44.0): a click on a floor selects it and opens it, again closes it; on an agent, selects it; Enter and Escape on a floor', opts, page(`<isometric-diagram mode="light" opening="one"></isometric-diagram>`, async d => {
  await d.ev(`${S42} window.__sel = []; el.addEventListener('select', e => __sel.push(e.detail)); el.objects = ${JSON.stringify(STUDIO.objects)}; el.stack = ${JSON.stringify(STUDIO.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-agent')`, 'drawn');
  const at = (sel: string) => d.ev<{ x: number; y: number }>(`${S42} const b = svg().querySelector('${sel}').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };`);
  const click = async (p: { x: number; y: number }) => { for (const type of ['mousePressed', 'mouseReleased']) await d.cdp('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };
  await click(await at('[data-lettering="town"] text'));
  await d.ev('await tick(1300);');
  const opened = await d.ev<{ open: string | null; out: boolean; pressed: string | null }>(`${S42} return { open: el.getAttribute('open'), out: new DOMMatrix(getComputedStyle(svg().querySelector('.g-blocks > .st-f1')).transform).e < -100, pressed: svg().querySelector('[data-item="town"][data-part="block"]').getAttribute('aria-pressed') };`);
  assert.deepEqual(opened, { open: 'town', out: true, pressed: 'true' });
  await click(await at('[data-lettering="town"] text'));
  await d.ev('await tick(1300);');
  assert.equal(await d.ev(`${S42} return el.getAttribute('open');`), null, 'again: closed');
  // an agent: selected by its object's id and kind; nothing opens
  await click(await at('[data-agent="studio--gm"] [data-part="body"]'));
  await d.ev('await tick(80);');
  const sel = await d.ev<{ id: string; kind: string }[]>(`return __sel.map(s => ({ id: s.id, kind: s.kind }));`);
  assert.deepEqual(sel, [{ id: 'town', kind: 'workspace' }, { id: 'town', kind: 'workspace' }, { id: 'studio/gm', kind: 'manager' }]);
  assert.equal(await d.ev(`${S42} return el.getAttribute('open');`), null);
  // keys: a floor is a button; Enter opens it, Escape closes
  await d.ev(`${S42} svg().querySelector('[data-item="engine"][data-part="block"]').focus();`);
  await d.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await d.ev('await tick(200);');
  assert.equal(await d.ev(`${S42} return el.getAttribute('open');`), 'engine');
  await d.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await d.ev('await tick(200);');
  assert.equal(await d.ev(`${S42} return el.getAttribute('open');`), null);
  const buttons = await d.ev<string[]>(`${S42} return [...svg().querySelectorAll('[role="button"][data-floor]')].map(e => e.getAttribute('aria-label'));`);
  assert.deepEqual(buttons, ['engine', 'town', 'switch']);
}));

test('a show in the element (0.44.0): a click pauses it; a floor clicked opens in place; played again, the show\'s own state comes back', opts, page(`<isometric-diagram mode="light" controls story="tour"></isometric-diagram>`, async d => {
  await d.ev(`${S42} el.objects = ${JSON.stringify(STUDIO.objects)}; el.stack = ${JSON.stringify(STUDIO.model)}; el.show = ${JSON.stringify(SHOW_TEXT)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-agent')`, 'drawn');
  await d.ev(`${S42} el.seek(1); el.transport.play(); await tick(300); svg().__mine = 1;`);
  const p = await d.ev<{ x: number; y: number }>(`${S42} const b = svg().querySelector('[data-lettering="switch"] text').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };`);
  for (const type of ['mousePressed', 'mouseReleased']) await d.cdp('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  await d.ev('await tick(1300);');
  const r = await d.ev<{ playing: boolean; same: boolean; out: boolean }>(`${S42} return { playing: el.transport.playing, same: svg().__mine === 1, out: new DOMMatrix(getComputedStyle(svg().querySelector('.g-blocks > .st-f2')).transform).e < -100 };`);
  assert.deepEqual(r, { playing: false, same: true, out: true });
  const back = await d.ev<boolean>(`${S42} el.transport.play(); await tick(200); el.transport.pause(); return Math.abs(new DOMMatrix(getComputedStyle(svg().querySelector('.g-blocks > .st-f2')).transform).e) < 1 || svg().querySelector('.g-blocks > .st-f2').getAnimations().length > 0;`);
  assert.equal(back, true, 'played again: the step\'s own state (closed) comes back');
}));

// ---------- 0.45.0: the stack's words readable at any fit: names at least 11 px, the words under them at least 10, kept apart ----------
const DESKS = await (async () => {
  const { stackFromSpaces } = await import('../src/iso-systems/stack/index.ts');
  const f = JSON.parse(read('test/fixtures/stack/studio.facts.json'));
  f.spaces[2].agents = f.spaces[2].agents.filter((a: { role?: string }) => a.role !== 'manager');   // (switch: an empty desk, with words under it)
  return stackFromSpaces(f.group, f.spaces, { words: { emptyDesk: 'manager\'s desk · empty', emptyDeskSub: 'reports to gm' }, agents: {} });
})();
test('a stack\'s words at a large fit (0.45.0): names at least 11 px and the words under them at least 10 on screen, each over its thing, none on another; the box larger, fitted again', opts, page(`<isometric-diagram mode="light" opening="all" open></isometric-diagram>`, async d => {
  await d.ev(`${S42} el.style.width = '420px'; el.style.height = '300px'; el.objects = ${JSON.stringify(DESKS.objects)}; el.stack = ${JSON.stringify(DESKS.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .g-labels text')`, 'drawn');
  await d.ev('await tick(1800);');   // (every floor out, then fitted again)
  const measure = `const k = s => { const m = s.getScreenCTM(); return Math.hypot(m.a, m.b); };
    const seen = [...svg().querySelectorAll('.g-labels [data-part="label"] > g')].filter(g => { const l = g.closest('[class*="st-lab"]'); return !l || +getComputedStyle(l).opacity > 0.5; });
    const texts = seen.flatMap(g => [...g.querySelectorAll(':scope > text')].map(t => ({ sub: t.classList.contains('sub'), px: parseFloat(t.getAttribute('font-size')) * k(t), text: t.textContent })));
    const boxes = seen.map(g => g.getBoundingClientRect()), hit = [];
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, j) => { if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) hit.push(seen[i].getAttribute('data-id') + '/' + seen[i + 1 + j].getAttribute('data-id')); }));
    return { scale: k(svg()), names: Math.min(...texts.filter(t => !t.sub).map(t => t.px)), subs: Math.min(...texts.filter(t => t.sub).map(t => t.px)), n: texts.length, desk: texts.some(t => t.text === 'reports to gm'), hit };`;
  const small = await d.ev<{ scale: number; names: number; subs: number; n: number; desk: boolean; hit: string[] }>(`${S42} ${measure}`);
  assert.ok(13 * small.scale < 10, `drawn small: a name as drawn would be ${(13 * small.scale).toFixed(1)} px`);
  assert.ok(small.desk && small.n >= 14, `${small.n} words seen, the empty desk's among them`);
  assert.ok(small.names >= 10.9, `names ${small.names.toFixed(1)} px`); assert.ok(small.subs >= 9.9, `under them ${small.subs.toFixed(1)} px`);
  assert.deepEqual(small.hit, [], 'none on another');
  // a name still over its agent: its foot over the agent's middle, above its top
  const over = await d.ev<{ dx: number; above: boolean }>(`${S42} const g = svg().querySelector('.g-labels [data-id="engine--kit"]').getBoundingClientRect(), a = svg().querySelector('[data-agent="engine--kit"] [data-part="body"]').getBoundingClientRect();
    return { dx: Math.abs((g.left + g.right) / 2 - (a.left + a.right) / 2), above: g.bottom <= a.top + 4 };`);
  assert.ok(over.dx < 6 && over.above, `kit's name over kit (${JSON.stringify(over)})`);
  // the box taller: drawn larger; the words at least as they were drawn, fitted again without a redraw
  const large = await d.ev<{ scale: number; names: number; grown: number }>(`${S42} el.style.width = '1260px'; el.style.height = '840px'; await tick(300); const got = (() => { ${measure} })();
    return { scale: got.scale, names: got.names, grown: svg().querySelectorAll('.g-labels [data-part="label"] > g[transform*="scale"]').length };`);
  assert.ok(large.scale > small.scale * 1.2, `larger (${small.scale.toFixed(2)} → ${large.scale.toFixed(2)})`);   // (as far as the window's width lets it)
  if (13 * large.scale >= 11) assert.equal(large.grown, 0, 'large enough: the words as drawn');
  assert.ok(large.names >= 10.9);
}));

// ---------- 0.46.0: links: relationships drawn by the engine, moving with their floors (never a frame behind); ants; a click ----------
const LINKED = await (async () => {
  const { stackFromSpaces, stackDocument } = await import('../src/iso-systems/stack/index.ts'), { iso } = await import('../src/iso-core/kernel.ts');
  const f = JSON.parse(read('test/fixtures/stack/studio.facts.json'));
  const group = { ...f.group, schedules: [{ key: 'nightly', every: 'daily 02:00', prompts: 'studio/gm' }], relations: { directs: { 'engine/lead': ['town/mayor'] } } };
  const s = stackFromSpaces(group, f.spaces, { words: { emptyDesk: 'desk · empty' }, agents: {}, links: true });
  return { ...s, lead: iso(...stackDocument(s.model).geo.anchors['engine--lead']) };
})();

test('links in the element (0.46.0): drawn with the floors and moving with them each frame; el.set ants; a show\'s step; a click selects one', opts, page(`<isometric-diagram mode="light" opening="one" controls></isometric-diagram>`, async d => {
  await d.ev(`${S42} window.__sel = []; el.addEventListener('select', e => __sel.push(e.detail)); el.objects = ${JSON.stringify(LINKED.objects)}; el.stack = ${JSON.stringify(LINKED.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-links')`, 'drawn, with its links');
  const L = (id: string) => `svg().querySelector('.st-link[data-link="${id}"]')`;
  // closed: a seat to a floor's lettering shows; a manager to its worker (both on a closed floor) doesn't
  const closed = await d.ev<boolean[]>(`${S42} return [${L('studio--gm>engine--lead')}.getAttribute('display'), ${L('engine--lead>engine--kit')}.getAttribute('display')].map(x => x === 'none');`);
  assert.deepEqual(closed, [false, true]);
  // the engine opened: each frame of its move, the link's end is where the lead is on the moving floor, in that frame
  const frames = await d.ev<{ n: number; worst: number; calm: boolean; shown: boolean }>(`${S42} el.setAttribute('open', 'engine'); await Promise.resolve(); await Promise.resolve();
    const floor = () => svg().querySelector('.g-blocks > .st-f0:not(.st-agent)'), line = () => ${L('engine--lead>engine--kit')}.querySelector('.st-link-line');
    const out = { n: 0, worst: 0, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, shown: false };
    await new Promise(done => { const t0 = performance.now(); const f = () => {
      const m = new DOMMatrix(getComputedStyle(floor()).transform), dd = line().getAttribute('d'), p = dd && dd.match(/-?[\\d.]+/g).map(Number);
      if (p && Math.abs(m.e) > 1 && m.e > -193) { out.n++; out.worst = Math.max(out.worst, Math.hypot(p[0] - (${LINKED.lead[0]} + m.e), p[1] - (${LINKED.lead[1]} + m.f))); }
      if (performance.now() - t0 < 1400) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
    out.shown = ${L('engine--lead>engine--kit')}.getAttribute('display') !== 'none'; return out;`);
  assert.equal(frames.shown, true, 'its floor open: shown');
  if (!frames.calm) { assert.ok(frames.n >= 5, `${frames.n} frames mid-move`); assert.ok(frames.worst < 0.2, `the end ${frames.worst.toFixed(2)} px from the lead in some frame`); }
  // ants: set, and unset, by the link's id
  const ants = await d.ev<boolean[]>(`${S42} el.set({ 'studio/gm>engine/lead': { ants: true } }); await tick(80); const a = ${L('studio--gm>engine--lead')}.classList.contains('st-ants');
    el.set({ 'studio/gm>engine/lead': { ants: false } }); await tick(80); return [a, ${L('studio--gm>engine--lead')}.classList.contains('st-ants')];`);
  assert.deepEqual(ants, [true, false]);
  const bad = await d.ev<string>(`${S42} try { el.set({ 'studio/gm>engine/lead': 'idle' }); return ''; } catch (e) { return e.message; }`);
  assert.match(bad, /a link takes \{ ants/);
  // a click on a link selects it, by its object's id
  const p = await d.ev<{ x: number; y: number }>(`${S42} const path = ${L('engine--lead>engine--kit')}.querySelector('.st-link-hit'), q = path.getPointAtLength(path.getTotalLength() / 2), c = q.matrixTransform(path.getScreenCTM()); return { x: Math.round(c.x), y: Math.round(c.y) };`);
  for (const type of ['mousePressed', 'mouseReleased']) await d.cdp('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  await d.ev('await tick(80);');
  assert.deepEqual(await d.ev(`return __sel.map(s => [s.id, s.kind]);`), [['engine/lead>engine/kit', 'link']]);
  // a show's step: its set names a link: it marches at that step
  const show = await d.ev<boolean[]>(`${S42} el.show = { show: 1, timeline: [{ say: { title: 'one' }, hold: '2s' }, { say: { title: 'two' }, set: { 'studio/nightly>studio/gm': { ants: true } }, hold: '2s' }] }; await tick(150);
    const before = ${L('studio--nightly>studio--gm')}.classList.contains('st-ants'); el.seek(2); await tick(150); return [before, ${L('studio--nightly>studio--gm')}.classList.contains('st-ants')];`);
  assert.deepEqual(show, [false, true]);
}));

// ---------- 0.47.0: a show's step that changes the building: the floors and members move to the new one; statuses, links and the selection carried ----------
const SPLIT = await (async () => {
  const { studioSplit } = await import('./fixtures/stack/split.ts');
  const { stackDocument } = await import('../src/iso-systems/stack/index.ts'), { iso } = await import('../src/iso-core/kernel.ts');
  const s = studioSplit(true);
  return { ...s, builder: iso(...stackDocument(s.split.model).geo.anchors['team--builder']) };
})();
test('a building in a show (0.47.0): a step moves the stack to another, in place; the selection, statuses and links carried by `as`; each frame a link with its moving member; back a step, it moves back', opts, page(`<isometric-diagram mode="light" controls></isometric-diagram>`, async d => {
  const show = { show: 1, timeline: [{ say: 'the town', opening: 'all', open: true, set: { 'town/builder': 'needs-you' }, hold: '2s' }, { say: 'a floor of its own', building: 'split', hold: '3s' }] };
  await d.ev(`${S42} window.__sel = []; el.addEventListener('select', e => __sel.push(e.detail)); el.objects = ${JSON.stringify(SPLIT.base.objects)}; el.stack = ${JSON.stringify(SPLIT.base.model)};
    el.buildings = { split: { model: ${JSON.stringify(SPLIT.split.model)}, objects: ${JSON.stringify(SPLIT.split.objects)}, as: ${JSON.stringify(SPLIT.as)} } }; el.show = ${JSON.stringify(show)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg [data-agent="town--builder"]')`, 'the town drawn');
  // selected by the host, marked in the drawing
  const marked = await d.ev<boolean>(`${S42} el.seek(1); await tick(100); el.selected = 'town/builder'; return svg().querySelector('[data-agent="town--builder"]').classList.contains('st-selected');`);
  assert.equal(marked, true);
  // sought to the split: a cut; the team's floor there, builder on it, still selected and still needing a person; told
  const cut = await d.ev<Record<string, unknown>>(`${S42} el.seek(2); await tick(150); const b = svg().querySelector('.g-blocks > [data-agent="team--builder"]');
    return { floor: !!svg().querySelector('[data-item="team"][data-part="block"]'), gone: !svg().querySelector('[data-agent="town--builder"]'), selected: el.selected, marked: b?.classList.contains('st-selected'), eyes: b?.getAttribute('data-eyes'),
      link: !!svg().querySelector('.st-link[data-link="team--builder>team--painter"]'), sel: __sel.slice(-1)[0] };`);
  assert.deepEqual(cut, { floor: true, gone: true, selected: 'team/builder', marked: true, eyes: 'needs-you', link: true, sel: { id: 'team/builder', modelId: 'team--builder', kind: 'manager', carried: true } });
  // back to step 1: cut back; the selection back as it was named there
  const back = await d.ev<Record<string, unknown>>(`${S42} el.seek(1); await tick(150); return { builder: !!svg().querySelector('[data-agent="town--builder"]'), team: !!svg().querySelector('[data-item="team"][data-part="block"]'), selected: el.selected };`);
  assert.deepEqual(back, { builder: true, team: false, selected: 'town/builder' });
  // played into the split: in place, builder moving on its own from its station on town to its new one, the link from it to
  // painter with it in every frame
  const play = await d.ev<{ calm: boolean; same: boolean; frames: number; worst: number; moved: boolean }>(`${S42} const s0 = svg(); s0.__mine = 7; el.seek('1.9s'); el.transport.play(); await new Promise(r => setTimeout(r, 160));
    const out = { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, same: false, frames: 0, worst: 0, moved: false };
    await new Promise(done => { const t0 = performance.now(); const f = () => {
      const g = svg().querySelector('.g-blocks > [data-agent="team--builder"]'), line = svg().querySelector('.st-link[data-link="team--builder>team--painter"] .st-link-line');
      if (g && g.getAnimations().length && line && line.getAttribute('d')) { out.moved = true; const m = new DOMMatrix(getComputedStyle(g).transform), p = line.getAttribute('d').match(/-?[\\d.]+/g).map(Number);
        out.frames++; out.worst = Math.max(out.worst, Math.hypot(p[0] - (${SPLIT.builder[0]} + m.e), p[1] - (${SPLIT.builder[1]} + m.f))); }
      if (performance.now() - t0 < 1300) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
    el.transport.pause(); out.same = svg().__mine === 7; return out;`);
  assert.equal(play.same, true, 'in place: the same svg');
  if (!play.calm) { assert.ok(play.moved && play.frames >= 5, `builder moved on its own (${play.frames} frames)`); assert.ok(play.worst < 0.2, `the link's end ${play.worst.toFixed(2)} px from builder in some frame`); }
  // a floor clicked in the new building: selected by its id there
  await d.ev(`${S42} await tick(1500); return 0`);
  const p = await d.ev<{ x: number; y: number }>(`${S42} const b = svg().querySelector('[data-lettering="team"] text').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };`);
  for (const type of ['mousePressed', 'mouseReleased']) await d.cdp('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  await d.ev('await tick(80);');
  assert.deepEqual(await d.ev(`${S42} return [el.selected, __sel.slice(-1)[0].kind];`), ['team', 'workspace']);
}));

// ---------- 0.48.0: words clear of the floors' lettering, a desk's words on their floor; a move between buildings staged; back and forward animate a step ----------
test('a stack\'s words (0.48.0): none on a floor\'s lettering or another; an empty desk\'s words on their floor; at the default fit and a small one', opts, page(`<isometric-diagram mode="light" opening="all" open></isometric-diagram>`, async d => {
  await d.ev(`${S42} el.objects = ${JSON.stringify(DESKS.objects)}; el.stack = ${JSON.stringify(DESKS.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .g-labels text')`, 'drawn');
  const check = `const meet = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const seen = [...svg().querySelectorAll('.g-labels [data-part="label"] > g')].filter(g => { const l = g.closest('[class*="st-lab"]'); return !l || +getComputedStyle(l).opacity > 0.5; });
    const letters = [...svg().querySelectorAll('[data-lettering] text')].map(t => t.getBoundingClientRect()), boxes = seen.map(g => g.getBoundingClientRect()), hits = [];
    boxes.forEach((a, i) => { letters.forEach(l => { if (meet(a, l)) hits.push(seen[i].getAttribute('data-id') + ' on lettering'); }); boxes.slice(i + 1).forEach((b, j) => { if (meet(a, b)) hits.push(seen[i].getAttribute('data-id') + '/' + seen[i + 1 + j].getAttribute('data-id')); }); });
    const desk = svg().querySelector('.g-labels [data-id="switch-desk"]').getBoundingClientRect(), plate = svg().querySelector('[data-item="switch"][data-part="block"]').getBoundingClientRect();
    return { hits, onFloor: desk.left >= plate.left - 1 && desk.right <= plate.right + 1 };`;
  const wide = await d.ev<{ hits: string[]; onFloor: boolean }>(`${S42} await tick(1600); ${check}`);
  assert.deepEqual(wide, { hits: [], onFloor: true }, 'the default fit');
  const small = await d.ev<{ hits: string[]; onFloor: boolean }>(`${S42} el.style.width = '420px'; el.style.height = '300px'; await tick(400); ${check}`);
  assert.deepEqual(small, { hits: [], onFloor: true }, 'a 420 px element');
}));

// (0.49.1) a group's building as a host draws it (members folded into "+N" in the floors' names, empty desks that report
// to the group's manager, the group's own floor of resources), and with its workers drawn: opened all, at the default fit and small
const GROUP_LABELS = JSON.parse(readFileSync(new URL('./fixtures/stack/group-labels.stack.json', import.meta.url), 'utf8'));
const GROUP_FOLDED = { ...GROUP_LABELS, floors: GROUP_LABELS.floors.map((f: { id: string; label: string; members?: unknown[]; resources?: { id: string }[] }) => ({ ...f, label: f.id === 'engine' ? 'engine · +4' : f.id === 'town' ? 'town · +1' : f.label, ...(f.members ? { members: [] } : {}), ...(f.resources ? { resources: f.resources.filter(r => r.id !== 'edsrv') } : {}) })) };
test('a stack\'s words (0.49.1): each over its own floor (never another), on no lettering, label or higher slab, an empty desk\'s within its floor; a group as a host draws it, small too', opts, page(`<isometric-diagram mode="light" opening="all" open></isometric-diagram>`, async d => {
  // true shapes on screen: a shape's own box through its whole transform (getScreenCTM), and two convex shapes meet by separating axes
  const check = `const quad = e => { const b = e.getBBox(), m = e.getScreenCTM(); return [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(([x, y]) => { const q = new DOMPoint(x, y).matrixTransform(m); return [q.x, q.y]; }); };
    const poly = e => { const m = e.getScreenCTM(); return e.getAttribute('points').trim().split(/\\s+/).map(t => { const [x, y] = t.split(',').map(Number), q = new DOMPoint(x, y).matrixTransform(m); return [q.x, q.y]; }); };
    const rq = r => [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]];
    const meet = (A, B) => { for (const P of [A, B]) for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length], nx = q[1] - P[i][1], ny = P[i][0] - q[0], l = Math.hypot(nx, ny) || 1; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of A) { const v = (p[0] * nx + p[1] * ny) / l; a0 = Math.min(a0, v); a1 = Math.max(a1, v); } for (const p of B) { const v = (p[0] * nx + p[1] * ny) / l; b0 = Math.min(b0, v); b1 = Math.max(b1, v); } if (a1 <= b0 + 1 || b1 <= a0 + 1) return false; } return true; };
    const fl = e => { for (let x = e; x && x !== svg(); x = x.parentElement) { const c = [...x.classList].find(c => /^st-f\\d+$/.test(c)); if (c) return Number(c.slice(4)); } };
    const slabs = new Map(); for (const t of svg().querySelectorAll('[data-part="block"] .blk > polygon.top')) { const k = fl(t), q = poly(t), ar = Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)); if (k !== undefined && (!slabs.has(k) || slabs.get(k).ar < ar)) slabs.set(k, { ar, top: q, faces: [...t.parentElement.querySelectorAll('polygon')].map(poly) }); }
    const inside = (P, [x, y]) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    const seen = [...svg().querySelectorAll('.g-labels [data-part="label"] > g')].filter(g => { const l = g.closest('[class*="st-lab"]'); return (!l || +getComputedStyle(l).opacity > 0.5) && g.getBoundingClientRect().width > 0; });
    const letters = [...svg().querySelectorAll('[data-lettering] text')].filter(t => (t.textContent || '').trim()).map(quad), hits = [];
    seen.forEach((g, i) => { const a = g.getBoundingClientRect(), id = g.getAttribute('data-id'), k = fl(g), foot = [(a.left + a.right) / 2, a.bottom];
      if (letters.some(l => meet(rq(a), l))) hits.push(id + ' on lettering');
      seen.slice(i + 1).forEach(h => { if (meet(rq(a), rq(h.getBoundingClientRect()))) hits.push(id + '/' + h.getAttribute('data-id')); });
      const higher = [...slabs].filter(([j]) => j > k);
      if ([...slabs].some(([j, s]) => j !== k && s.faces.some(f => inside(f, foot)))) hits.push(id + ' off its floor, on another');
      if (id.endsWith('-desk') && higher.some(([, s]) => s.faces.some(f => meet(rq(a), f)))) hits.push(id + ' on a higher slab'); });
    return { hits, labels: seen.length };`;
  for (const [what, model] of [['folded', GROUP_FOLDED], ['workers', GROUP_LABELS]] as const) {
    await d.ev(`${S42} el.style.width = ''; el.style.height = ''; el.stack = ${JSON.stringify(model)};`);
    await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .g-labels text')`, 'drawn');
    for (const [w, h] of [[0, 0], [480, 330], [360, 250]]) {
      const got = await d.ev<{ hits: string[]; labels: number }>(`${S42} ${w ? `el.style.width = '${w}px'; el.style.height = '${h}px';` : ''} await tick(${w ? 400 : 1600}); ${check}`);
      assert.deepEqual(got.hits, [], `${what}, ${w ? w + ' px' : 'the default fit'}`);
      assert.ok(got.labels >= (what === 'folded' ? 6 : 12), `${what}: every label shows (${got.labels})`);
    }
  }
}));

// (0.49.2) a floor's manager stands at the back of its team, in front of the slab above's overhang by as much as it is tall
test('nothing under a slab (0.49.2): with a floor open, none of its agents, nor any name, is under a higher floor\'s slab; each floor alone, and all', opts, page(`<isometric-diagram mode="light" opening="one" open="engine"></isometric-diagram>`, async d => {
  const check = (open: string, opening: string) => `${S42} el.setAttribute('opening', '${opening}'); el.setAttribute('open', '${open}'); await tick(2600);
    const quad = e => { const b = e.getBBox(), m = e.getScreenCTM(); return [[b.x + 2, b.y + 2], [b.x + b.width - 2, b.y + 2], [b.x + b.width - 2, b.y + b.height - 2], [b.x + 2, b.y + b.height - 2]].map(([x, y]) => { const q = new DOMPoint(x, y).matrixTransform(m); return [q.x, q.y]; }); };
    const poly = e => { const m = e.getScreenCTM(); return e.getAttribute('points').trim().split(/\\s+/).map(t => { const [x, y] = t.split(',').map(Number), q = new DOMPoint(x, y).matrixTransform(m); return [q.x, q.y]; }); };
    const rq = r => [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]];
    const meet = (A, B) => { for (const P of [A, B]) for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length], nx = q[1] - P[i][1], ny = P[i][0] - q[0], l = Math.hypot(nx, ny) || 1; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of A) { const v = (p[0] * nx + p[1] * ny) / l; a0 = Math.min(a0, v); a1 = Math.max(a1, v); } for (const p of B) { const v = (p[0] * nx + p[1] * ny) / l; b0 = Math.min(b0, v); b1 = Math.max(b1, v); } if (a1 <= b0 + 1 || b1 <= a0 + 1) return false; } return true; };
    const fl = e => { for (let x = e; x && x !== svg(); x = x.parentElement) { const c = [...x.classList].find(c => /^st-f\\d+$/.test(c)); if (c) return Number(c.slice(4)); } };
    const slabs = new Map(); for (const t of svg().querySelectorAll('[data-part="block"] .blk > polygon.top')) { const k = fl(t), q = poly(t), ar = Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)); if (k !== undefined && (!slabs.has(k) || slabs.get(k).ar < ar)) slabs.set(k, { ar, faces: [...t.parentElement.querySelectorAll('polygon')].map(poly) }); }
    const ids = ${JSON.stringify(GROUP_LABELS.floors.map((f: { id: string }) => f.id))}, openK = '${opening}' === 'all' ? -1 : ids.indexOf('${open}'), hits = [];
    for (const a of svg().querySelectorAll('.g-blocks [data-agent]:not(.st-late)')) { const k = fl(a); if (k === undefined || k >= ids.length || (openK >= 0 && k !== openK)) continue;
      if ([...slabs].some(([j, s]) => j > k && s.faces.some(f => meet(quad(a), f)))) hits.push('agent ' + a.getAttribute('data-agent')); }
    for (const g of svg().querySelectorAll('.g-labels [data-part="label"] > g')) { const l = g.closest('[class*="st-lab"]'); if (l && +getComputedStyle(l).opacity <= 0.5) continue; const k = fl(g); if (k === undefined) continue;
      if ([...slabs].some(([j, s]) => j > k && s.faces.some(f => meet(rq(g.getBoundingClientRect()), f)))) hits.push('name ' + g.getAttribute('data-id')); }
    return hits;`;
  await d.ev(`${S42} el.stack = ${JSON.stringify(GROUP_LABELS)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .g-labels text')`, 'drawn');
  for (const [open, opening] of [['engine', 'one'], ['town', 'one'], ['switch', 'one'], ['', 'all']] as const)
    assert.deepEqual(await d.ev<string[]>(check(open, opening)), [], `${opening} ${open}`);
}));

test('a building in a show, stepped (0.48.0): next moves to it staged (floors first, the members after); back moves back the same way; a scrub cuts', opts, page(`<isometric-diagram mode="light" controls></isometric-diagram>`, async d => {
  const show = { show: 1, timeline: [{ say: 'the town', opening: 'all', open: true, hold: '2s' }, { say: 'a floor of its own', building: 'split', hold: '4s' }] };
  await d.ev(`${S42} el.objects = ${JSON.stringify(SPLIT.base.objects)}; el.stack = ${JSON.stringify(SPLIT.base.model)};
    el.buildings = { split: { model: ${JSON.stringify(SPLIT.split.model)}, objects: ${JSON.stringify(SPLIT.split.objects)}, as: ${JSON.stringify(SPLIT.as)} } }; el.show = ${JSON.stringify(show)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg [data-agent="town--builder"]')`, 'the town drawn');
  const moving = `const finite = e => e.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity && a.playState !== 'finished');`;
  // next: the floors move at once, builder waits (its walk starts halfway), then walks; settled by 2.8 s
  const fwd = await d.ev<{ calm: boolean; floorsNow: boolean; builderWaits: boolean; builderWalks: boolean; settled: boolean }>(`${S42} ${moving} el.seek(1); await tick(300); el.transport.pause(); r.querySelector('.iso-play-next, [aria-label="Next"]').click(); await tick(250);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, b = () => svg().querySelector('.g-blocks > [data-agent="team--builder"]'), at = () => new DOMMatrix(getComputedStyle(b()).transform), m0 = at();
    const floorsNow = [...svg().querySelectorAll('.g-blocks > .st-f3:not(.st-agent)')].some(e => finite(e).some(a => a.playState === 'running' && (a.effect.getComputedTiming().progress ?? 0) > 0));
    await tick(700); const m1 = at(); const builderWaits = Math.hypot(m1.e - m0.e, m1.f - m0.f) < 1;
    await tick(900); const m2 = at(); const builderWalks = Math.hypot(m2.e - m1.e, m2.f - m1.f) > 2;
    await tick(1500); const settled = !finite(b()).length;
    return { calm, floorsNow, builderWaits, builderWalks, settled };`);
  if (!fwd.calm) assert.deepEqual({ ...fwd, calm: undefined }, { calm: undefined, floorsNow: true, builderWaits: true, builderWalks: true, settled: true }, 'staged: floors first, then the members');
  // back: the same moves the other way (builder back to town, animated)
  const back = await d.ev<{ calm: boolean; town: boolean; animated: boolean }>(`${S42} ${moving} el.transport.pause(); r.querySelector('.iso-play-back, [aria-label="Back"]').click(); await tick(250);
    const g = svg().querySelector('.g-blocks > [data-agent="town--builder"]');
    return { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, town: !!g, animated: !!g && finite(g).length > 0 };`);
  assert.equal(back.town, true, 'back in the town');
  if (!back.calm) assert.equal(back.animated, true, 'back: builder walks back');
  // a scrub into the middle of the split: a cut
  const scrub = await d.ev<{ team: boolean; moving: number }>(`${S42} ${moving} await tick(3000); el.transport.pause(); el.transport.seek(4200); await tick(150);
    return { team: !!svg().querySelector('.g-blocks > [data-agent="team--builder"]'), moving: [...svg().querySelectorAll('.g-blocks > *')].filter(e => finite(e).length).length };`);
  assert.deepEqual(scrub, { team: true, moving: 0 }, 'a scrub cuts');
}));

test('agents for a host\'s own UI (0.49.0): agententer and agentleave with the agent\'s box and its screen\'s corner; el.agentBox; el.turnAgent turns it and back; the hand only while a host listens for select', opts, page(`<isometric-diagram mode="light" opening="all" open></isometric-diagram>`, async d => {
  await d.ev(`${S42} window.__ev = []; el.addEventListener('agententer', e => __ev.push(['enter', e.detail])); el.addEventListener('agentleave', e => __ev.push(['leave', e.detail]));
    el.objects = ${JSON.stringify(SPLIT.base.objects)}; el.stack = ${JSON.stringify(SPLIT.base.model)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg [data-agent="town--builder"]')`, 'drawn');
  const seen = await d.ev<{ enter: string; via: string; box: boolean; corner: boolean; plane: number[]; same: boolean; byObject: string; left: string; none: boolean; eyes: boolean }>(`${S42} await tick(400);
    const g = () => svg().querySelector('.g-blocks > [data-agent="town--builder"]');
    // (its box as the pointer reaches it: the turn that follows changes it)
    const ab = g().getBoundingClientRect(), s = g().querySelector('[data-part="screen"]').getBoundingClientRect();
    g().dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true })); await tick(50);
    const [kind, det] = __ev[0];
    const box = Math.abs(det.rect.x - ab.x) <= 1 && Math.abs(det.rect.y - ab.y) <= 1 && Math.abs(det.rect.width - ab.width) <= 1 && Math.abs(det.rect.height - ab.height) <= 1;
    const corner = Math.abs(det.screen.corner[0] - s.right) <= 1 && det.screen.corner[1] >= s.top - 1 && det.screen.corner[1] <= s.bottom + 1;
    const again = el.agentBox('town--builder'), byObject = el.agentBox('town/builder')?.modelId;   // (now: turned, so the same agent, its box near)
    el.dispatchEvent(new PointerEvent('pointerleave')); await tick(50);
    return { enter: kind, via: det.via, box, corner, plane: det.screen.plane.map(v => +v.toFixed(3)), same: again.modelId === det.modelId && Math.abs(again.rect.x - det.rect.x) <= 40, byObject, left: __ev[1]?.[0], none: el.agentBox('nobody') === undefined, eyes: typeof det.eyes === 'string' && typeof det.chat === 'string' };`);
  assert.deepEqual(seen, { enter: 'enter', via: 'pointer', box: true, corner: true, plane: [0.866, 0.5], same: true, byObject: 'town--builder', left: 'leave', none: true, eyes: true });
  const turned = await d.ev<{ turned: boolean; back: boolean }>(`${S42} await tick(1600); const g = () => svg().querySelector('.g-blocks > [data-agent="town--builder"]'), was = g().innerHTML;
    el.turnAgent('town/builder', true); await tick(900); const turned = g().innerHTML !== was;
    el.turnAgent('town/builder', false); await tick(900); return { turned, back: g().innerHTML === was };`);
  assert.deepEqual(turned, { turned: true, back: true }, 'turned to the viewer and back');
  const hand = await d.ev<string[]>(`${S42} const g = () => svg().querySelector('.g-blocks > [data-agent="town--builder"]'), c = () => getComputedStyle(g()).cursor, floor = () => getComputedStyle(svg().querySelector('[data-floor]')).cursor;
    const out = [c(), floor()]; const l = () => {}; el.addEventListener('select', l); out.push(c()); el.removeEventListener('select', l); out.push(c()); return out;`);
  assert.deepEqual(hand, ['auto', 'pointer', 'pointer', 'auto'], 'the hand on an agent only while a host listens; on a floor always');
}));

test('a show inline (0.49.0): the element\'s script holds a show bundle ({ stack, objects, buildings, show }), played with no script of the page\'s own', opts, async () => {
  const bundleYaml = (await import('yaml')).stringify({ stack: SPLIT.base.model, objects: SPLIT.base.objects, buildings: { split: { model: SPLIT.split.model, objects: SPLIT.split.objects, as: SPLIT.as } }, show: { show: 1, timeline: [{ say: 'the town', opening: 'all', open: true, hold: '2s' }, { say: 'a floor of its own', building: 'split', hold: '3s' }] } });
  await page(`<isometric-diagram mode="light" controls><script type="text/yaml">\n${bundleYaml}</script></isometric-diagram>`, async d => {
    await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg [data-agent="town--builder"]')`, 'the inline show drawn');
    const seen = await d.ev<{ beats: number; split: boolean }>(`${S42} const beats = el.transport.timeline.beats.length; el.seek(2); await tick(3200); return { beats, split: !!svg().querySelector('.g-blocks > [data-agent="team--builder"]') };`);
    assert.deepEqual(seen, { beats: 2, split: true });
  })();
});

test('role words (0.49.0): the host\'s words on the platforms\' edges show where they reach their readable size (10 px a member\'s, 11 a lead\'s) and are left off where they don\'t; the lead faces its team', opts, page(`<isometric-diagram mode="light" opening="all" open></isometric-diagram>`, async d => {
  const m = structuredClone(SPLIT.base.model) as Record<string, any>; m.words.roles = { member: 'worker', manager: 'manager', groupManager: 'group manager' };
  await d.ev(`${S42} el.style.width = '1600px'; el.style.height = '1400px'; el.objects = ${JSON.stringify(SPLIT.base.objects)}; el.stack = ${JSON.stringify(m)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg .st-role')`, 'drawn');
  const seen = (`const words = [...svg().querySelectorAll('.st-role')], k = (() => { const c = svg().getScreenCTM(); return Math.hypot(c.a, c.b); })();
    return words.map(g => ({ shown: g.style.display !== 'none', px: parseFloat(g.querySelector('text').getAttribute('font-size')) * k, min: +g.getAttribute('data-min') }));`);
  const big = await d.ev<{ shown: boolean; px: number; min: number }[]>(`${S42} await tick(800); ${seen}`);
  assert.ok(big.length >= 4 && big.every(w => w.shown === w.px >= w.min - 0.01), 'shown exactly where readable (large)');
  const small = await d.ev<{ shown: boolean; px: number; min: number }[]>(`${S42} el.style.width = '420px'; el.style.height = '320px'; await tick(800); ${seen}`);
  assert.ok(small.every(w => w.shown === w.px >= w.min - 0.01) && small.some(w => !w.shown), 'left off where they can\'t reach their size (small)');
}));

const GROUP = await (async () => (await import('./fixtures/stack/group.ts')).twoBecomeOne())();
test('a block in a show (0.49.0): two workspaces, each its own building, become a group: their floors move from their buildings into one stack, the roof and its manager come down onto it; back, they part again', opts, page(`<isometric-diagram mode="light" controls></isometric-diagram>`, async d => {
  const show = { show: 1, timeline: [{ say: 'two workspaces', building: 'apart', hold: '2s' }, { say: 'a group', building: 'group', hold: '4s' }] };
  await d.ev(`${S42} el.stack = ${JSON.stringify(GROUP.group)}; el.buildings = { apart: { block: ${JSON.stringify(GROUP.apart)} }, group: { model: ${JSON.stringify(GROUP.group)} } }; el.show = ${JSON.stringify(show)};`);
  await d.until(`!!document.querySelector('isometric-diagram').shadowRoot.querySelector('.iso-play-stage svg[data-block] .st-b1')`, 'the two buildings drawn');
  const apart = await d.ev<{ buildings: number; agents: string[] }>(`${S42} await tick(300); return { buildings: svg().querySelectorAll('.st-b').length, agents: [...svg().querySelectorAll('.st-b .st-agent')].map(g => g.getAttribute('data-agent')).sort() };`);
  assert.equal(apart.buildings, 2, 'apart: two buildings');
  assert.ok(apart.agents.includes('engine--lead') && apart.agents.includes('town--mayor'), 'each with its manager and workers');
  const moving = `const finite = e => e.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity && a.playState !== 'finished');`;
  const fwd = await d.ev<{ calm: boolean; block: boolean; roof: boolean; moving: boolean; settled: boolean; gm: boolean }>(`${S42} ${moving} el.transport.pause(); r.querySelector('.iso-play-next, [aria-label="Next"]').click(); await tick(500);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, roof = !!svg().querySelector('.g-blocks > [data-agent="studio--gm"], .g-blocks > .st-agent');
    const moving = [...svg().querySelectorAll('.g-blocks > *')].some(e => finite(e).length);
    await tick(3000); const settled = ![...svg().querySelectorAll('.g-blocks > *')].some(e => finite(e).length);
    return { calm, block: svg().hasAttribute('data-block'), roof, moving, settled, gm: !!svg().querySelector('.g-blocks > .st-agent[data-agent$="gm"]') };`);
  assert.equal(fwd.block, false, 'a stack now');
  assert.equal(fwd.gm, true, 'the group\'s manager on the roof');
  if (!fwd.calm) assert.deepEqual([fwd.moving, fwd.settled], [true, true], 'moved, then settled');
  const back = await d.ev<{ block: boolean; buildings: number }>(`${S42} el.transport.pause(); r.querySelector('.iso-play-back, [aria-label="Back"]').click(); await tick(3200); return { block: svg().hasAttribute('data-block'), buildings: svg().querySelectorAll('.st-b').length };`);
  assert.deepEqual(back, { block: true, buildings: 2 }, 'back: apart again');
}));
