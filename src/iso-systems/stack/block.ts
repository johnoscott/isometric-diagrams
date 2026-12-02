// (0.38.0) block/1: several stacks on one block. The buildings stand in a row along the back of a plate, each a whole stack
// (or, away on another machine, a faint box); the street in front of them, with a door from each building onto it; across
// the street a kiosk with its members beside it, and notices; a road off the block's end to the outline of another block.
// Each building opens in the stack's own ways (`one`, `drawers`, `all`), toward the street or back, with the same poses as
// a stack alone (pose.ts): one building open at a time. The words are all the model's; the engine has none of its own.

import { iso } from '../../iso-core/kernel.ts';
import { compile } from '../compile.ts';
import type { ThemeMode } from '../../iso-objects/resolve.ts';
import { avatarAsset, checkStack, type Floor, type Member, type StackModel, type StackProblem } from './model.ts';
import { stackDrawing, type StackGeometry } from './layout.ts';
import { groupsOf, paintStack, ringAndGlyph } from './paint.ts';
import { closedPose, openPose, poseCss, poseValues, type Pose, type StackMode } from './pose.ts';
import { StackModelError, keyframeRules, openingTimeline } from './render.ts';

/** a building that is a whole stack: its floors bottom up, its roof; its label and sub stand above its core */
export interface StackBuilding { id: string; label: string; sub?: string; stack: { marking: string; floors: Floor[]; roof?: StackModel['roof'] } }
/** a building away (on another machine): a faint box with its door, named */
export interface AwayBuilding { id: string; label: string; sub?: string; state?: string; away: true }
export type Building = StackBuilding | AwayBuilding;
export interface BlockModel {
  version: 1;
  id: string;
  /** lettered along the plate's front edge */
  marking: string;
  /** left to right along the back of the street */
  buildings: Building[];
  /** the street's name, drawn on it */
  street?: { label: string; sub?: string };
  /** across the street: a kiosk, its members standing beside it */
  kiosk?: { id: string; label?: string; sub?: string; members?: Member[] };
  /** across the street, after the kiosk's members */
  notices?: { id: string; label: string; sub?: string }[];
  /** a road off the block's end, to the outline of another block named this */
  road?: { label: string };
  states: StackModel['states'];
  words: StackModel['words'];
  /** (0.49.0) its buildings' members drawn as agents, as a stack's `agents` */
  agents?: StackModel['agents'];
}
export interface BlockOptions {
  theme: string;
  mode?: ThemeMode;
  walls?: boolean;
  /** how a building opens (default 'one'), as a stack's `opening` */
  opening?: StackMode;
  /** drawn open: a building (and, `one`, its floor) */
  open?: { building: string; floor?: string };
  storey?: number;
}
export interface BlockGeometry {
  /** every stack building: its index in the model, its stack model and geometry, and where its origin stands on the block */
  stacks: { index: number; id: string; model: StackModel; geo: StackGeometry; at: [number, number, number] }[];
  /** the kiosk's members: id → [x, y, z] of the avatar's foot */
  kiosk: Record<string, [number, number, number]>;
  /** the plate: [width, depth]; the street: [y0, y1] */
  plate: [number, number];
  street: [number, number];
}

const ID = /^[A-Za-z][\w-]*$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStack = (b: Building): b is StackBuilding => !('away' in b);
const TOP = 0.35;   // the plate's top (the engine's slab region)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** a building's stack as a stack/1 model of its own (the block's states and words; its label above its core) */
export function buildingStack(m: BlockModel, b: StackBuilding): StackModel {
  return { version: 1, id: b.id, marking: b.stack.marking, floors: b.stack.floors, ...(b.stack.roof ? { roof: b.stack.roof } : {}), core: { label: b.label, ...(b.sub ? { sub: b.sub } : {}) }, states: m.states, words: m.words, ...(m.agents ? { agents: m.agents } : {}) };
}

/** what is wrong with a block model, as paths and messages (none: it draws) */
export function checkBlock(m: unknown): StackProblem[] {
  const out: StackProblem[] = [];
  const bad = (path: string, message: string) => out.push({ path, message });
  if (!isObj(m)) return [{ path: '', message: 'a block model is an object' }];
  if (m.version !== 1) bad('/version', 'version: 1');
  if (typeof m.id !== 'string' || !ID.test(m.id)) bad('/id', 'an id: letters, digits, - and _, starting with a letter');
  if (typeof m.marking !== 'string') bad('/marking', 'the plate\'s marking: a string');
  if (!Array.isArray(m.buildings) || !m.buildings.length) bad('/buildings', 'one building or more, left to right');
  const seen = new Map<string, string>();
  const once = (id: unknown, path: string) => { if (typeof id !== 'string') return; if (seen.has(id)) bad(path, `"${id}" is used twice (also ${seen.get(id)})`); else seen.set(id, path); };
  /** every id under a building's stack, so no two buildings share one */
  const ids = (v: unknown, path: string): void => { if (Array.isArray(v)) v.forEach((x, i) => ids(x, `${path}/${i}`)); else if (isObj(v)) { if (typeof v.id === 'string') once(v.id, `${path}/id`); for (const [k, x] of Object.entries(v)) if (k !== 'id') ids(x, `${path}/${k}`); } };
  const label = (b: Record<string, unknown>, p: string) => { if (typeof b.label !== 'string') bad(`${p}/label`, 'its name, as drawn'); };
  (Array.isArray(m.buildings) ? m.buildings : []).forEach((b, i) => {
    const p = `/buildings/${i}`;
    if (!isObj(b)) return bad(p, 'a building is an object');
    if (typeof b.id !== 'string' || !ID.test(b.id)) bad(`${p}/id`, 'an id: letters, digits, - and _, starting with a letter');
    once(b.id, `${p}/id`); label(b, p);
    if (b.away === true) { if (b.state !== undefined && (typeof b.state !== 'string' || !isObj(m.states) || !Object.hasOwn(m.states, b.state))) bad(`${p}/state`, 'a state word the model\'s states has'); return; }
    if (!isObj(b.stack)) return bad(`${p}/stack`, 'a stack ({ marking, floors, roof? }), or away: true');
    // the stack's own checks, on the stack this building is
    const sm = { version: 1, id: b.id, marking: b.stack.marking, floors: b.stack.floors, roof: b.stack.roof, states: m.states, words: m.words, ...(m.agents !== undefined ? { agents: m.agents } : {}) };
    for (const q of checkStack(sm)) if (!['/version', '/id'].includes(q.path)) bad(q.path.startsWith('/floors') || q.path.startsWith('/roof') || q.path === '/marking' ? `${p}/stack${q.path}` : q.path, q.message);
    ids(b.stack, `${p}/stack`);
  });
  if (m.kiosk !== undefined) {
    if (!isObj(m.kiosk)) bad('/kiosk', 'an object: { id, label?, members? }');
    else {
      once(m.kiosk.id, '/kiosk/id');
      if (typeof m.kiosk.id !== 'string' || !ID.test(m.kiosk.id)) bad('/kiosk/id', 'an id');
      (Array.isArray(m.kiosk.members) ? m.kiosk.members : []).forEach((x, j) => {
        const p = `/kiosk/members/${j}`;
        if (!isObj(x) || typeof x.id !== 'string' || !ID.test(x.id)) return bad(`${p}/id`, 'an id');
        once(x.id, `${p}/id`);
        if (typeof x.name !== 'string') bad(`${p}/name`, 'its name, as drawn');
        if (typeof x.state !== 'string' || !isObj(m.states) || !Object.hasOwn(m.states, x.state)) bad(`${p}/state`, 'a state word the model\'s states has');
      });
    }
  }
  (Array.isArray(m.notices) ? m.notices : []).forEach((n, j) => { if (!isObj(n) || typeof n.id !== 'string' || !ID.test(n.id)) bad(`/notices/${j}/id`, 'an id'); else { once(n.id, `/notices/${j}/id`); label(n, `/notices/${j}`); } });
  if (m.street !== undefined && (!isObj(m.street) || typeof m.street.label !== 'string')) bad('/street/label', 'the street\'s name');
  if (m.road !== undefined && (!isObj(m.road) || typeof m.road.label !== 'string')) bad('/road/label', 'the other block\'s name');
  return out;
}

type Node = Record<string, unknown>;
const AWAY: [number, number, number] = [8, 6, 2.2], GAP = 2.4, CORE = 3.4, Y0 = 0.8;

/** The block as the engine's drawing of its plate (the street, doors, kiosk, notices, road) and where each stack stands. */
export function blockDrawing(m: BlockModel, o: { storey?: number } = {}): { doc: Record<string, unknown>; geo: BlockGeometry } {
  const problems = checkBlock(m);
  if (problems.length) throw new StackModelError(problems);
  const stacks: BlockGeometry['stacks'] = [], plateNodes: Node[] = [], routes: Node[] = [];
  const built = m.buildings.map(b => (isStack(b) ? stackDrawing(buildingStack(m, b), o).geo : undefined));
  // the street is as deep as a floor comes out (`one`), so a floor out stands over the street and not over the kiosk
  const depth = Math.max(AWAY[1], ...built.map(g => g?.D ?? 0)), front = Y0 + depth, streetY = front + 1.4;
  const STREET = Math.max(3.2, ...built.map(g => (g ? g.D - (g.H - g.T) - 1.4 + 0.6 : 0)));
  let x = 1.2;
  const door = (id: string, at: [number, number], ghost: boolean) => {
    plateNodes.push({ id, asset: 'gate', role: ghost ? 'grey' : 'lead', size: [1.6, 0.3, 1.0], at, ...(ghost ? { ghost: true } : {}) });
    routes.push({ id: `${id}-way`, from: id, to: `${m.id}-street`, kind: 'control', arrow: false, points: [[at[0] + 0.8, at[1] + 0.4, TOP + 0.01], [at[0] + 0.8, streetY + 0.1, TOP + 0.01]] });
  };
  m.buildings.forEach((b, i) => {
    const g = built[i];
    if (g && isStack(b)) {
      const bx = x + CORE, by = front - g.D;
      stacks.push({ index: i, id: b.id, model: buildingStack(m, b), geo: g, at: [bx, by, TOP] });
      door(`${b.id}-door`, [bx + g.W - 3.2, front + 0.2], false);   // at the right, clear of the lettering
      x = bx + g.W + GAP;
    } else {
      plateNodes.push({ id: b.id, asset: 'block', role: 'grey', ghost: true, size: AWAY, at: [x, front - AWAY[1]], label: b.label, ...(b.sub ? { sub: b.sub } : {}), 'label-at': { side: 'above' } });
      door(`${b.id}-door`, [x + 1.2, front + 0.2], true);
      x += AWAY[0] + GAP;
    }
  });
  const BX = Math.max(30, x - GAP + 1.2);
  // across the street: the kiosk, its members beside it (each on a pad), then the notices
  const kioskY = streetY + STREET + 1.2, kiosk: Record<string, [number, number, number]> = {};
  let kx = 2;
  if (m.kiosk) {
    plateNodes.push({ id: m.kiosk.id, asset: 'block', role: 'slab', size: [2.2, 1.6, 1.6], at: [kx, kioskY], ...(m.kiosk.label ? { label: m.kiosk.label, ...(m.kiosk.sub ? { sub: m.kiosk.sub } : {}) } : {}) });
    routes.push({ id: `${m.kiosk.id}-way`, from: m.kiosk.id, to: `${m.id}-street`, kind: 'control', arrow: false, points: [[kx + 1.1, kioskY, TOP + 0.01], [kx + 1.1, streetY + STREET - 0.1, TOP + 0.01]] });
    kx += 3.4;
    for (const x0 of m.kiosk.members ?? []) {
      plateNodes.push({ id: `${x0.id}-plinth`, asset: 'block', role: 'pad', size: [2.6, 2.4, 0.3], at: [kx, kioskY], nodes: [{ id: x0.id, asset: avatarAsset(x0.avatar), role: x0.role === 'manager' ? 'lead' : 'work', size: [1.3, 1.3, 1.4], at: [0.65, 0.55], label: x0.name, ...(x0.sub ? { sub: x0.sub } : {}), 'label-at': { side: 'above' } }] });
      kiosk[x0.id] = [kx + 1.3, kioskY + 1.2, TOP + 0.3];
      kx += 3.6;
    }
  }
  for (const n of m.notices ?? []) { plateNodes.push({ id: n.id, asset: 'screen', face: 'desktop', label: n.label, ...(n.sub ? { sub: n.sub } : {}), at: [kx + 0.6, kioskY + 0.4] }); kx += 3.4; }
  const BY = kioskY + 4.2;
  const plate: Node = {
    id: m.id, kind: 'slab', label: m.marking, role: 'grey', size: [Math.max(BX, kx + 1), BY], at: [0, 0],
    regions: [{ id: `${m.id}-street`, kind: 'zone', 'label-style': 'none', size: [Math.max(BX, kx + 1) - 2, STREET], at: [1, streetY] }],
    nodes: plateNodes,
  };
  const W = Math.max(BX, kx + 1);
  const outside: Node[] = m.road ? [
    { id: `${m.id}-road`, asset: 'block', role: 'slab', size: [4.3, STREET, 0.12], at: [W, streetY] },
    { id: `${m.id}-beyond`, asset: 'block', role: 'grey', ghost: true, size: [8, 11, 0.35], at: [W + 4.3, streetY - 3.5], label: m.road.label },
  ] : [];
  const notes = m.street ? [{ label: m.street.label, ...(m.street.sub ? { sub: m.street.sub } : {}), at: [W * 0.62, streetY + STREET / 2, TOP + 0.05] }] : [];
  const doc = { isodiag: 1, title: m.marking, scenes: [{ id: m.id, title: m.marking, aria: m.marking, legend: false, regions: [plate], nodes: outside, routes, notes }] };
  return { doc, geo: { stacks, kiosk, plate: [W, BY], street: [streetY, streetY + STREET] } };
}

/** the pose a block's `open` asks for, per stack building */
export function blockPoses(geo: BlockGeometry, mode: StackMode, open?: { building: string; floor?: string }): Pose[] {
  return geo.stacks.map(s => {
    if (!open || open.building !== s.id) return closedPose(s.geo);
    if (mode !== 'one') return openPose(s.geo, mode);
    const k = open.floor === undefined ? -1 : s.geo.floors.indexOf(open.floor);
    if (k < 0 || k === s.geo.floors.length - 1) throw new Error(`open: no floor "${open.floor}" in "${s.id}" that can open (${s.geo.floors.slice(0, -1).join(', ')})`);
    return openPose(s.geo, 'one', k);
  });
}

/** a block's poses as CSS: each building's, scoped to it; and what is across the street unnamed while floors are out over it */
export function blockCss(geo: BlockGeometry, poses: Pose[], mode: StackMode, open: boolean): string {
  return geo.stacks.map((s, i) => poseCss(s.geo, poses[i], mode, `.st-b${i} `)).join('') + `.st-under{opacity:${open && mode === 'all' ? 0 : 1}}`;
}

/** The block as one SVG (its buildings posed by CSS inside it, closed unless `open`). Throws StackModelError. */
export function renderBlockSvg(m: BlockModel, o: BlockOptions): string {
  const { svg, geo, mode } = drawnBlock(m, o);
  if (o.open && !m.buildings.some(b => b.id === o.open!.building && isStack(b))) throw new Error(`open: no stack building "${o.open.building}"`);
  const poses = blockPoses(geo, mode, o.open);
  return svg.replace(/(<svg[^>]*>)/, `$1<style>${blockCss(geo, poses, mode, !!o.open)}</style>`);
}

/** the plate drawn by the engine, every stack painted and stood in its place (unposed), and the kiosk's rings and glyphs */
export function drawnBlock(m: BlockModel, o: BlockOptions): { svg: string; geo: BlockGeometry; mode: StackMode } {
  const mode = o.opening ?? 'one', { doc, geo } = blockDrawing(m, o);
  const comp = (d: unknown) => { const c = compile(JSON.stringify(d), o.theme, { mode: o.mode ?? 'light', resolveVars: true }); if (!c.ok) throw new Error(c.diags.filter(x => x.severity === 'error').map(x => x.message).join('\n')); return c.scenes[0].rendered.svg; };
  let svg = comp(doc);
  const box = (s: string) => /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(s)!.slice(1).map(Number);
  let [x0, y0, w0, h0] = box(svg), x1 = x0 + w0, y1 = y0 + h0;
  let buildings = '';
  geo.stacks.forEach((s, i) => {
    const painted = paintStack(comp(stackDrawing(s.model, o).doc), s.model, s.geo, { walls: o.walls !== false, mode, pose: false });
    const [dx, dy] = iso(...s.at), [bx, by, bw, bh] = box(painted);
    x0 = Math.min(x0, bx + dx); y0 = Math.min(y0, by + dy); x1 = Math.max(x1, bx + dx + bw); y1 = Math.max(y1, by + dy + bh);
    const inner = painted.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    buildings += `<g class="st-b st-b${i}" data-building="${esc(s.id)}" transform="translate(${dx.toFixed(1)} ${dy.toFixed(1)})">${inner}</g>`;
  });
  // the blocks layer: the kiosk, its members and the notices first (a building's floors out, `all`, pass over them), then the
  // buildings, then their doors (in front of each building's face)
  {
    const g0 = svg.indexOf('<g class="g-blocks">') + '<g class="g-blocks">'.length, g1 = svg.indexOf('<g class="g-air">') - 4;
    const doorIds = new Set(m.buildings.map(b => `${b.id}-door`)), groups = groupsOf(svg.slice(g0, g1));
    const pick = (doors: boolean) => groups.filter(g => doorIds.has(g.id) === doors).map(g => g.text).join('');
    svg = svg.slice(0, g0) + pick(false) + buildings + pick(true) + svg.slice(g1);
  }
  // the kiosk's members' rings (each just after its pad, which it lies on) and glyphs (with the labels)
  let glyphs = '';
  for (const x of m.kiosk?.members ?? []) {
    const st = Object.hasOwn(m.states, x.state) ? m.states[x.state] : { tone: 'idle' as const, glyph: undefined };
    const r = ringAndGlyph(x.id, geo.kiosk[x.id], st.tone, st.glyph, 'st-under');
    const g0 = svg.indexOf('<g class="g-blocks">'), g = groupsOf(svg.slice(g0)).find(q => q.id === `${x.id}-plinth`);
    if (g) svg = svg.slice(0, g0 + g.end) + r.ring + svg.slice(g0 + g.end);
    glyphs += r.glyph;
  }
  { const at = svg.lastIndexOf('<g class="g-marks">'); svg = svg.slice(0, at) + glyphs + svg.slice(at); }   // the plate's own (a building's layers are inside it, earlier)
  // what stands across the street, named: tagged st-under, so its names hide while a building's floors are out over it (`all`)
  const under = new Set([...(m.kiosk ? [m.kiosk.id, ...(m.kiosk.members ?? []).map(x => x.id)] : []), ...(m.notices ?? []).map(n => n.id)]);
  {
    const l0 = svg.lastIndexOf('<g class="g-labels">') + '<g class="g-labels">'.length, l1 = svg.lastIndexOf('<g class="g-marks">');
    const body = svg.slice(l0, l1).replace(/<g data-item="([^"]*)"/g, (t, id: string) => (under.has(id) ? `<g class="st-under" data-item="${id}"` : t));
    svg = svg.slice(0, l0) + body + svg.slice(l1);
  }
  // the frame: the plate's and every building's (each already has room for the opening's furthest pose)
  svg = svg.replace(/viewBox="[^"]*"/, `viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}"`);
  return { svg, geo, mode };
}

export interface BlockAnimationOptions extends Omit<BlockOptions, 'open'> {
  /** the stack buildings that open in turn (default: every one, left to right) */
  buildings?: string[];
  /** ms a floor (`one`) or a building (`drawers`, `all`) holds open */
  hold?: number;
  loop?: boolean;
}
/** (0.38.0) A block whose buildings open and close in turn, as one SVG that plays by itself (CSS keyframes, no script): each
 *  building as renderStackAnimatedSvg opens a stack alone (`one`: each floor with people, in turn), one building at a time.
 *  Reduced motion shows the block closed (`one`) or its first building open. */
export function renderBlockAnimatedSvg(m: BlockModel, o: BlockAnimationOptions): { svg: string; duration: number } {
  const { svg, geo, mode } = drawnBlock(m, o);
  const want = o.buildings ?? geo.stacks.map(s => s.id);
  for (const id of want) if (!geo.stacks.some(s => s.id === id)) throw new Error(`buildings: no stack building "${id}"`);
  const turns: { i: number; start: number; T: number; at: (t: number) => Pose }[] = [];
  let T = 0;
  for (const id of want) {
    const i = geo.stacks.findIndex(s => s.id === id), s = geo.stacks[i], tl = openingTimeline(s.model, s.geo, mode, o.hold !== undefined ? { hold: o.hold } : {});
    turns.push({ i, start: T, T: tl.T, at: tl.at }); T += tl.T;
  }
  const poseAt = (t: number): Pose[] => geo.stacks.map((s, i) => { const u = turns.find(x => x.i === i && t >= x.start && t <= x.start + x.T); return u ? u.at(t - u.start) : closedPose(s.geo); });
  const sample = (t: number) => {
    const poses = poseAt(t), out: Record<string, Record<string, string>> = {};
    geo.stacks.forEach((s, i) => { for (const [c, v] of Object.entries(poseValues(s.geo, poses[i], mode))) out[`.st-b${i} .${c}`] = v; });
    // all: what is across the street loses its names while a staircase is out over it
    const most = Math.max(0, ...poses.flatMap(p => Object.values(p).map(x => x.open)));
    out['.st-under'] = { opacity: mode === 'all' ? Math.max(0, 1 - most * 3).toFixed(3) : '1' };
    return out;
  };
  const rest = mode === 'one' || !turns.length ? geo.stacks.map(s => closedPose(s.geo)) : blockPoses(geo, mode, { building: geo.stacks[turns[0].i].id });
  const still = svg.replace(/(<svg[^>]*>)/, `$1<style>${blockCss(geo, rest, mode, mode !== 'one' && turns.length > 0)}${keyframeRules(T, sample, o.loop !== false)}</style>`);
  return { svg: still, duration: T };
}
