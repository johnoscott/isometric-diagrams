// (0.35.0) A timeline as one self-contained animated SVG (src/iso-objects/motion.ts animatedSvg, src/iso-systems/render.ts
// renderAnimatedSvg): every keyframe kept is what svgAt draws at that sample, thing by thing; no script, nothing from outside;
// reduced motion stops it at its rest; what CSS here doesn't play is named, not faked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { compile } from '../src/iso-systems/compile.ts';
import { renderAnimatedSvg } from '../src/iso-systems/render.ts';
import { bindMotion } from '../src/iso-objects/timeline.ts';
import { animatedSvg, svgAt } from '../src/iso-objects/motion.ts';
import type { MotionDoc } from '../src/iso-objects/motion-doc.ts';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const THEME = read('themes/default.yaml');
const BUILD_TEXT = read('test/fixtures/motion/stepped-build.yaml'), DOC = parse(read('test/fixtures/motion/stepped-build.motion.yaml')) as MotionDoc;
const css = (t: string) => t.replace(/translate\(([-\d.]+) ([-\d.]+)\)/g, 'translate($1px,$2px)');

/** each animated wrapper's kept keyframes: class → property → [percent, value][] */
function keyframes(svg: string) {
  const out = new Map<string, Map<string, [number, string][]>>();
  for (const m of svg.matchAll(/@keyframes (ma\d+)([tod])\{((?:[\d.]+%\{[^}]*\})*)\}/g)) {
    const prop = { t: 'transform', o: 'opacity', d: 'dash' }[m[2] as 't' | 'o' | 'd'];
    const list = [...m[3].matchAll(/([\d.]+)%\{([^}]*)\}/g)].map(f => [Number(f[1]), prop === 'dash' ? f[2] : f[2].slice(prop.length + 1)] as [number, string]);
    (out.get(m[1]) ?? out.set(m[1], new Map()).get(m[1])!).set(prop, list);
  }
  return out;
}

const MOVES = `isodiag: 1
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
const MOVES_DOC = { isomotion: 1, layers: [
  { lift: ['floor'], by: 30, duration: 1200 },
  { move: 'b', x: { times: [0, 1500], values: [0, 40] }, y: { times: [0, 1500], values: [0, -20] }, scale: { times: [0, 1500], values: [1, 1.4] }, opacity: { times: [1500, 2500], values: [1, 0.3] } },
  { travel: ['r'], each: 900, loop: true }, { pulse: ['a'], loop: true }, { camera: { focus: ['a'] }, from: 1600, duration: 800 },
] } as MotionDoc;
for (const [name, text, doc] of [['the stepped build (fades, draws, marks)', BUILD_TEXT, DOC], ['lifts, moves, scales, tokens, rings and the camera', MOVES, MOVES_DOC]] as const)
test(`every kept keyframe is what svgAt draws at that sample: transform and opacity, thing by thing: ${name}`, () => {
  const c = compile(text, THEME), s = c.scenes[0], tl = bindMotion(s, doc, { kinds: c.theme!.kinds });
  assert.equal(tl.ok, true, tl.diags.map(d => d.message).join('; '));
  const a = animatedSvg(s, tl, { step: 100 });
  assert.equal(a.duration, tl.duration);
  const kf = keyframes(a.svg), owner = new Map([...a.svg.matchAll(/<g class="(ma\d+)[^"]*"((?:\s+[\w:-]+="[^"]*")*)/g)].map(m => [m[1], m[2]]));
  assert.ok(kf.size > 2, `things move (${kf.size})`);
  let checked = 0;
  for (const [cls, props] of kf) {
    const attrs = owner.get(cls)!, id = /data-(?:item|route)="([^"]*)"/.exec(attrs)![1], part = /data-part="([^"]*)"/.exec(attrs)![1];
    for (const [prop, frames] of props) {
      if (prop === 'dash') continue;
      for (const [p, v] of frames.filter((_, i) => i % 3 === 0)) {
        const t = Math.min(tl.duration, Math.round((p / 100) * a.duration / 100) * 100);
        const drawn = svgAt(s, tl.at(t, { ambient: 'off' }));
        const el = new RegExp(`<g[^>]*data-(?:item|route)="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*data-part="${part}"[^>]*>`).exec(drawn)?.[0] ?? '';
        const want = prop === 'transform' ? css(/\stransform="([^"]*)"/.exec(el)?.[1] ?? 'none') : /\sopacity="([^"]*)"/.exec(el)?.[1] ?? '1';
        assert.equal(v, want, `${id} (${part}) ${prop} at ${t} ms`);
        checked++;
      }
    }
  }
  assert.ok(checked > 20, `checked ${checked} keyframes`);
  if (text === MOVES) assert.ok(/@keyframes ma\d+t/.test(a.svg) && /@keyframes mo\d+t/.test(a.svg) && /@keyframes m\w*cam/.test(a.svg), 'transforms, overlays and the camera are all there');
});

test('self-contained: no script, nothing from outside, one style; reduced motion stops every animation; rest says where', () => {
  const r = renderAnimatedSvg(BUILD_TEXT, { theme: THEME, motion: DOC });
  assert.equal(/<script|javascript:|href="http|url\((?!#)/i.test(r.svg), false, 'no script and no outside reference');
  assert.equal((r.svg.match(/<style>/g) ?? []).length, 1);
  const anim = [...r.svg.matchAll(/([.\w -]+)\{animation:/g)].length;
  const rm = /@media \(prefers-reduced-motion:reduce\)\{([^{]*)\{animation:none!important\}\}/.exec(r.svg);
  assert.ok(rm, 'a reduced-motion rule');
  assert.ok(rm[1].split(',').length >= anim, 'it names every animated selector');
  // the still by default (nothing set outside the keyframes); 'end' sets each thing as at the end
  assert.equal(/\.ma\d+\{transform:/.test(r.svg), false);
  const end = renderAnimatedSvg(BUILD_TEXT, { theme: THEME, motion: DOC, rest: 'end' });
  assert.ok(/\.ma\d+\{(transform|opacity):/.test(end.svg), 'rest: end sets the end');
  // tags balance (a parser would refuse the file otherwise)
  const stack: string[] = [];
  for (const m of r.svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)[^>]*?(\/?)>/g)) { if (m[3]) continue; if (m[1]) assert.equal(stack.pop(), m[2]); else stack.push(m[2]); }
  assert.deepEqual(stack, []);
});

test('the scene\'s own steps when it has no motion; a moved thing carries what it holds; what CSS here does not play is named', () => {
  const steps = renderAnimatedSvg(read('examples/demo.yaml'), { theme: THEME });
  assert.ok(steps.duration > 0 && /@keyframes/.test(steps.svg), 'the page player\'s steps, exported');
  const NEST = `isodiag: 1
title: nest
scenes:
  - id: s
    title: nest
    regions:
      - id: floor
        kind: slab
        nodes:
          - { id: desk, asset: block, variants: { off: { role: grey } } }
    motion:
      series:
        - sequence: { duration: 1000, children: [ { lift: [floor], by: 40, duration: 1000 } ] }
        - sequence: { duration: 500, enter: { fade: 400 }, variants: { desk: off } }
`;
  const r = renderAnimatedSvg(NEST, { theme: THEME, step: 100 });
  const moving = [...r.svg.matchAll(/<g class="(ma\d+)[^"]*"[^>]*data-item="([^"]+)"[^>]*data-part="block"/g)].map(m => m[2]).sort();
  assert.deepEqual(moving, ['desk', 'floor'], 'the desk rises with its floor');
  assert.deepEqual(r.skipped, ['looks'], 'a look\'s crossfade is named as not played');
});
