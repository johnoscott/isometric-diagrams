// (0.36.0) stack/1 (src/iso-systems/stack/): the model's checks; a drawing with no words but the model's; closed, only the
// roof's names; one floor out just clear of the floor above; places kept when a member comes; the tones ranked and the floor
// to open first; the sidebar mark. In Node; the live mount is in stack-chrome.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkStack, renderStackSvg, stackMarkSvg, pickInitialOpen, rankTone, stackTone, floorTone, StackModelError, type StackModel } from '../src/iso-systems/stack/index.ts';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const THEME = read('themes/default.yaml');
const MODEL = JSON.parse(read('test/fixtures/stack/neutral.stack.json')) as StackModel;
const copy = (): StackModel => JSON.parse(JSON.stringify(MODEL));
// (0.49.0) how far a floor comes out (D − headroom) and a station's height (a platform and its headroom), from the model's own
// geometry: deeper floors with their rows, 0.7 platforms
const { stackDocument: _sd } = await import('../src/iso-systems/stack/index.ts');
const G0 = _sd(MODEL).geo, OUT = G0.D - (G0.H - G0.T), STATION = 0.7 + 1.4;
const tr = (u: number, z = 0) => `translate(${(-u * Math.cos(Math.PI / 6) * 34).toFixed(1)}px,${(u * 0.5 * 34 - z * 34).toFixed(1)}px)`;
const texts = (svg: string) => [...svg.matchAll(/<(?:text|tspan)\b[^>]*>([^<]+)</g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')).filter(t => t.trim());

test('the model\'s checks: a good one has none; each fault is said where it is', () => {
  assert.deepEqual(checkStack(MODEL), []);
  const bad = copy() as unknown as Record<string, any>;
  delete bad.words; bad.floors[2].members[0].state = 'Busy'; bad.floors[3].members[0].id = 'h-editor'; bad.states.Working.tone = 'happy';
  const p = checkStack(bad).map(x => x.path);
  for (const want of ['/words/emptyDesk', '/floors/2/members/0/state', '/floors/3/members/0/id', '/states/Working/tone']) assert.ok(p.includes(want), `${want} in ${p.join(', ')}`);
  assert.throws(() => renderStackSvg(bad as unknown as StackModel, { theme: THEME }), StackModelError);
});

test('no words of its own: every word drawn is one of the model\'s', () => {
  // every string in the model made a token of its own; the drawing may show only those
  const tokens = new Set<string>(); let n = 0;
  const tok = (v: unknown): unknown => typeof v === 'string' ? (tokens.add(`Z${++n}`), `Z${n}`) : Array.isArray(v) ? v.map(tok) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['id', 'kind', 'role', 'avatar', 'state', 'tone', 'glyph', 'mark'].includes(k) ? x : tok(x)])) : v;
  const m = tok(copy()) as StackModel;
  for (const open of [undefined, 'diagrams', 'chat']) {
    const svg = renderStackSvg(m, { theme: THEME, ...(open ? { open } : {}) });
    const stray = texts(svg).filter(t => !tokens.has(t) && !/^\d+$/.test(t));
    assert.deepEqual(stray, [], `open ${open}`);
  }
});

test('closed, only the roof\'s names show; a floor out shows its own, moved just clear of the floor above (the pose\'s CSS)', () => {
  const closed = renderStackSvg(MODEL, { theme: THEME });
  for (const word of ['group manager', 'John', 'OUR GROUP · 3 WORKSPACES', '1 · DIAGRAMS', 'B · SERVICES AND SCHEDULES']) assert.ok(texts(closed).includes(word), word);
  assert.ok(closed.includes('.st-lab2{opacity:0.000;pointer-events:none}') && closed.includes(`.st-lab${MODEL.floors.length}{opacity:1;pointer-events:auto}`), 'closed: a floor\'s names hidden, the roof\'s shown');
  assert.ok(/data-item="h-editor" data-part="label"/.test(closed) && /<g class="st-f2"><g class="st-lab2" data-item="h-editor"/.test(closed), 'a floor\'s names are drawn, tagged with their floor');
  assert.equal((closed.match(/data-wall=/g) ?? []).length, MODEL.floors.length, 'every storey walled');
  const open = renderStackSvg(MODEL, { theme: THEME, open: 'diagrams' });
  // D − (storey − slab) toward the viewer (OUT); its walls sunk by the headroom (1.4·34)
  for (const rule of [`.st-f2{transform:${tr(OUT)}}`, '.st-drop2{transform:translate(0px,47.6px)}', '.st-lab2{opacity:1.000;pointer-events:auto}', '.st-slot2{opacity:1.000}', '.st-lab3{opacity:0.000;pointer-events:none}', '.st-f3{transform:translate(0.0px,0.0px)}'])
    assert.ok(open.includes(rule), rule);
  assert.throws(() => renderStackSvg(MODEL, { theme: THEME, open: 'nowhere' }), /no floor "nowhere"/);
  const chat = renderStackSvg(MODEL, { theme: THEME, open: 'chat' });
  assert.ok(texts(chat).includes("manager's desk · empty") && texts(chat).includes('reports to the group manager') && chat.includes('.st-lab3{opacity:1.000;pointer-events:auto}'), 'the empty desk, in the model\'s words');
});

test('drawers and all: every floor they move, by the pose; the frame has room for the furthest', () => {
  const all = renderStackSvg(MODEL, { theme: THEME, opening: 'all', open: true });
  const N = MODEL.floors.length;   // the roof's index
  // all: floor k out by OUT·(roof − k) and (0.39.1) down by a station's height for each floor above it; the roof stays
  for (let k = 0; k < N; k++) { const u = OUT * (N - k), z = -STATION * (N - k), x = (-u * Math.cos(Math.PI / 6) * 34).toFixed(1), y = (u * 0.5 * 34 - z * 34).toFixed(1); assert.ok(all.includes(`.st-f${k}{transform:translate(${x}px,${y}px)}`), `all: floor ${k}`); }
  assert.ok(all.includes(`.st-f${N}{transform:translate(0.0px,0.0px)}`), 'the roof stays');
  const drawers = renderStackSvg(MODEL, { theme: THEME, opening: 'drawers', open: true });
  assert.ok(drawers.includes('.st-f0{transform:translate(0.0px,0.0px)}') && /\.st-f1\{transform:translate\(\d/.test(drawers), 'drawers: the base stays, the floors above go back (to the upper right)');
  // (0.39.1) and up, a station's height for each floor under it: floor 1 back and up one station
  const back = OUT * 5.5 / 6.6;   // (backStep: the clearance's same share as before)
  assert.ok(drawers.includes(`.st-f1{transform:translate(${(back * Math.cos(Math.PI / 6) * 34).toFixed(1)}px,${(-back * 0.5 * 34 - STATION * 34).toFixed(1)}px)}`), 'drawers: floor 1 back and up');
  assert.equal(/st-slot\d/.test(drawers), false, 'drawers: no slot shells (nothing comes forward)');
  const vb = (s: string) => s.match(/viewBox="[^"]*"/)![0];
  assert.notEqual(vb(all), vb(renderStackSvg(MODEL, { theme: THEME })), 'all has a wider frame than one');
  assert.throws(() => renderStackSvg(MODEL, { theme: THEME, open: true }), /true is for drawers and all/);
});

test('places are kept: a member added at the end moves no one', () => {
  const more = copy();
  more.floors[2].members!.push({ id: 'h-new', name: 'new', role: 'member', state: 'Working' });
  const a = renderStackSvg(MODEL, { theme: THEME, open: 'diagrams' }), b = renderStackSvg(more, { theme: THEME, open: 'diagrams' });
  const shape = (svg: string, id: string) => new RegExp(`data-item="${id}-plinth"[^>]*>([\\s\\S]*?)</g>`).exec(svg)?.[1];
  for (const id of ['h-editor', 'h-motion', 'h-town']) assert.equal(shape(b, id), shape(a, id), id);
  assert.ok(shape(b, 'h-new'), 'the new one is drawn');
});

test('tones ranked: the floor to open first, the stack\'s one tone', () => {
  assert.equal(rankTone(['good', 'warning', 'working']), 'warning');
  assert.equal(floorTone(MODEL, MODEL.floors[2]), 'warning');
  assert.equal(pickInitialOpen(MODEL), 'diagrams', 'the floor that needs someone');
  const worse = copy(); worse.floors[3].members![0].state = 'Failed';
  assert.equal(pickInitialOpen(worse), 'chat', 'critical before warning');
  const calm = copy(); calm.floors[2].members![1].state = 'Working';
  assert.equal(pickInitialOpen(calm), undefined, 'nothing to open first');
  assert.equal(stackTone(MODEL), 'warning');
});

test('the mark: bands and one dot in the most urgent tone; hidden from a screen reader unless titled', () => {
  const mark = stackMarkSvg(MODEL);
  assert.match(mark, /aria-hidden="true"/); assert.match(mark, /height="24"/);
  assert.deepEqual([...mark.matchAll(/data-tone="([^"]+)"/g)].map(m => m[1]), ['warning']);
  assert.equal(texts(mark).length, 0, 'no words');
  assert.match(stackMarkSvg(MODEL, { title: 'Z', height: 20 }), /role="img" aria-label="Z"[^>]*>|height="20"/);
});

test('dark: the same drawing in the dark theme', () => {
  const dark = renderStackSvg(MODEL, { theme: THEME, mode: 'dark' }), light = renderStackSvg(MODEL, { theme: THEME });
  assert.notEqual(dark, light);
  assert.deepEqual(texts(dark), texts(light));
});

test('the JSON Schema and checkStack agree: the fixture is good to both; each fault is a fault to both', async () => {
  const { Ajv2020, AJV_OPTIONS } = await import('../src/iso-core/compile-schema.ts');
  const schema = JSON.parse(read('src/iso-systems/stack/stack-1.schema.json'));
  const valid = new Ajv2020(AJV_OPTIONS).compile(schema);
  assert.equal(valid(MODEL), true, JSON.stringify(valid.errors));
  const faults: ((m: Record<string, any>) => void)[] = [
    m => { delete m.words; }, m => { delete m.states; }, m => { m.version = 2; }, m => { m.floors = []; },
    m => { m.states.Working.tone = 'happy'; }, m => { m.floors[2].members[0].role = 'boss'; }, m => { m.floors[0].resources[0].kind = 'rocket'; },
  ];
  for (const f of faults) { const m = copy() as unknown as Record<string, any>; f(m); assert.equal(valid(m), false, String(f)); assert.ok(checkStack(m).length > 0, String(f)); }
});

test('the stack as one SVG that plays by itself, in each opening: the same poses, no script, at rest where it should be', async () => {
  const { renderStackAnimatedSvg, openPose, stackDocument } = await import('../src/iso-systems/stack/index.ts');
  const geo = stackDocument(MODEL).geo;
  for (const opening of ['one', 'drawers', 'all'] as const) {
    const r = renderStackAnimatedSvg(MODEL, { theme: THEME, opening });
    assert.equal(/<script|href="http/i.test(r.svg), false, `${opening}: no script, nothing from outside`);
    assert.ok(/@keyframes st-f\d+-t/.test(r.svg), `${opening}: floors move`);
    assert.match(r.svg, /@media \(prefers-reduced-motion:reduce\)\{[^{]*\{animation:none!important\}\}/);
    assert.ok(r.duration > 8000 && r.duration < 25000, `${opening}: ${r.duration} ms`);
    // what reduced motion shows (the rules under the keyframes): one closed, the others open
    const C = Math.cos(Math.PI / 6), at = (p: { u: number; z?: number }) => `transform:translate(${(-p.u * C * 34).toFixed(1)}px,${(p.u * 0.5 * 34 - (p.z ?? 0) * 34).toFixed(1)}px)`;
    const rest = opening === 'one' ? '.st-f2{transform:translate(0.0px,0.0px)}' : `.st-f2{${at(openPose(geo, opening)[2])}}`;
    assert.ok(r.svg.includes(rest), `${opening}: rests ${rest}`);
    // the hold reaches exactly the open pose, in the keyframes themselves (0.39.1: drawers once played toward the viewer)
    const want = at((opening === 'one' ? openPose(geo, 'one', 2) : openPose(geo, opening))[2]), keys = /@keyframes st-f2-t\{[^@]*\}\}/.exec(r.svg)![0];
    assert.ok(keys.includes(want), `${opening}: floor 2 reaches its open pose (${want})`);
  }
  assert.ok(renderStackAnimatedSvg(MODEL, { theme: THEME, cycle: ['chat'] }).duration < renderStackAnimatedSvg(MODEL, { theme: THEME }).duration, 'one: the host\'s cycle');
});

test('a block: its buildings stood on the plate in a row, each posed in its own scope; doors, the street, the kiosk', async () => {
  const { renderBlockSvg, checkBlock, blockDrawing } = await import('../src/iso-systems/stack/index.ts');
  const BLOCK = JSON.parse(readFileSync(new URL('./fixtures/stack/neutral.block.json', import.meta.url), 'utf8'));
  assert.deepEqual(checkBlock(BLOCK), []);
  const { geo } = blockDrawing(BLOCK);
  assert.deepEqual(geo.stacks.map(s => s.id), ['ours', 'other'], 'the stack buildings, in order (the away ones are boxes on the plate)');
  assert.ok(geo.stacks[1].at[0] > geo.stacks[0].at[0] + geo.stacks[0].geo.W, 'side by side, not overlapping');
  // the street is as deep as a floor comes out: a floor out of a building ends at the street's far edge, short of the kiosk
  const s0 = geo.stacks[0], out = s0.at[1] + s0.geo.D + (s0.geo.D - (s0.geo.H - s0.geo.T));
  assert.ok(out <= geo.street[1] + 0.61 && out > geo.street[0], `a floor out ends over the street (${out.toFixed(2)} in ${geo.street.join('..')})`);
  const closed = renderBlockSvg(BLOCK, { theme: THEME });
  for (const word of ['our group', 'another group', 'group on another machine', 'group room', 'another block', 'group manager', 'shared defaults', 'OUR GROUP · 3 WORKSPACES', 'ANOTHER GROUP']) assert.ok(texts(closed).includes(word), word);
  assert.equal((closed.match(/class="st-b st-b\d" data-building=/g) ?? []).length, 2);
  // the buildings come before the doors in the blocks layer (a door stands in front of its building's face)
  assert.ok(closed.indexOf('data-building="other"') < closed.indexOf('data-item="other-door"'), 'doors after the buildings');
  assert.ok(closed.indexOf('data-item="gm-plinth"') < closed.indexOf('data-building="ours"'), 'across the street before the buildings (floors out pass over it)');
  assert.ok(/data-ring="gm" data-tone="working"/.test(closed) && /class="st-under" data-item="gm"/.test(closed), 'the kiosk\'s members: their rings; their names under');
  const open = renderBlockSvg(BLOCK, { theme: THEME, open: { building: 'other', floor: 'o-lanes' } });
  const og = geo.stacks[1].geo, oOut = og.D - (og.H - og.T);
  assert.ok(open.includes(`.st-b1 .st-f1{transform:${tr(oOut)}}`) && open.includes('.st-b0 .st-f2{transform:translate(0.0px,0.0px)}') && open.includes('.st-under{opacity:1}'), 'only that building\'s floor out');
  const all = renderBlockSvg(BLOCK, { theme: THEME, opening: 'all', open: { building: 'ours' } });
  assert.ok(all.includes('.st-under{opacity:0}') && all.includes('.st-b1 .st-f0{transform:translate(0.0px,0.0px)}'), 'all: ours a staircase over the street, the other closed, what is across unnamed');
  assert.throws(() => renderBlockSvg(BLOCK, { theme: THEME, open: { building: 'away1', floor: 'x' } }), /no stack building "away1"/);
  assert.throws(() => renderBlockSvg(BLOCK, { theme: THEME, open: { building: 'ours', floor: 'nowhere' } }), /no floor "nowhere" in "ours"/);
  // the model's faults, by path: an id used in two buildings; a building that is neither a stack nor away
  const twice = JSON.parse(JSON.stringify(BLOCK)); twice.buildings[1].stack.floors[0].members[0].id = 'h-editor';
  assert.match(checkBlock(twice).map(p => `${p.path}: ${p.message}`).join('\n'), /\/buildings\/1\/stack\/floors\/0\/members\/0\/id: "h-editor" is used twice/);
  const neither = JSON.parse(JSON.stringify(BLOCK)); delete neither.buildings[1].stack;
  assert.match(checkBlock(neither)[0].message, /a stack .* or away: true/);
});

test('the block\'s JSON Schema and checkBlock agree: the fixture is good to both; each fault is a fault to both', async () => {
  const { Ajv2020, AJV_OPTIONS } = await import('../src/iso-core/compile-schema.ts');
  const { checkBlock } = await import('../src/iso-systems/stack/index.ts');
  const valid = new Ajv2020(AJV_OPTIONS).compile(JSON.parse(read('src/iso-systems/stack/block-1.schema.json')));
  const BLOCK = JSON.parse(read('test/fixtures/stack/neutral.block.json'));
  assert.equal(valid(BLOCK), true, JSON.stringify(valid.errors));
  const faults: ((m: Record<string, any>) => void)[] = [
    m => { delete m.words; }, m => { m.buildings = []; }, m => { delete m.buildings[1].stack; }, m => { m.buildings[0].stack.floors[2].members[0].role = 'boss'; },
    m => { m.kiosk.members[0].name = 3; }, m => { m.notices[0].label = undefined; }, m => { m.road = {}; },
  ];
  for (const f of faults) { const m = JSON.parse(JSON.stringify(BLOCK)); f(m); assert.equal(valid(m), false, String(f)); assert.ok(checkBlock(m).length > 0, String(f)); }
});

test('the exports (a stack, a block): no element takes two animations (an element matched by two animated rules plays only the later one)', async () => {
  const { renderStackAnimatedSvg, renderBlockAnimatedSvg } = await import('../src/iso-systems/stack/index.ts');
  const BLOCK = JSON.parse(read('test/fixtures/stack/neutral.block.json'));
  for (const opening of ['one', 'drawers', 'all'] as const) for (const svg of [renderStackAnimatedSvg(MODEL, { theme: THEME, opening }).svg, renderBlockAnimatedSvg(BLOCK, { theme: THEME, opening }).svg]) {
    // an animated rule's last class (`.st-b1 .st-f2`: st-f2, within building 1)
    const animated = new Set([...svg.matchAll(/(?:^|\})(?:\.[\w-]+ )?\.([\w-]+)\{animation:/g)].map(x => x[1]));
    assert.ok(animated.size > 3, 'some rules animate');
    for (const [, cls] of svg.matchAll(/<g class="([^"]+)"/g)) {
      const both = cls.split(' ').filter(c => animated.has(c));
      assert.ok(both.length <= 1, `${opening}: an element with ${both.join(' and ')}`);
    }
  }
});

test('the block as one SVG that plays by itself: its buildings in turn, one at a time, in each opening', async () => {
  const { renderBlockAnimatedSvg, renderStackAnimatedSvg, buildingStack } = await import('../src/iso-systems/stack/index.ts');
  const BLOCK = JSON.parse(read('test/fixtures/stack/neutral.block.json'));
  for (const opening of ['one', 'drawers', 'all'] as const) {
    const r = renderBlockAnimatedSvg(BLOCK, { theme: THEME, opening });
    assert.equal(/<script|href="http/i.test(r.svg), false, `${opening}: no script, nothing from outside`);
    // as long as each building's own export, one after the other
    const each = BLOCK.buildings.filter((b: { stack?: unknown }) => b.stack).map((b: never) => renderStackAnimatedSvg(buildingStack(BLOCK, b), { theme: THEME, opening }).duration);
    assert.equal(r.duration, each.reduce((a: number, b: number) => a + b, 0), `${opening}: the buildings in turn`);
    assert.ok(/@keyframes st-b0-st-f\d+-t/.test(r.svg) && /@keyframes st-b1-st-f\d+-t/.test(r.svg), `${opening}: both buildings move, each in its own scope`);
    assert.match(r.svg, /@media \(prefers-reduced-motion:reduce\)\{[^{]*\{animation:none!important\}\}/);
    assert.equal(/@keyframes st-under-o/.test(r.svg), opening === 'all', `${opening}: what is across the street fades only under a staircase`);
    // at rest (what reduced motion shows): one closed; drawers and all, the first building open
    const rest = r.svg.slice(r.svg.indexOf('<style>'), r.svg.indexOf('@keyframes'));
    assert.equal(rest.includes('.st-b0 .st-f2{transform:translate(0.0px,0.0px)}'), opening === 'one', `${opening}: at rest, ours closed (one) or open`);
    assert.ok(rest.includes('.st-b1 .st-f1{transform:translate(0.0px,0.0px)}'), `${opening}: at rest, the other closed`);
    assert.ok(rest.includes(`.st-under{opacity:${opening === 'all' ? 0 : 1}}`), `${opening}: at rest, what is across named unless under a staircase`);
  }
  const just = renderBlockAnimatedSvg(BLOCK, { theme: THEME, opening: 'all', buildings: ['other'] });
  assert.equal(/@keyframes st-b0-/.test(just.svg), false, 'only the buildings asked for');
  assert.throws(() => renderBlockAnimatedSvg(BLOCK, { theme: THEME, buildings: ['away1'] }), /no stack building "away1"/);
});

// (0.39.1) Opened, nothing is drawn over what stands in front of it: every pair of things on different floors (each floor's
// plate, what stands on it, its lettering on the slab's front edge) is either apart on the screen or painted back to front, in
// true isometric depth, in every opening. With the old poses and layout a floor's manager stood under the slab above: red.
const FOUR = JSON.parse(read('test/fixtures/stack/four-floors.stack.json')) as StackModel;
type Box = { id: string; floor: number; lo: number[]; hi: number[] };
/** the drawing's boxes, posed (each floor slid by u and raised by z), from the model's document */
function posedBoxes(m: StackModel, pose: Record<number, { u: number; open: number; z?: number }>, geo: { floors: string[]; D: number; T: number; Z: number[] }, doc: Record<string, unknown>, svg: string): Box[] {
  const out: Box[] = [];
  const walk = (n: Record<string, unknown>, k: number, o: number[]) => {
    const at = n.at as number[], size = n.size as number[], z = n.z !== undefined ? (n.z as number) : o[2];
    const lo = [o[0] + at[0], o[1] + at[1], z], hi = [lo[0] + size[0], lo[1] + size[1], z + size[2]];
    const id = n.id as string, kk = geo.floors.includes(id) ? geo.floors.indexOf(id) : k, p = pose[kk] ?? { u: 0 };
    if (kk >= 0) for (const b of [lo, hi]) { b[1] += p.u; b[2] += p.z ?? 0; }
    out.push({ id, floor: kk, lo, hi });
    for (const c of (n.nodes as Record<string, unknown>[] | undefined) ?? []) walk(c, kk, [o[0] + at[0], o[1] + at[1], z + size[2]]);
  };
  for (const n of (doc as { scenes: { nodes: Record<string, unknown>[] }[] }).scenes[0].nodes) walk(n, -1, [0, 0, 0]);
  // each floor's lettering: a thin box on its slab's front face, as long as its text
  m.floors.forEach((f, k) => {
    const size = Number(new RegExp(`data-lettering="${f.id}"><text[^>]*font-size="([\\d.]+)px`).exec(svg)![1]), p = pose[k] ?? { u: 0 };
    out.push({ id: `lettering:${f.id}`, floor: k, lo: [0.45, geo.D + p.u, geo.Z[k] + 0.1 + (p.z ?? 0)], hi: [0.45 + (f.label.length * size * 0.62) / 34, geo.D + p.u + 0.01, geo.Z[k] + geo.T + (p.z ?? 0)] });
  });
  return out;
}
const hull = (b: Box) => { const pts: number[][] = []; for (const x of [b.lo[0], b.hi[0]]) for (const y of [b.lo[1], b.hi[1]]) for (const z of [b.lo[2], b.hi[2]]) pts.push([(x - y) * Math.cos(Math.PI / 6) * 34, (x + y) * 17 - z * 34]); return pts; };
/** how deep two boxes' outlines overlap on the screen, px (0: apart) */
function overlap(a: number[][], b: number[][]): number {
  let least = Infinity;
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) for (let j = i + 1; j < poly.length; j++) {
    const n = [poly[j][1] - poly[i][1], poly[i][0] - poly[j][0]], len = Math.hypot(n[0], n[1]); if (len < 1e-6) continue;
    const pa = a.map(p => (p[0] * n[0] + p[1] * n[1]) / len), pb = b.map(p => (p[0] * n[0] + p[1] * n[1]) / len);
    least = Math.min(least, Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)));
    if (least <= 0) return 0;
  }
  return least;
}
/** the pairs painted the wrong way round (or standing in each other) that show on the screen */
function depthFaults(m: StackModel, opening: 'one' | 'drawers' | 'all', open: string | true): string[] {
  const { stackDocument, openPose: posed } = { stackDocument: STACK.stackDocument, openPose: STACK.openPose };
  const { doc, geo } = stackDocument(m), svg = renderStackSvg(m, { theme: THEME, opening, open });
  const pose = opening === 'one' ? posed(geo, 'one', geo.floors.indexOf(open as string)) : posed(geo, opening);
  const boxes = posedBoxes(m, pose, geo, doc, svg), at = (b: Box) => b.id.startsWith('lettering:') ? svg.indexOf(`data-lettering="${b.id.slice(10)}"`) : svg.indexOf(`data-item="${b.id}"`);
  const ahead = (a: Box, b: Box) => [0, 1, 2].some(i => a.lo[i] >= b.hi[i] - 1e-6);
  const faults: string[] = [];
  for (const a of boxes) for (const b of boxes) {
    if (a.floor === b.floor && !a.id.startsWith('lettering:') && !b.id.startsWith('lettering:')) continue;
    if (!(pose[a.floor]?.open > 0) && !(pose[b.floor]?.open > 0)) continue;   // two floors closed: inside their walls
    if (a === b || at(a) < 0 || at(b) < 0 || at(a) > at(b)) continue;   // a painted first
    if (ahead(b, a) || overlap(hull(a), hull(b)) < 1) continue;          // b in front, or apart on the screen
    faults.push(`${a.id} (floor ${a.floor}) under ${b.id} (floor ${b.floor})${ahead(a, b) ? '' : ': they stand in each other'}`);
  }
  return faults;
}
const STACK = await import('../src/iso-systems/stack/index.ts');

test('opened (all, drawers, each floor in one): every floor\'s things, its plate and its lettering painted back to front, none standing in another', () => {
  for (const m of [FOUR, MODEL]) {
    for (const opening of ['all', 'drawers'] as const) assert.deepEqual(depthFaults(m, opening, true), [], `${m.id}, ${opening}`);
    for (const f of m.floors) assert.deepEqual(depthFaults(m, 'one', f.id), [], `${m.id}, one: ${f.id}`);
  }
});

// (0.40.1) What a member wears is its own: `avatar: orb` the orb, `session` and none said the session box (so the orb is only
// ever a host's choice). In the still, the export that plays, the engine's document and a block's kiosk.
const WEARS = ['orb', 'session', undefined] as const;
/** the four floors, each member given orb, session or nothing in turn; the roof's member nothing */
function mixed(): { m: StackModel; wears: Record<string, string | undefined> } {
  const m = structuredClone(FOUR) as StackModel, wears: Record<string, string | undefined> = {};
  let i = 0;
  for (const f of m.floors) for (const x of [f.manager!, ...(f.members ?? [])]) { const a = WEARS[i++ % WEARS.length]; if (a) x.avatar = a; else delete x.avatar; wears[x.id] = a; }
  for (const x of m.roof?.members ?? []) { delete x.avatar; wears[x.id] = undefined; }
  return { m, wears };
}
/** each member's avatar in an SVG: whether it is the orb */
const worn = (svg: string, ids: string[]) => Object.fromEntries(ids.map(id => { const g = new RegExp(`data-item="${id}" data-part="block"><g class="([^"]+)"`).exec(svg); assert.ok(g, `${id} drawn`); return [id, /\borb\b/.test(g![1])]; }));
test('each member wears its avatar: orb the orb, session and none the session box (0.40.1)', async () => {
  const { renderStackAnimatedSvg, stackDocument, renderBlockSvg, AVATARS, avatarAsset } = await import('../src/iso-systems/stack/index.ts');
  assert.deepEqual([...AVATARS], ['orb', 'session']);
  assert.deepEqual(WEARS.map(a => avatarAsset(a)), ['orb', 'session', 'session']);
  const { m, wears } = mixed(), ids = Object.keys(wears), want = Object.fromEntries(ids.map(id => [id, wears[id] === 'orb']));
  assert.ok(Object.values(want).filter(Boolean).length >= 4 && Object.values(want).filter(x => !x).length >= 8, 'some of each');
  assert.deepEqual(checkStack(m), []);
  for (const mode of ['light', 'dark'] as const) for (const opening of ['one', 'drawers', 'all'] as const) {
    assert.deepEqual(worn(renderStackSvg(m, { theme: THEME, mode, opening, ...(opening === 'one' ? {} : { open: true }) }), ids), want, `the still, ${mode}, ${opening}`);
    assert.deepEqual(worn(renderStackAnimatedSvg(m, { theme: THEME, mode, opening }).svg, ids), want, `the export, ${mode}, ${opening}`);
  }
  // the engine's document: the asset itself
  const assets: Record<string, string> = {};
  const walk = (ns: { id: string; asset: string; nodes?: unknown[] }[]) => { for (const n of ns) { assets[n.id] = n.asset; walk((n.nodes ?? []) as typeof ns); } };
  walk((stackDocument(m).doc as { scenes: { nodes: { id: string; asset: string }[] }[] }).scenes[0].nodes);
  for (const id of ids) assert.equal(assets[id], wears[id] === 'orb' ? 'orb' : 'session', `the document: ${id}`);
  // a block: the kiosk's members
  const block = JSON.parse(read('test/fixtures/stack/neutral.block.json'));
  const kiosk = block.kiosk.members as { id: string; avatar?: string }[];
  kiosk.forEach((x, i) => { if (i % 2) delete x.avatar; else x.avatar = i ? 'session' : 'orb'; });
  assert.deepEqual(worn(renderBlockSvg(block, { theme: THEME, mode: 'dark' }), kiosk.map(x => x.id)), Object.fromEntries(kiosk.map(x => [x.id, x.avatar === 'orb'])), 'the kiosk');
  // the orbs in the drawing are those asked for, and no other
  const orbs = [...renderStackSvg(m, { theme: THEME, opening: 'all', open: true }).matchAll(/data-item="([^"]+)" data-part="block"><g class="[^"]*\borb\b/g)].map(x => x[1]);
  assert.deepEqual(orbs.sort(), ids.filter(id => wears[id] === 'orb').sort(), 'the orbs are those asked for, all of them');
  // an avatar nobody has: a fault, to checkStack and the schema
  const { Ajv2020, AJV_OPTIONS } = await import('../src/iso-core/compile-schema.ts');
  const valid = new Ajv2020(AJV_OPTIONS).compile(JSON.parse(read('src/iso-systems/stack/stack-1.schema.json')));
  assert.equal(valid(m), true, JSON.stringify(valid.errors));
  const bad = structuredClone(m); (bad.floors[0].members![0] as { avatar: string }).avatar = 'cube';
  assert.equal(valid(bad), false); assert.match(checkStack(bad).map(p => p.path + ' ' + p.message).join('\n'), /members\/0\/avatar what it wears: orb or session/);
});

// (0.41.0) Every floor's name on its slab's face, and the roof's marking on the roof, stand out by at least 4.5:1 (WCAG 2), in
// light and in dark, on each colour a floor can take (blue, the first floor's slab, a base's grey). Measured here from the
// colours the drawing has, with the formula written out again (not the engine's). In dark, 0.40.0's marking was 1.5:1 (dark
// grey on a near black roof), and in light a white name on a blue floor 3.2:1.
test('names and the roof\'s marking: at least 4.5:1 on their slab, in light and in dark (0.41.0)', () => {
  const lum = (hex: string) => { const n = parseInt(/^#([0-9a-f]{6})$/i.exec(hex)![1], 16); return [n >> 16, (n >> 8) & 255, n & 255].map(v => v / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0); };
  const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const base = structuredClone(FOUR); base.floors[0].kind = 'base';
  const roles = new Set<string>();
  for (const [name, model] of [['four floors', FOUR], ['a base', base], ['the example', MODEL]] as const) for (const mode of ['light', 'dark'] as const) for (const opening of ['one', 'all'] as const) {
    const svg = renderStackSvg(model, { theme: THEME, mode, opening, ...(opening === 'all' ? { open: true } : {}) });
    const face = (id: string, cls: string) => new RegExp(`data-id="${id}"[^>]*>(?:(?!</g>).)*?class="${cls}" fill="(#[0-9a-f]{6})"`, 'i').exec(svg)?.[1];
    const names = [...svg.matchAll(/data-lettering="([^"]+)"><text[^>]*fill="(#[0-9a-f]{6})"/gi)];
    assert.equal(names.length, model.floors.length, `${name}, ${mode}: every floor's name`);
    for (const [, id, ink] of names) {
      const bg = face(id, 'lft');
      assert.ok(bg, `${name}, ${mode}: ${id}'s slab`);
      roles.add(`${mode} ${bg}`);
      const r = ratio(ink, bg!);
      assert.ok(r >= 4.5, `${name}, ${mode}, ${opening}: ${id}'s name ${ink} on ${bg}: ${r.toFixed(2)}:1`);
    }
    const mark = /st-marking"><text[^>]*fill="(#[0-9a-f]{6})"/.exec(svg)?.[1], roof = face(`${model.id}-roof`, 'top');
    assert.ok(mark && roof, `${name}, ${mode}: the marking and the roof`);
    assert.doesNotMatch(/st-marking"><text[^>]*>/.exec(svg)![0], /opacity/, 'the marking is solid: its contrast is its colour\'s');
    const r = ratio(mark!, roof!);
    assert.ok(r >= 4.5, `${name}, ${mode}, ${opening}: the marking ${mark} on ${roof}: ${r.toFixed(2)}:1`);
  }
  assert.ok(roles.size >= 6, `three colours of floor in each mode (${[...roles].join(', ')})`);
});

test('role and rank (0.49.0): the lead in the middle of its floor\'s back side, its team in rows facing that side; platforms 0.7 high (the group manager\'s 1.5 times), a lead\'s in its floor\'s accent; the host\'s role words on their edges; the rim and the lead\'s screens', async () => {
  const { studioSplit } = await import('./fixtures/stack/split.ts');
  const { stackDocument, agentParts, AGENT_YAW } = await import('../src/iso-systems/stack/index.ts');
  const { restYaw } = await import('../src/iso-systems/stack/agent.ts');
  const m = structuredClone(studioSplit(true).base.model) as StackModel, { geo } = stackDocument(m);
  // the lead: centred on the floor, at its back; the members in front of it, the aisle clear, seats from the middle outward
  const eng = m.floors.find(f => f.id === 'engine')!, lead = geo.avatars[eng.manager!.id], team = (eng.members ?? []).map(x => geo.avatars[x.id]);
  assert.ok(Math.abs(lead.plinth[0] + 1.8 - geo.W / 2) < 1e-6, 'the lead in the middle');
  assert.ok(team.every(t => t.plinth[1] >= lead.plinth[1] + 3.2 + 2.8 - 1e-6), 'its team in front of it, the aisle clear');
  assert.deepEqual(team.map(t => +(t.plinth[0] + 1.8 - geo.W / 2).toFixed(2)), [-2.2, 2.2, -6.6].slice(0, team.length), 'seats from the middle outward');
  // ranks and heights
  assert.equal(lead.rank, 1); assert.equal(lead.height, 0.7);
  const gm = geo.avatars[m.roof!.members![0].id];
  assert.equal(gm.rank, 2); assert.ok(Math.abs(gm.height! - 1.05) < 1e-9, 'the group manager 1.5 times');
  assert.ok(team.every(t => !t.rank && t.height === 0.7), 'members 0.7, no rank');
  // the drawing: no role words unless the host gives them; the lead's platform in its floor's accent; the rim when asked
  const plain = renderStackSvg(m, { theme: THEME });
  assert.equal(/class="st-role"/.test(plain), false, 'no words of the engine\'s own');
  m.words.roles = { member: 'worker', manager: 'manager', groupManager: 'group manager' }; m.agents = { ...(m.agents ?? {}), leadRim: true };
  const svg = renderStackSvg(m, { theme: THEME });
  for (const w of ['worker', 'manager', 'group manager']) assert.ok(texts(svg).includes(w), w);
  assert.ok(/data-role-word="2" data-min="11"/.test(svg) && /data-role-word="0" data-min="10"/.test(svg), 'each word with its readable size');
  const plinth = (id: string) => svg.slice(svg.indexOf(`data-item="${id}-plinth"`), svg.indexOf('</g></g>', svg.indexOf(`data-item="${id}-plinth"`)));
  assert.notEqual(/class="top" fill="([^"]+)"/.exec(plinth(eng.manager!.id))![1], /class="top" fill="([^"]+)"/.exec(plinth(eng.members![0].id))![1], 'the lead\'s platform in its own colour');
  assert.ok(/data-part="rim"/.test(plinth(eng.manager!.id)) && !/data-part="rim"/.test(plinth(eng.members![0].id)), 'the rim on a lead only');
  // the lead's screen: curved round its front-right by default; curved round its front; flat in front (its back see-through)
  for (const [kind, sees] of [['curved-right', false], ['curved-front', true], ['front', true]] as const) {
    const p = agentParts({ shape: 'sphere', eyes: 'working', screen: 'asked', link: 'connected', lead: true }, { leadScreen: kind }, 'light', 'x');
    const all = p.screen + p.over;
    assert.ok(all.includes(`data-lead-screen="${kind}"`), kind);
    assert.equal(/fill-opacity="\.28"/.test(p.over), sees, `${kind}: a back between the lead and the viewer, see-through`);
    // (the lines and the glyph on the faces the viewer sees: round the front-right they show; a screen in front of the lead shows
    //  the viewer its back)
    if (!sees) assert.ok(/st-scroll/.test(all) && /font-weight="800"[^>]*>\?</.test(all), `${kind}: the working lines and the conversation's glyph`);
  }
  // facing: a lead faces its team; a member its screen, squarely; one that needs a person, the viewer
  assert.equal(restYaw('working', undefined, true), AGENT_YAW.team);
  assert.equal(restYaw('working'), AGENT_YAW.away);
  assert.equal(AGENT_YAW.away, -118);
  assert.equal(restYaw('needs-you', undefined, true), AGENT_YAW.toward);
  // the model's checks
  const bad = structuredClone(m) as unknown as Record<string, any>; bad.agents.leadScreen = 'side'; bad.agents.leadRim = 'yes'; bad.words.roles = { boss: 'x' };
  const said = checkStack(bad as StackModel).map(p => p.path).sort();
  assert.deepEqual(said, ['/agents/leadRim', '/agents/leadScreen', '/words/roles/boss']);
});
