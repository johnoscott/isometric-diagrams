// (0.50.0) The holder (src/iso-systems/holder.ts): a posed region kind (src/iso-objects/poses.ts), its grip turned by steps and
// motion documents, drawn again by svgAt and paint for each frame; and the marks it brings. examples/holder/holder.yaml is its
// proof sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import '../src/iso-systems/holder-register.ts';
import { compile } from '../src/iso-systems/compile.ts';
import { renderAnimatedSvg } from '../src/iso-systems/render.ts';
import { svgAt } from '../src/iso-objects/motion.ts';
import { bindMotion, motionOfSteps, motionSource } from '../src/iso-objects/timeline.ts';
import { iconPainter, facePainter } from '../src/iso-objects/assets.ts';
import { renderPage } from '../src/iso-viewer/page.ts';
import { playerScript } from '../src/iso-viewer/bundle.ts';
import { runtimeFor } from '../src/cli/isodiag.ts';
import { HOLDER_JAWS, HOLDER_ACTIONS, JAW_MARKS } from '../src/iso-systems/holder.ts';

const THEME = readFileSync(new URL('../themes/default.yaml', import.meta.url), 'utf8');
const SHEET = readFileSync(new URL('../examples/holder/holder.yaml', import.meta.url), 'utf8');
const ok = (src: string, o = {}) => { const c = compile(src, THEME, o); assert.equal(c.ok, true, JSON.stringify(c.diags)); return c; };
const holder = (opts: string, steps = '', extra = '') => `isodiag: 1\nscenes:\n  - id: s\n    title: T\n    regions:\n      - { id: vice, kind: holder, holder: { ${opts} }, nodes: [{ id: box, asset: block, size: [2.6, 2.6, 1.8] }] }${extra}\n${steps}`;
/** the wrappers' insides, by id and part, of a drawing */
const parts = (svg: string) => [...svg.matchAll(/<g data-item="([^"]*)" data-part="([^"]*)">/g)].map(m => `${m[1]}/${m[2]}`);
/** the drawing with a thing's wrappers emptied */
function without(svg: string, id: string): string {
  let out = '', depth = 0, skip = -1;
  for (const m of svg.matchAll(/<(\/?)[a-zA-Z][^>]*?(\/?)>|[^<]+/g)) {
    const open = m[0].startsWith('<') && !m[1] && !m[2], close = !!m[1];
    if (skip >= 0) { if (open) depth++; if (close && --depth === skip) { skip = -1; out += m[0]; } continue; }
    out += m[0];
    if (open) { if (m[0].startsWith(`<g data-item="${id}" `)) skip = depth; depth++; } else if (close) depth--;
  }
  return out;
}

test('the proof sheet compiles: every jaw shape and action, the steps, the motion and the marks, with nothing to say', () => {
  const c = ok(SHEET);
  assert.equal(c.diags.length, 0, JSON.stringify(c.diags));
  for (const j of HOLDER_JAWS) assert.ok(c.scenes.some(s => s.id === `jaw-${j}`), j);
  for (const a of HOLDER_ACTIONS.filter(a => a !== 'hinge')) assert.ok(c.scenes.some(s => s.id === `action-${a}`), a);
  assert.ok(c.scenes.find(s => s.id === 'cycle')!.motion, 'the scene\'s own motion binds');
  for (const s of c.scenes.filter(s => s.rendered.poses?.vice)) {
    assert.deepEqual(parts(s.rendered.svg).filter(p => p.startsWith('vice/')).sort(), ['vice/block', 'vice/frame', 'vice/jaw-1', 'vice/jaw-2', 'vice/name'], s.id);
    if (s.id !== 'action-slide') assert.match(s.rendered.svg, /<clipPath id="[^"]*vice-slot-a">/, `${s.id}: a slot`);
  }
});

test('the still is its own pose, byte for byte; another pose draws the holder again and nothing else', () => {
  const c = ok(holder('grip: 0.3, frame: rows')), s = c.scenes[0], spec = s.rendered.poses!.vice;
  assert.equal(spec.pose, 0.3);
  assert.equal(svgAt(s, { poses: { vice: 0.3 } }), s.rendered.svg);
  const g = svgAt(s, { poses: { vice: 0.9 } });
  assert.notEqual(g, s.rendered.svg);
  assert.equal(without(g, 'vice'), without(s.rendered.svg, 'vice'), 'only the holder\'s wrappers change');
  assert.deepEqual(parts(g), parts(s.rendered.svg), 'the same wrappers, in the same order');
  // every grip draws, and a pose past the ends is the end's
  for (const v of [0, 0.25, 0.5, 0.75, 1]) assert.match(svgAt(s, { poses: { vice: v } }), /data-part="jaw-2"><g class="holder-jaw"/);
  assert.equal(svgAt(s, { poses: { vice: 1.5 } }), svgAt(s, { poses: { vice: 1 } }));
});

test('each jaw shape and action draws its own parts, and the hinged one its ring', () => {
  const at = (opts: string, g: number) => { const s = ok(holder(opts)).scenes[0]; return svgAt(s, { poses: { vice: g } }); };
  const seen = new Set<string>();
  for (const j of HOLDER_JAWS) { const svg = at(`jaw: ${j}`, 0.6); assert.ok(!seen.has(svg), j); seen.add(svg); assert.match(svg, /class="blk k-key"/, `${j}: the ring`); }
  assert.match(at('jaw: pads', 0.6), /class="blk k-gate"/, 'the rubber pads');
  for (const a of HOLDER_ACTIONS.filter(a => a !== 'hinge')) {
    const svg = at(`action: ${a}`, 0.6);
    assert.doesNotMatch(svg, /class="blk k-key"/, `${a}: no ring`);
    assert.notEqual(svg, at(`action: ${a}`, 0.2), `${a} moves`);
  }
  assert.doesNotMatch(at('action: slide', 0.5), /clipPath/, 'a sliding jaw has no slot');
  assert.doesNotMatch(at('frame: none', 0.5), /data-part="frame"/);
});

test('steps turn the grip: the hold lets go before the box leaves', () => {
  const steps = `    steps:
      - { heading: Empty, hide: [box], duration: 2000 }
      - { heading: Arrives, show: [box], duration: 2000 }
      - { heading: Clamp, grip: { vice: { to: 1, duration: 1400 } }, duration: 2000 }
      - { heading: Release, grip: { vice: 0 }, duration: 2000 }
      - { heading: Leaves, hide: [box], duration: 2000 }\n`;
  const c = ok(holder('grip: 0', steps)), s = c.scenes[0], doc = motionOfSteps(s), tl = bindMotion(s, doc, { kinds: c.theme!.kinds });
  assert.equal(tl.ok, true, JSON.stringify(tl.diags));
  assert.deepEqual(motionSource(s).poses, { vice: 0 });
  const g = (t: number) => tl.at(t).poses?.vice ?? 0;
  assert.equal(g(3900), 0);
  assert.ok(g(4700) > 0 && g(4700) < 1, `turning: ${g(4700)}`);
  assert.equal(g(5500), 1);
  assert.ok(g(6600) > 0 && g(6600) < 1, `letting go: ${g(6600)}`);
  assert.equal(g(7300), 0, 'released by the end of its step (1200 ms by default)');
  // the box goes in the step after: released all the while it is going
  assert.ok((tl.at(8100).items?.box?.opacity ?? 1) < 1 && g(8100) === 0);
  // a held step reads the same from either side (no state between calls)
  assert.deepEqual(tl.at(4700), tl.at(4700));
});

test('a motion document turns it in a beat, with its own timing and easing; a spring may overshoot', () => {
  const c = ok(SHEET), s = c.scenes.find(x => x.id === 'cycle')!, tl = bindMotion(s, s.motion!, { kinds: c.theme!.kinds });
  const clamp = tl.beats.find(b => b.name === 'clamp')!, release = tl.beats.find(b => b.name === 'release')!;
  const g = (t: number) => tl.at(t).poses?.vice ?? 0;
  assert.ok(g(clamp.start + 700) > 0.2 && g(clamp.start + 700) < 0.8);
  assert.equal(g(clamp.start + 1500), 1);
  assert.equal(g(release.start + 1500), 0);
  const sprung = c.scenes.find(x => x.id === 'action-comb-sprung')!, st = bindMotion(sprung, motionOfSteps(sprung), { kinds: c.theme!.kinds });
  const b3 = st.beats[2], peak = Math.max(...Array.from({ length: 28 }, (_, i) => st.at(b3.start + i * 50).poses?.vice ?? 0));
  assert.ok(peak > 1, `the spring goes past 1: ${peak}`);
});

test('what takes no grip, and a holder\'s options, are said where they are', () => {
  const steps = '    steps:\n      - { heading: A, grip: { box: 1 } }\n';
  const c = compile(holder('', steps), THEME);
  assert.deepEqual(c.diags.filter(d => d.severity === 'error').map(d => [d.line, d.message]), [[8, '"box" takes no grip: only a holder does']]);
  const bad = compile(holder('jaw: saw, grip: 2'), THEME);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.diags.map(d => d.path), ['/scenes/0/regions/0/holder/jaw', '/scenes/0/regions/0/holder/grip']);
  const motion = `    motion:\n      series:\n        - sequence: { name: a, grip: { box: 1 }, duration: 1s }\n`;
  const m = compile(holder('', motion), THEME);
  assert.ok(m.diags.some(d => d.message === 'box takes no grip: only a holder does'), JSON.stringify(m.diags));
});

test('a self-contained drawing (resolveVars, and in black and white) draws its poses self-contained too', () => {
  for (const o of [{ resolveVars: true, mode: 'dark' }, { resolveVars: true, treatment: 'mono' }] as const) {
    const s = ok(holder('grip: 0'), o).scenes[0], g = svgAt(s, { poses: { vice: 0.7 } });
    assert.equal(svgAt(s, { poses: { vice: 0 } }), s.rendered.svg);
    assert.notEqual(g, s.rendered.svg);
    const inside = g.slice(g.indexOf('data-part="jaw-2"'), g.indexOf('data-part="frame"'));
    assert.doesNotMatch(inside, /var\(|hsl\(|class="top"(?![^>]*fill=)/, 'colours on the elements');
  }
  // a whole motion as one SVG: the holder stands as in the still, and says so
  assert.deepEqual(renderAnimatedSvg(holder('grip: 0', '    steps:\n      - { heading: A, grip: { vice: 1 } }\n'), { theme: THEME }).skipped, ['poses']);
});

test('the page: its player draws the poses only when a scene has a holder; the marks it brings are there', () => {
  const plain = ok('isodiag: 1\nscenes:\n  - id: s\n    title: T\n    nodes: [{ id: a }]\n');
  assert.equal(runtimeFor(plain), playerScript(), 'a page with no holder has the player as it always was');
  const c = ok(holder('grip: 0', '    steps:\n      - { heading: A, grip: { vice: 1 } }\n')), rt = runtimeFor(c);
  assert.notEqual(rt, playerScript());
  assert.ok(rt.includes('-slot-'), 'the holder\'s poser is in it');
  const page = renderPage(c, { runtime: rt });
  assert.match(page, /"poses":\{"vice":\{"poser":"holder"/);
  for (const st of JAW_MARKS) for (const sd of ['a', 'b']) assert.ok(iconPainter(`jaw-${st}-${sd}`), `jaw-${st}-${sd}`);
  assert.ok(iconPainter('vice-screw') && iconPainter('frame-rows') && facePainter('frame-rows'));
});

test('without the holder\'s module, a holder is a plain block and its poses its still', () => {
  const script = `import { compile } from './src/iso-systems/compile.ts'; import { svgAt } from './src/iso-objects/motion.ts'; import { readFileSync } from 'node:fs';
const c = compile(${JSON.stringify(holder('grip: 0.5'))}, readFileSync('themes/default.yaml', 'utf8')), s = c.scenes[0];
console.log(JSON.stringify({ ok: c.ok, parts: [...s.rendered.svg.matchAll(/data-part="([^"]*)"/g)].map(m => m[1]), same: svgAt(s, { poses: { vice: 1 } }) === s.rendered.svg }));`;
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', script], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ok: true, parts: ['block', 'block'], same: true });
});
