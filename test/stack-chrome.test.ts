// (0.36.0) A stack mounted live in Chrome (src/iso-systems/stack/mount.ts): update(model) animates only what changed (its old
// look fades off it), what came fades in and what went fades out, and nothing that stayed is touched; open and close; an
// initial floor, the first of the host's that is a floor; the pose (out by its depth less the headroom, names shown); clicks (select, open, ask the host),
// Enter and Escape, the floors as buttons; setMode('all'); under reduced motion every change is at once. In the serial part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bundlePage, drivePage } from './adapters/page-driver.ts';
// @ts-ignore plain JS helper
import { chromePath } from '../scripts/chrome.mjs';

let chrome: string | undefined;
try { chrome = chromePath(); } catch { chrome = undefined; }
// (0.49.0) where a pose puts a floor, from the model's own geometry (deeper floors with their rows, 0.7 platforms), not a constant:
// the transform the pose gives floor k, and a check that a floor out is just clear of the floor above (it comes out by the
// floor's depth less the headroom, so the floor above overhangs it by the headroom: 1.4, as before)
import { readFileSync } from 'node:fs';
const { stackDocument, blockDrawing, openPose } = await import('../src/iso-systems/stack/index.ts');
const { poseValues } = await import('../src/iso-systems/stack/pose.ts');
const NEUTRAL = JSON.parse(readFileSync(new URL('./fixtures/stack/neutral.stack.json', import.meta.url), 'utf8')), NEUTRAL_BLOCK = JSON.parse(readFileSync(new URL('./fixtures/stack/neutral.block.json', import.meta.url), 'utf8'));
const SG = stackDocument(NEUTRAL).geo, BG = blockDrawing(NEUTRAL_BLOCK).geo.stacks;
const want = (g: typeof SG, pose: ReturnType<typeof openPose>, k: number, mode: 'one' | 'all') => { const m = /translate\(([-\d.]+)px,([-\d.]+)px\)/.exec(poseValues(g, pose, mode)[`st-f${k}`].transform)!; return [Number(m[1]), Number(m[2])]; };
const at = (t: string) => { const m = /matrix\(1, 0, 0, 1, ([-\d.]+), ([-\d.]+)\)/.exec(t); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };
const near = (t: string, w: number[]) => { const g = at(t); return Math.abs(g[0] - w[0]) < 0.6 && Math.abs(g[1] - w[1]) < 0.6; };
const clearOfAbove = (g: typeof SG) => Math.abs((g.D - (g.D - (g.H - g.T))) - 1.4) < 1e-9;

test('a stack live: update animates the difference only; opening, clicks and keys, setMode; reduced motion at once', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const js = (await bundlePage('test/adapters/stack-page.ts', ['../src/iso-systems/schema.json'])).outputFiles[0].contents;
  const html = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0} #s svg{width:900px;display:block}</style></head><body><div id="s"></div><script type="module" src="page.js"></script></body></html>';
  for (const motion of ['no-preference', 'reduce']) await drivePage(chrome!, js, '__stack', async ({ ev, until, cdp }) => {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
    await until(`document.title === 'ready'`, 'the page');
    // the first floor: the first of the host's ids that is a floor
    const first = await ev<string | undefined>(`const S = window.__stack; window.m = S.model(); window.s = S.mount(document.getElementById('s'), m, { initialOpen: ['nowhere', 'diagrams'] }); return s.opened;`);
    assert.equal(first, 'diagrams');
    await ev(`await tick(1100);`);
    const shown = (sel: string) => ev<number>(`return Number(getComputedStyle(document.querySelector('#s ${sel}')).opacity);`);
    assert.equal(await shown('[data-item="h-motion"][data-part="label"]'), 1, 'the open floor shows its names');
    assert.equal(await shown('[data-item="h-chat"][data-part="label"]'), 0, 'a closed one hides its own');
    assert.ok(near(await ev<string>(`return getComputedStyle(document.querySelector('#s .st-f2')).transform;`), want(SG, openPose(SG, 'one', 2), 2, 'one')), 'out by its depth less the headroom');
    assert.ok(clearOfAbove(SG), 'just clear of the floor above: it overhangs by the headroom, 1.4');
    // one member's state changes: its ring and glyph change, and only they; nothing else is replaced or animated
    const r = await ev<{ animated: string[]; ghosts: number; sameEditor: boolean; tone: string | null }>(`
      const before = document.querySelector('#s [data-item="h-editor-plinth"]').outerHTML;
      m.floors[2].members[1].state = 'Working'; s.update(m);
      const anims = document.getElementById('s').getAnimations({ subtree: true });
      const keys = anims.map(a => { const e = a.effect.target; return e.getAttribute('data-ring') ?? e.getAttribute('data-glyph') ?? e.getAttribute('data-item') ?? '?'; });
      return { animated: [...new Set(keys)].sort(), ghosts: anims.length, sameEditor: document.querySelector('#s [data-item="h-editor-plinth"]').outerHTML === before, tone: document.querySelector('#s [data-ring="h-motion"]').getAttribute('data-tone') };`);
    assert.equal(r.tone, 'working', 'drawn in its new tone');
    assert.equal(r.sameEditor, true, 'what did not change is as it was');
    if (motion === 'reduce') assert.equal(r.ghosts, 0, 'reduced motion: at once');
    else assert.deepEqual(r.animated, ['h-motion'], 'only the changed member: its ring and glyph fade');
    // a member comes and one goes: the one fades in, the other out; others stay put
    const c = await ev<{ animated: string[]; same: boolean }>(`
      const before = document.querySelector('#s [data-item="h-editor-plinth"]').outerHTML;
      m.floors[2].members.splice(2, 1); m.floors[2].members.push({ id: 'h-new', name: 'new', role: 'member', state: 'Ready' }); s.update(m);
      const keys = document.getElementById('s').getAnimations({ subtree: true }).map(a => { const e = a.effect.target; return (e.getAttribute('data-item') ?? e.getAttribute('data-ring') ?? e.getAttribute('data-glyph') ?? '?').replace(/-(plinth|badge)$/, ''); });
      return { animated: [...new Set(keys)].sort(), same: document.querySelector('#s [data-item="h-editor-plinth"]').outerHTML === before };`);
    assert.equal(c.same, true, 'the editor stays where it was');
    if (motion !== 'reduce') { assert.ok(c.animated.includes('h-new'), 'the new one fades in'); assert.ok(c.animated.includes('h-town'), 'the one that went fades out'); assert.ok(!c.animated.includes('h-editor'), 'the editor is not animated'); }
    // clicks: a member selects; a floor opens; a second click on the open floor asks the host; keys: Enter, Escape
    const k = await ev<{ selected: string[]; opened: string[]; after: string | undefined; esc: string | null; key: string | undefined }>(`
      window.sel = []; window.ope = []; s.dispose();
      window.s = __stack.mount(document.getElementById('s'), m, { onSelect: id => sel.push(id), onOpen: id => ope.push(id), move: 50 });
      document.querySelector('#s [data-item="h-editor"][data-part="block"] *').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const chat = document.querySelector('#s [data-item="chat"][data-part="block"]');
      chat.querySelector('*').dispatchEvent(new MouseEvent('click', { bubbles: true })); await tick(120);
      const after = s.opened;
      chat.querySelector('*').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      chat.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick(120);
      const esc = s.opened ?? null;
      const lobby = document.querySelector('#s [data-item="diagrams"][data-part="block"]'); lobby.focus();
      lobby.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await tick(120);
      return { selected: sel, opened: ope, after, esc, key: s.opened };`);
    assert.deepEqual(k, { selected: ['h-editor'], opened: ['chat'], after: 'chat', esc: null, key: 'diagrams' });
    assert.deepEqual(await ev<string[]>(`return [...document.querySelectorAll('#s [role="button"]')].map(e => e.getAttribute('aria-label'));`), ['B · SERVICES AND SCHEDULES', 'G · LOBBY', '1 · DIAGRAMS', '2 · CHAT', '3 · ACCEPTANCE · DOWN'], 'the floors as buttons, bottom up, named by their lettering');
    // setMode('all'): the staircase, every floor below the roof out (the base furthest), the roof where it was
    const all = await ev<{ mode: string; base: string; roof: string }>(`s.setMode('all'); await tick(${motion === 'reduce' ? 50 : 1700});
      const tf = sel => getComputedStyle(document.querySelector('#s ' + sel)).transform;
      return { mode: s.mode, base: tf('.st-f0'), roof: tf('.st-f5') };`);
    assert.equal(all.mode, 'all'); assert.ok(near(all.base, want(SG, openPose(SG, 'all'), 0, 'all')), 'the base out furthest, and (0.39.1) down a station a floor'); assert.match(all.roof, /none|matrix\(1, 0, 0, 1, 0, 0\)/);
    if (motion === 'reduce') assert.equal(await ev<number>(`s.close(); return document.getElementById('s').getAnimations({ subtree: true }).length;`), 0, 'reduced motion: nothing moves, it is there');
    await ev(`s.dispose();`);
    assert.equal(await ev<string>(`return document.getElementById('s').innerHTML;`), '');
  }, '1000,1000', { html, csp: null });
});

// (0.38.0) A block live (src/iso-systems/stack/block-mount.ts): one building open at a time, each building posed in its own
// scope; a click on another building's floor moves the opening there; a second click asks the host with both ids; a member
// across the street selects; update keeps the opening and fades only what changed; setMode('all') hides what is across the
// street while the staircase is out over it; Escape closes.
// (0.40.1) Live, each member wears its avatar; an update that changes it changes what it wears.
test('a stack live (0.40.1): each member its avatar; an update changes it', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const js = (await bundlePage('test/adapters/stack-page.ts', ['../src/iso-systems/schema.json'])).outputFiles[0].contents;
  const html = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0} #s svg{width:900px;display:block}</style></head><body><div id="s"></div><script type="module" src="page.js"></script></body></html>';
  await drivePage(chrome!, js, '__stack', async ({ ev, until }) => {
    await until(`document.title === 'ready'`, 'the page');
    const worn = () => ev<Record<string, boolean>>(`return Object.fromEntries(window.ids.map(id => [id, !!document.querySelector('#s [data-item="' + id + '"][data-part="block"] > .orb')]));`);
    const want = await ev<Record<string, boolean>>(`const S = window.__stack; window.m = S.model(); const W = ['orb', 'session', undefined]; let i = 0; window.ids = []; const all = () => m.floors.flatMap(f => [f.manager, ...(f.members ?? [])]).filter(Boolean);
      for (const x of all()) { const a = W[i++ % W.length]; if (a) x.avatar = a; else delete x.avatar; ids.push(x.id); }
      window.s = S.mount(document.getElementById('s'), m, {}); return Object.fromEntries(all().map(x => [x.id, x.avatar === 'orb']));`);
    assert.ok(Object.values(want).some(Boolean) && Object.values(want).some(x => !x), 'some of each');
    assert.deepEqual(await worn(), want, 'mounted');
    const first = await ev<string>(`const x = m.floors.flatMap(f => [f.manager, ...(f.members ?? [])]).find(x => x && x.avatar === 'orb'); delete x.avatar; s.update(m); await tick(600); return x.id;`);
    assert.deepEqual(await worn(), { ...want, [first]: false }, 'the orb taken off: the session box');
  }, '1000,900', { html, csp: null });
});

test('a block live: one building open at a time, clicks across buildings and the street, update, setMode', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const js = (await bundlePage('test/adapters/stack-page.ts', ['../src/iso-systems/schema.json'])).outputFiles[0].contents;
  const html = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0} #b svg{width:1400px;display:block}</style></head><body><div id="b"></div><script type="module" src="page.js"></script></body></html>';
  for (const motion of ['no-preference', 'reduce']) await drivePage(chrome!, js, '__stack', async ({ ev, until, cdp }) => {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
    await until(`document.title === 'ready'`, 'the page');
    const tf = (b: number, k: number) => `getComputedStyle(document.querySelector('#b .st-b${b} .st-f${k}')).transform`;
    const r = await ev<Record<string, unknown>>(`
      window.sel = []; window.ope = [];
      const S = window.__stack; window.m = S.block();
      window.b = S.mountBlock(document.getElementById('b'), m, { initialOpen: { building: 'ours', floor: 'diagrams' }, move: 50, onSelect: id => sel.push(id), onOpen: (x, f) => ope.push(x + '/' + f) });
      await tick(200);
      const first = { opened: b.opened, ours: ${tf(0, 2)}, other: ${tf(1, 0)} };
      // a floor of the other building: the opening moves there
      document.querySelector('#b [data-building="other"] [data-item="o-lanes"][data-part="block"] *').dispatchEvent(new MouseEvent('click', { bubbles: true })); await tick(200);
      const moved = { opened: b.opened, ours: ${tf(0, 2)}, other: ${tf(1, 1)} };
      document.querySelector('#b [data-building="other"] [data-item="o-lanes"][data-part="block"] *').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      document.querySelector('#b [data-item="gm"] *').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      document.querySelector('#b [data-building="ours"] [data-item="h-editor"] *').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return { first, moved, sel, ope, buttons: [...document.querySelectorAll('#b [role="button"]')].map(e => e.getAttribute('aria-label')) };`);
    assert.deepEqual((r.first as Record<string, unknown>).opened, { building: 'ours', floor: 'diagrams' });
    assert.ok(near((r.first as Record<string, string>).ours, want(BG[0].geo, openPose(BG[0].geo, 'one', 2), 2, 'one')) && clearOfAbove(BG[0].geo), 'ours: its floor 2 out, just clear of the floor above');
    assert.match((r.first as Record<string, string>).other, /none|matrix\(1, 0, 0, 1, 0, 0\)/, 'the other building closed');
    assert.deepEqual((r.moved as Record<string, unknown>).opened, { building: 'other', floor: 'o-lanes' });
    assert.match((r.moved as Record<string, string>).ours, /none|matrix\(1, 0, 0, 1, 0, 0\)/, 'ours closed again');
    assert.ok(near((r.moved as Record<string, string>).other, want(BG[1].geo, openPose(BG[1].geo, 'one', 1), 1, 'one')), 'the other building\'s floor out');
    assert.deepEqual(r.ope, ['other/o-lanes'], 'a second click asks the host, with the building');
    assert.deepEqual(r.sel, ['gm', 'h-editor'], 'members across the street and in a building select');
    assert.deepEqual((r.buttons as string[]).slice(0, 2), ['our group: B · SERVICES AND SCHEDULES', 'our group: G · LOBBY'], 'the floors as buttons, building by building, bottom up');
    assert.equal((r.buttons as string[]).at(-1), 'another group: 2 · LANES');
    // update: the opening is kept; only the changed member fades
    const u = await ev<{ opened: unknown; animated: string[] }>(`
      m.buildings[1].stack.floors[1].members[0].state = 'Needs you'; b.update(m);
      const anims = document.getElementById('b').getAnimations({ subtree: true }).filter(a => a.effect.getKeyframes().some(k => 'opacity' in k));
      return { opened: b.opened, animated: [...new Set(anims.map(a => { const e = a.effect.target; return e.getAttribute('data-ring') ?? e.getAttribute('data-glyph') ?? e.getAttribute('data-item') ?? '?'; }))].sort() };`);
    assert.deepEqual(u.opened, { building: 'other', floor: 'o-lanes' });
    if (motion === 'reduce') assert.deepEqual(u.animated, []); else assert.deepEqual(u.animated, ['o-h2']);
    // all: the building that was open opens as a staircase; what is across the street loses its names
    const a = await ev<{ mode: string; opened: unknown; base: string; under: number; esc: unknown }>(`
      b.setMode('all'); await tick(${motion === 'reduce' ? 50 : 1500});
      const out = { mode: b.mode, opened: b.opened, base: ${tf(1, 0)}, under: Number(getComputedStyle(document.querySelector('#b .st-under')).opacity) };
      document.querySelector('#b [data-building="other"] [data-item="o-design"][data-part="block"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick(100);
      return { ...out, esc: b.opened ?? null };`);
    assert.equal(a.mode, 'all'); assert.deepEqual(a.opened, { building: 'other' });
    assert.ok(near(a.base, want(BG[1].geo, openPose(BG[1].geo, 'all'), 0, 'all')), 'the other building\'s base out, and (0.39.1) down a station a floor');
    assert.equal(a.under, 0, 'across the street, unnamed under the staircase');
    assert.equal(a.esc, null, 'Escape closes');
    if (motion === 'reduce') assert.equal(await ev<number>(`b.open('ours'); return document.getElementById('b').getAnimations({ subtree: true }).length;`), 0);
    await ev(`b.dispose();`);
  }, '1400,1200', { html, csp: null });
});

// (0.38.0) The stack's export playing in Chrome: as a floor comes out, the names on it come with it (an element matched by two
// animated rules plays only the later one, which once left the names behind); under reduced motion nothing plays.
test('the stack exported: a floor\'s names move with it while it plays', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const { renderStackAnimatedSvg } = await import('../src/iso-systems/stack/index.ts');
  const { readFileSync } = await import('node:fs');
  const MODEL = JSON.parse(readFileSync(new URL('./fixtures/stack/neutral.stack.json', import.meta.url), 'utf8'));
  const THEME = readFileSync(new URL('../themes/default.yaml', import.meta.url), 'utf8');
  const { svg, duration } = renderStackAnimatedSvg(MODEL, { theme: THEME, opening: 'one' });
  const js = new TextEncoder().encode('document.title = "ready"; window.__none = {};');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0} svg{width:900px;display:block}</style></head><body>${svg}<script type="module" src="page.js"></script></body></html>`;
  for (const motion of ['no-preference', 'reduce']) await drivePage(chrome!, js, '__none', async ({ ev, until, cdp }) => {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
    await until(`document.title === 'ready'`, 'the page');
    const r = await ev<{ n: number; plate: number; label: number }>(`
      const anims = document.getAnimations(), at = t => { for (const a of anims) { a.pause(); a.currentTime = t; } };
      const plate = document.querySelector('[data-item="diagrams"][data-part="block"]'), label = document.querySelector('[data-item="h-editor"][data-part="label"]');
      const x = e => e.getBoundingClientRect().left;
      at(0); const p0 = x(plate), l0 = x(label);
      let best = { plate: 0, label: 0 };
      for (let t = 0; t < ${duration}; t += 250) { at(t); const d = x(plate) - p0; if (Math.abs(d) > Math.abs(best.plate)) best = { plate: d, label: x(label) - l0 }; }
      return { n: anims.length, ...best };`);
    if (motion === 'reduce') { assert.equal(r.n, 0, 'reduced motion: nothing plays'); return; }
    assert.ok(r.n > 0 && r.plate < -40, `the floor comes out (${r.plate.toFixed(1)} px)`);
    assert.ok(Math.abs(r.label - r.plate) < 0.5, `its names with it (${r.label.toFixed(1)} px against ${r.plate.toFixed(1)} px)`);
  }, '1000,1000', { html, csp: null });
});

// (0.39.0) The block's export playing in Chrome: as a building's floor comes out, the names on that floor come with it (an
// element matched by two animated rules plays only the later one, which once left the names behind), and under reduced motion
// nothing plays.
test('the block exported: a floor\'s names move with it while it plays', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const { renderBlockAnimatedSvg } = await import('../src/iso-systems/stack/index.ts');
  const { readFileSync } = await import('node:fs');
  const BLOCK = JSON.parse(readFileSync(new URL('./fixtures/stack/neutral.block.json', import.meta.url), 'utf8'));
  const THEME = readFileSync(new URL('../themes/default.yaml', import.meta.url), 'utf8');
  const { svg, duration } = renderBlockAnimatedSvg(BLOCK, { theme: THEME, opening: 'one' });
  const js = new TextEncoder().encode('document.title = "ready"; window.__none = {};');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0} svg{width:1400px;display:block}</style></head><body>${svg}<script type="module" src="page.js"></script></body></html>`;
  for (const motion of ['no-preference', 'reduce']) await drivePage(chrome!, js, '__none', async ({ ev, until, cdp }) => {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
    await until(`document.title === 'ready'`, 'the page');
    const r = await ev<{ n: number; plate: number; label: number }>(`
      const anims = document.getAnimations(), at = t => { for (const a of anims) { a.pause(); a.currentTime = t; } };
      const plate = document.querySelector('[data-building="ours"] [data-item="diagrams"][data-part="block"]'), label = document.querySelector('[data-building="ours"] [data-item="h-editor"][data-part="label"]');
      const x = e => e.getBoundingClientRect().left;
      at(0); const p0 = x(plate), l0 = x(label);
      let best = { plate: 0, label: 0 };
      for (let t = 0; t < ${duration}; t += 250) { at(t); const d = x(plate) - p0; if (Math.abs(d) > Math.abs(best.plate)) best = { plate: d, label: x(label) - l0 }; }
      return { n: anims.length, ...best };`);
    if (motion === 'reduce') { assert.equal(r.n, 0, 'reduced motion: nothing plays'); return; }
    assert.ok(r.n > 0 && r.plate < -40, `the floor comes out (${r.plate.toFixed(1)} px)`);
    assert.ok(Math.abs(r.label - r.plate) < 0.5, `its names with it (${r.label.toFixed(1)} px against ${r.plate.toFixed(1)} px)`);
  }, '1400,1000', { html, csp: null });
});

// (0.39.1) Opened every way at once, as a host shows a group: four floors, each with a manager and three helpers. Asked of
// Chrome itself (what is on top at a point): no point of any station (its plinth, its avatar) has another floor's slab over
// it, and every letter of every floor's name is on top where it is drawn. Red with 0.39.0's poses and layout.
test('a stack opened all and drawers: no station under another floor\'s slab, every floor\'s name in sight', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const { renderStackSvg } = await import('../src/iso-systems/stack/index.ts');
  const { readFileSync } = await import('node:fs');
  const FOUR = JSON.parse(readFileSync(new URL('./fixtures/stack/four-floors.stack.json', import.meta.url), 'utf8'));
  const THEME = readFileSync(new URL('../themes/default.yaml', import.meta.url), 'utf8');
  const js = new TextEncoder().encode('document.title = "ready"; window.__none = {};');
  // a page each: a still's pose is a style sheet of its own, not scoped (two on one page pose each other)
  for (const opening of ['all', 'drawers'] as const) await drivePage(chrome!, js, '__none', async ({ ev, until }) => {
    await until(`document.title === 'ready'`, 'the page');
    const r = await ev<{ opening: string; stations: number; points: number; covered: string[]; letters: number; hidden: string[] }[]>(`
      const floors = ${JSON.stringify([...FOUR.floors.map((f: { id: string }) => f.id), `${FOUR.id}-roof`])};
      const ids = ${JSON.stringify(FOUR.floors.flatMap((f: { manager: { id: string }; members: { id: string }[] }) => [f.manager, ...f.members].map(x => x.id)))};
      const out = [];
      for (const box of document.querySelectorAll('[data-opening]')) {
        const res = { opening: box.dataset.opening, stations: 0, points: 0, covered: [], letters: 0, hidden: [] };
        const floorOf = e => { const g = e.closest('[class*="st-f"]'); const k = g && /\\bst-f(\\d+)\\b/.exec(g.getAttribute('class')); return k ? Number(k[1]) : -1; };
        for (const id of ids) {
          const parts = [...box.querySelectorAll('[data-item="' + id + '"][data-part="block"], [data-item="' + id + '-plinth"][data-part="block"]')];
          if (!parts.length) continue; res.stations++;
          const k = floorOf(parts[0]);
          for (const part of parts) {
            const b = part.getBoundingClientRect();
            for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
              const x = b.left + b.width * i / 8, y = b.top + b.height * j / 8, stack = document.elementsFromPoint(x, y), mine = stack.findIndex(e => part.contains(e));
              if (mine < 0) continue; res.points++;
              const over = stack.slice(0, mine).find(e => { const it = e.closest('[data-item]'); return it && floors.includes(it.getAttribute('data-item')) && floors.indexOf(it.getAttribute('data-item')) !== k; });
              if (over) res.covered.push(id + ' under ' + over.closest('[data-item]').getAttribute('data-item'));
            }
          }
        }
        for (const t of box.querySelectorAll('[data-lettering] text')) {
          const m = t.getScreenCTM();
          for (let i = 0; i < t.getNumberOfChars(); i++) {
            if (!t.textContent[i].trim()) continue;
            const e = t.getExtentOfChar(i), p = new DOMPoint(e.x + e.width / 2, e.y + e.height * 0.6).matrixTransform(m);
            res.letters++;
            const top = document.elementFromPoint(p.x, p.y);
            if (top !== t) res.hidden.push(res.opening + ' ' + t.closest('[data-lettering]').getAttribute('data-lettering') + '[' + i + '] at ' + Math.round(p.x) + ',' + Math.round(p.y) + ' under ' + (top ? top.outerHTML.slice(0, 90) + ' in ' + (top.parentNode.parentNode.getAttribute?.('class') ?? '') + '/' + (top.parentNode.getAttribute?.('class') ?? '') : 'nothing'));
          }
        }
        out.push(res);
      }
      return out;`);
    for (const x of r) {
      assert.ok(x.stations === 16 && x.points > 400, `${x.opening}: every station sampled (${x.stations}, ${x.points} points)`);
      assert.deepEqual([...new Set(x.covered)], [], `${x.opening}: no station under another floor's slab`);
      assert.ok(x.letters >= 20, `${x.opening}: the floors' names sampled (${x.letters} letters)`);
      assert.deepEqual(x.hidden, [], `${x.opening}: every floor's name in sight`);
    }
  }, '1100,1200', { html: `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0} svg{width:1100px;display:block}</style></head><body><div data-opening="${opening}">${renderStackSvg(FOUR, { theme: THEME, opening, open: true })}</div><script type="module" src="page.js"></script></body></html>`, csp: null });
});

// (0.42.0) Members drawn as agents, exported: an export can't reorder, so an agent whose floor slides out in front of the floors
// above is painted a second time after them; while the floor is out that copy shows (and is on top of the slab above), the first
// copy hidden; back in, the other way round; and each copy moves with its floor. Mid-slide too: never both, never neither.
test('the stack of agents exported: while a floor is out its agents are on top of the slab above, back in they are under it; one copy at a time', { skip: chrome ? false : 'no Chrome', timeout: 120000 }, async () => {
  const { renderStackAnimatedSvg, stackFromSpaces } = await import('../src/iso-systems/stack/index.ts');
  const { readFileSync } = await import('node:fs');
  const F = JSON.parse(readFileSync(new URL('./fixtures/stack/studio.facts.json', import.meta.url), 'utf8'));
  const THEME = readFileSync(new URL('../themes/default.yaml', import.meta.url), 'utf8');
  const { model } = stackFromSpaces(F.group, F.spaces, { words: { emptyDesk: 'desk · empty' }, agents: {} });
  const { svg, duration } = renderStackAnimatedSvg(model, { theme: THEME, opening: 'one', cycle: ['town'] });
  const js = new TextEncoder().encode('document.title = "ready"; window.__none = {};');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0} svg{width:1000px;display:block}</style></head><body>${svg}<script type="module" src="page.js"></script></body></html>`;
  await drivePage(chrome!, js, '__none', async ({ ev, until }) => {
    await until(`document.title === 'ready'`, 'the page');
    const r = await ev<{ both: number; neither: number; outTop: boolean; inUnder: boolean; outAt: number; calm: boolean; n: number }>(`
      const anims = document.getAnimations(), at = t => { for (const a of anims) { a.pause(); a.currentTime = t; } };
      const first = document.querySelector('[data-agent="town--mayor"] > g'), late = document.querySelector('[data-late="town--mayor"] > g');
      const op = e => Number(getComputedStyle(e).opacity), plate = document.querySelector('[data-item="town"][data-part="block"]');
      const x0 = plate.getBoundingClientRect().left;
      let both = 0, neither = 0, outAt = -1, outTop = false, inUnder = false;
      const onTop = () => { const b = (op(late) > 0.5 ? late : first).querySelector('[data-part="body"]').getBoundingClientRect();
        for (let y = b.top + 2; y < b.bottom - 2; y += 3) for (let x = b.left + 2; x < b.right - 2; x += 3) { const hits = document.elementsFromPoint(x, y), me = hits.findIndex(e => e.closest('[data-agent="town--mayor"],[data-late="town--mayor"]')), slab = hits.findIndex(e => e.closest('[data-item="switch"]')); if (me >= 0 && slab >= 0) return me < slab; }
        return undefined; };
      for (let t = 0; t < ${duration}; t += 80) {
        at(t); const a = op(first), b = op(late);
        if (a > 0.5 && b > 0.5) both++; if (a < 0.5 && b < 0.5) neither++;
        const out = plate.getBoundingClientRect().left - x0 < -150;
        if (out && outAt < 0) { outAt = t; }
        if (out && b > 0.5 && onTop() === true) outTop = true;
      }
      at(0); inUnder = op(first) > 0.5 && op(late) < 0.5;
      return { both, neither, outTop, inUnder, outAt, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, n: anims.length };`);
    assert.equal(r.both, 0, 'never both copies'); assert.equal(r.neither, 0, 'never neither');
    assert.ok(r.inUnder, 'in: the first copy, with its floor');
    // (under reduced motion nothing plays: it rests closed, the first copies showing)
    if (r.calm) { assert.equal(r.n, 0, 'reduced motion: nothing plays'); return; }
    assert.ok(r.outAt > 0, 'the floor comes out');
    assert.ok(r.outTop, 'out: on top of the slab above');
  }, '1100,1000', { html, csp: null });
});
