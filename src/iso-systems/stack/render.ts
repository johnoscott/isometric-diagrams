// (0.36.0) A stack/1 model drawn: renderStackSvg (the whole stack, closed or with one floor out; one SVG that needs nothing
// else) and stackMarkSvg (the tiny sidebar mark: the floors as bands, one dot for the most urgent tone, no words).

import { iso } from '../../iso-core/kernel.ts';
import { compile } from '../compile.ts';
import type { ThemeMode } from '../../iso-objects/resolve.ts';
import { checkStack, stackTone, type StackModel } from './model.ts';
import { stackDrawing, type StackGeometry } from './layout.ts';
import { paintStack, agentsAfter, TONE_COLOURS } from './paint.ts';
import { closedPose, openPose, poseValues, type Pose, type StackMode } from './pose.ts';

export interface StackSvgOptions {
  /** the theme's text (themes/default.yaml) */
  theme: string;
  mode?: ThemeMode;
  /** each storey boxed in its slab's colours (default true): closed, the stack reads as a building */
  walls?: boolean;
  /** how the stack opens (default 'one'; `mode` is the theme's, light or dark): `one`, a floor out toward the viewer just clear of the floor above; `drawers`,
   *  every floor above the base slid back; `all`, every floor below the roof out toward the viewer, a staircase */
  opening?: StackMode;
  /** drawn open: a floor's id (`one`), or true (`drawers`, `all`: the whole opening) */
  open?: string | true;
  /** floor to floor, grid units (default 2.6) */
  storey?: number;
}
export class StackModelError extends Error {
  readonly problems: { path: string; message: string }[];
  constructor(problems: { path: string; message: string }[]) { super(problems.map(p => `${p.path || '/'}: ${p.message}`).join('\n')); this.problems = problems; }
}

/** The model as the engine's drawing (its document and geometry), for a host that compiles it itself. Throws StackModelError. */
export function stackDocument(m: StackModel, o: Pick<StackSvgOptions, 'storey'> = {}): { doc: Record<string, unknown>; geo: StackGeometry } {
  const problems = checkStack(m);
  if (problems.length) throw new StackModelError(problems);
  return stackDrawing(m, o);
}

/** The whole stack as one SVG. Throws StackModelError for a model with faults. */
export function renderStackSvg(m: StackModel, o: StackSvgOptions): string {
  const { svg, geo, mode } = drawn(m, o);
  return paintStack(svg, m, geo, { walls: o.walls !== false, mode, pose: poseFor(m, geo, mode, o.open), theme: o.mode ?? 'light' });
}
/** the engine's drawing of the model, before it is painted */
function drawn(m: StackModel, o: Pick<StackSvgOptions, 'theme' | 'storey' | 'mode' | 'opening'>): { svg: string; geo: StackGeometry; mode: StackMode } {
  const { doc, geo } = stackDocument(m, o);
  const c = compile(JSON.stringify(doc), o.theme, { mode: o.mode ?? 'light', resolveVars: true });
  if (!c.ok) throw new Error(c.diags.filter(d => d.severity === 'error').map(d => d.message).join('\n'));
  return { svg: c.scenes[0].rendered.svg, geo, mode: o.opening ?? 'one' };
}
/** the pose an `open` asks for in a mode */
export function poseFor(m: StackModel, geo: StackGeometry, mode: StackMode, open: string | true | undefined): Pose {
  if (open === undefined) return closedPose(geo);
  if (open === true) { if (mode === 'one') throw new Error('open: true is for drawers and all; one opens a floor (its id)'); return openPose(geo, mode); }
  const k = geo.floors.indexOf(open);
  if (k < 0 || k === geo.floors.length - 1) throw new Error(`open: no floor "${open}" that can open (${geo.floors.slice(0, -1).join(', ')})`);
  if (mode !== 'one') return openPose(geo, mode);
  return openPose(geo, 'one', k);
}

export interface StackAnimationOptions extends Omit<StackSvgOptions, 'open'> {
  /** one: the floors that open in turn (default: every floor with a manager or members) */
  cycle?: string[];
  /** ms a floor (one) or the stack (drawers, all) holds open (default 2500 one, 3000 the others) */
  hold?: number;
  loop?: boolean;
}
/** (0.37.0) A stack opening and closing, as one SVG that plays by itself (CSS keyframes inside it, no script): `one`, each
 *  floor of the cycle out in turn, walls sinking, held, back; `drawers`, the cascade back from the base up and in from the top;
 *  `all`, the staircase out from the top down and in from the bottom up. Reduced motion shows `one` closed and the other two
 *  open. The same poses as renderStackSvg and mountStack. */
export function renderStackAnimatedSvg(m: StackModel, o: StackAnimationOptions): { svg: string; duration: number } {
  const { svg, geo, mode } = drawn(m, o);
  const { T, at, rest } = openingTimeline(m, geo, mode, o);
  // (0.42.0) agents: painted in the closed order, each that comes in front of a higher floor during the opening painted again
  // after the highest it reaches; the keyframes show one copy or the other as its floor moves (an export can't reorder)
  const ids = Object.keys(geo.avatars), STEP = 80, closed = closedPose(geo);
  const reach: Record<string, number> = {};
  if (geo.agents) for (let t = 0; t <= T; t += STEP) for (const [id, j] of Object.entries(agentsAfter(geo, at(t)))) if (j !== geo.avatars[id].floor) reach[id] = Math.max(reach[id] ?? 0, j);
  const front = (t: number, id: string) => agentsAfter(geo, at(t))[id] >= reach[id];
  const agentKeys = (t: number) => Object.fromEntries(Object.keys(reach).flatMap(id => { const i = ids.indexOf(id), on = front(t, id); return [[`.st-ag${i}`, { opacity: on ? '0' : '1' }], [`.st-agl${i}`, { opacity: on ? '1' : '0' }]]; }));
  const rules = keyframeRules(T, t => ({ ...Object.fromEntries(Object.entries(poseValues(geo, at(t), mode)).map(([c, v]) => [`.${c}`, v])), ...agentKeys(t) }), o.loop !== false);
  // the still underneath is `rest` (what reduced motion shows); the keyframes run over it
  const restAgents = Object.keys(reach).map(id => { const i = ids.indexOf(id), on = agentsAfter(geo, rest)[id] >= reach[id]; return `.st-ag${i}{opacity:${on ? 0 : 1}}.st-agl${i}{opacity:${on ? 1 : 0}}`; }).join('');
  const painted = paintStack(svg, m, geo, { walls: o.walls !== false, mode, pose: rest, orderFor: closed, lateCopies: reach, theme: o.mode ?? 'light', links: false });   // (0.46.0: an export's floors move; its links would not)
  return { svg: painted.replace('</style>', restAgents + rules + '</style>'), duration: T };
}

/** (0.38.0, from 0.37.0's export) an opening over time for one stack: its length, its pose at a time, and its pose at rest
 *  (what reduced motion shows: `one` closed, the others open). It starts and ends closed. */
export function openingTimeline(m: StackModel, geo: StackGeometry, mode: StackMode, o: { cycle?: string[]; hold?: number } = {}): { T: number; at: (t: number) => Pose; rest: Pose } {
  const ROOF = geo.floors.length - 1, smooth = (p: number) => { const q = Math.min(1, Math.max(0, p)); return q * q * (3 - 2 * q); };
  if (mode === 'one') {
    const cycle = (o.cycle ?? m.floors.filter(f => f.manager !== undefined || f.members?.length).map(f => f.id)).map(id => geo.floors.indexOf(id)).filter(k => k >= 0 && k < ROOF);
    const REST0 = 1600, OUT = 1000, HOLD = o.hold ?? 2500, BACK = 1000, GAP = 600, TURN = OUT + HOLD + BACK + GAP, full = openPose(geo, 'one', cycle[0] ?? 0)[cycle[0] ?? 0].u;
    const at = (t: number) => { const p = closedPose(geo); cycle.forEach((k, i) => { const u = t - REST0 - i * TURN; const f = u < 0 || u > OUT + HOLD + BACK ? 0 : u < OUT ? smooth(u / OUT) : u < OUT + HOLD ? 1 : 1 - smooth((u - OUT - HOLD) / BACK); p[k] = { u: full * f, open: f }; }); return p; };
    return { T: REST0 + TURN * Math.max(1, cycle.length), at, rest: closedPose(geo) };
  }
  const order = mode === 'all' ? Array.from({ length: ROOF }, (_, i) => ROOF - 1 - i) : Array.from({ length: ROOF }, (_, i) => i + 1);
  const REST0 = 1200, OUT = 1600, STAG = mode === 'all' ? 300 : 250, HOLD = o.hold ?? 3000, BACK = 1400, REST1 = 1000;
  const OPEN_END = REST0 + STAG * (order.length - 1) + OUT, end = openPose(geo, mode);
  const e = (k: number, t: number) => { const i = order.indexOf(k), o0 = REST0 + i * STAG, c0 = OPEN_END + HOLD + (order.length - 1 - i) * STAG; return t < c0 ? smooth((t - o0) / OUT) : 1 - smooth((t - c0) / BACK); };
  const at = (t: number) => {
    const p = closedPose(geo);
    if (mode === 'all') for (const k of order) { const f = e(k, t); p[k] = { u: end[k].u * f, open: f, z: (end[k].z ?? 0) * f }; }
    // drawers: a cascade, each split carrying the floors above it (back, and up)
    else for (const k of order) { let u = 0, z = 0; for (let i = 1; i <= k; i++) { u += end[1].u * e(i, t); z += (end[1].z ?? 0) * e(i, t); } p[k] = { u, open: e(k, t), z }; }
    return p;
  };
  return { T: OPEN_END + HOLD + STAG * (order.length - 1) + BACK + REST1, at, rest: end };
}

/** (0.38.0) CSS keyframes from values sampled over time (selector → property → value), kept only where they change; each
 *  selector animated over the whole length, and still under reduced motion */
export function keyframeRules(T: number, sample: (t: number) => Record<string, Record<string, string>>, loop: boolean, STEP = 80): string {
  const n = Math.ceil(T / STEP), times = Array.from({ length: n + 1 }, (_, i) => Math.min(T, i * STEP));
  const series = new Map<string, Map<string, string[]>>();
  times.forEach((t, i) => { for (const [sel, props] of Object.entries(sample(t))) for (const [prop, v] of Object.entries(props)) { const c = series.get(sel) ?? series.set(sel, new Map()).get(sel)!; (c.get(prop) ?? c.set(prop, []).get(prop)!)[i] = v; } });
  const pc = (i: number) => `${((100 * times[i]) / T).toFixed(2)}%`, rules: string[] = [], anims: string[] = [];
  for (const [sel, props] of series) {
    const names: string[] = [];
    for (const [prop, vals] of props) {
      if (vals.every(v => v === vals[0])) continue;
      const keep = vals.map((v, i) => i === 0 || i === vals.length - 1 || v !== vals[i - 1] || v !== vals[i + 1]);
      const name = `${sel.replace(/^\./, '').replace(/ \./g, '-')}-${prop === 'transform' ? 't' : 'o'}`;
      rules.push(`@keyframes ${name}{${vals.map((v, i) => (keep[i] ? `${pc(i)}{${prop}:${v}}` : '')).join('')}}`);
      names.push(name);
    }
    if (names.length) { rules.push(`${sel}{animation:${names.map(x => `${x} ${(T / 1000).toFixed(2)}s linear ${loop ? 'infinite' : '1 forwards'}`).join(',')}}`); anims.push(sel); }
  }
  rules.push(`@media (prefers-reduced-motion:reduce){${anims.join(',')}{animation:none!important}}`);
  return rules.join('');
}

export interface StackMarkOptions {
  /** px high (default 24) */
  height?: number;
  /** what a screen reader says; none: aria-hidden (the host's row names it) */
  title?: string;
  /** each floor's band colour, by its index (default: a neutral ramp) */
  colours?: string[];
}
/** The sidebar mark: the floors as bands of a small block, bottom up, and one dot in the most urgent tone. No words. */
export function stackMarkSvg(m: StackModel, o: StackMarkOptions = {}): string {
  const problems = checkStack(m);
  if (problems.length) throw new StackModelError(problems);
  const n = m.floors.length + 1, w = 3, d = 2, h = 0.8, top = n * h;
  const P = (x: number, y: number, z: number) => iso(x, y, z);
  const box = [P(0, d, 0), P(w, d, 0), P(w, 0, 0), P(w, 0, top), P(0, 0, top), P(0, d, top)];
  const xs = box.map(p => p[0]), ys = box.map(p => p[1]);
  const pad = 6, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, vw = Math.max(...xs) - x0 + pad + 14, vh = Math.max(...ys) - y0 + pad;
  const ramp = ['#9ea2ad', '#c9c2b2', '#7d9fdb', '#6a8fd6', '#5d82cc', '#8f94a0', '#c9c2b2'];
  const col = (k: number) => o.colours?.[k] ?? (k === n - 1 ? '#d8d2c3' : ramp[k % ramp.length]);
  const f = (ps: [number, number][]) => ps.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  let bands = '';
  for (let k = 0; k < n; k++) {
    const za = k * h, zb = za + h;
    bands += `<polygon points="${f([P(0, d, za), P(w, d, za), P(w, d, zb), P(0, d, zb)])}" fill="${col(k)}" stroke="#3d4049" stroke-width="1.5"/>`;
    bands += `<polygon points="${f([P(w, 0, za), P(w, d, za), P(w, d, zb), P(w, 0, zb)])}" fill="${col(k)}" fill-opacity=".8" stroke="#3d4049" stroke-width="1.5"/>`;
  }
  bands += `<polygon points="${f([P(0, 0, top), P(w, 0, top), P(w, d, top), P(0, d, top)])}" fill="${col(n - 1)}" stroke="#3d4049" stroke-width="1.5"/>`;
  const t = stackTone(m), dot = P(w, 0, top);
  const dotSvg = t ? `<circle cx="${(dot[0] + 6).toFixed(1)}" cy="${(dot[1] - 2).toFixed(1)}" r="9" style="fill:var(--stack-tone-${t},${TONE_COLOURS[t]})" stroke="#fff" stroke-width="3" data-tone="${t}"/>` : '';
  const height = o.height ?? 24, width = (height * vw) / vh;
  const a11y = o.title ? `role="img" aria-label="${o.title.replace(/[&<"]/g, c => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&quot;'))}"` : 'aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0.toFixed(1)} ${y0.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}" width="${width.toFixed(1)}" height="${height}" ${a11y}>${bands}${dotSvg}</svg>`;
}
