// (0.43.0) A show over a stack: named states (an opening and statuses), named views (the camera: what to frame), and a
// timeline of steps that play in order, each easing from the last. show/1 is plain data (YAML or JSON); this module reads it
// and says, for any moment, what the stack shows then: so a show can be played, paused, stepped and sought to any time.
// Pure: no DOM, no clock. The element plays it (docs/STACK.md, "Shows").

import { iso } from '../../iso-core/kernel.ts';
import { LOOKS, statusFor, type ItemStatus, type Look, type StackObject } from './objects.ts';
import type { StackGeometry } from './layout.ts';
import type { Pose, StackMode } from './pose.ts';
import { agentHeight } from './agent.ts';
import type { StackModel } from './model.ts';

/** what a state or a step may set: the opening, what is open, and statuses (a status, or a look's name for short) */
export interface ShowState { opening?: StackMode; open?: string | true | null; set?: Record<string, ItemStatus | Look | string>; /** (0.47.0) the building shown from then on: one the host gives (el.buildings), by name */ building?: string }
/** a view: what the camera frames ('all': the whole drawing; else an object's id: a workspace's floor, a member's station),
 *  with a margin (px, the drawing's) and a zoom beyond the fit */
export interface ShowView { fit: string; margin?: number; zoom?: number }
/** a step: a state (by name) and/or its own changes, a view (by name; null: the whole drawing), what it says, how long it
 *  holds (default 3s), and what follows it (then: each after a moment, in order) */
export interface ShowStep extends ShowState {
  state?: string; view?: string | null; say?: string | { title?: string; text?: string };
  hold?: string | number;
  then?: (ShowState & { view?: string | null; after?: string | number })[];
}
export interface ShowStory { title?: string; timeline: ShowStep[] }
export interface ShowDoc { show: 1; title?: string; states?: Record<string, ShowState>; views?: Record<string, ShowView>; timeline?: ShowStep[]; stories?: Record<string, ShowStory> }
export interface ShowProblem { path: string; message: string }

/** a time: '3s', '800ms', or a number of ms */
export function msOf(v: string | number | undefined, fallback: number): number {
  if (v === undefined) return fallback;
  if (typeof v === 'number') return v;
  const m = /^\s*([\d.]+)\s*(ms|s)?\s*$/.exec(v); if (!m) return NaN;
  return Number(m[1]) * (m[2] === 'ms' ? 1 : 1000);
}
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const OPENINGS = ['one', 'drawers', 'all'];

/** Every fault in a show, by its path; with the objects, every id it names is checked too; (0.47.0) with the buildings' names,
 *  every building it names */
export function checkShow(doc: unknown, objects?: StackObject[], buildings?: string[]): ShowProblem[] {
  const out: ShowProblem[] = [], bad = (path: string, message: string) => out.push({ path, message });
  if (!isObj(doc)) return [{ path: '', message: 'a show is an object: show: 1, states, views, a timeline or stories' }];
  if (doc.show !== 1) bad('/show', 'show: 1');
  const ids = objects ? new Set(objects.flatMap(o => [o.id, o.modelId])) : undefined;
  const states = isObj(doc.states) ? doc.states : {}, views = isObj(doc.views) ? doc.views : {};
  const state = (s: unknown, p: string) => {
    if (!isObj(s)) return bad(p, 'an object: opening, open, set');
    if (s.opening !== undefined && !OPENINGS.includes(s.opening as string)) bad(`${p}/opening`, `one of ${OPENINGS.join(', ')}`);
    if (s.building !== undefined && (typeof s.building !== 'string' || (buildings && !buildings.includes(s.building)))) bad(`${p}/building`, `a building the host gives (${buildings?.join(', ') || 'none'})`);
    if (s.open !== undefined && s.open !== null && s.open !== true && typeof s.open !== 'string') bad(`${p}/open`, 'a floor\'s id, true (the whole opening) or null (closed)');
    if (s.set !== undefined) {
      if (!isObj(s.set)) bad(`${p}/set`, 'statuses by object id');
      else for (const [id, v] of Object.entries(s.set)) {
        if (ids && !ids.has(id)) bad(`${p}/set/${id}`, `no object "${id}"`);
        if (typeof v !== 'string' && !isObj(v)) bad(`${p}/set/${id}`, 'a status, or a look\'s name');
      }
    }
  };
  for (const [k, s] of Object.entries(states)) state(s, `/states/${k}`);
  for (const [k, v] of Object.entries(views)) {
    if (!isObj(v) || typeof v.fit !== 'string') { bad(`/views/${k}`, 'fit: all, or an object\'s id'); continue; }
    if (ids && v.fit !== 'all' && !ids.has(v.fit)) bad(`/views/${k}/fit`, `no object "${v.fit}"`);
    if (v.margin !== undefined && typeof v.margin !== 'number') bad(`/views/${k}/margin`, 'a number (px)');
    if (v.zoom !== undefined && (typeof v.zoom !== 'number' || v.zoom <= 0)) bad(`/views/${k}/zoom`, 'a number above 0');
  }
  const timeline = (t: unknown, p: string) => {
    if (!Array.isArray(t) || !t.length) return bad(p, 'one step or more');
    t.forEach((s, i) => {
      const q = `${p}/${i}`; state(s, q); if (!isObj(s)) return;
      if (s.state !== undefined && (typeof s.state !== 'string' || !Object.hasOwn(states, s.state))) bad(`${q}/state`, `a state the show names (${Object.keys(states).join(', ') || 'none'})`);
      if (s.view !== undefined && s.view !== null && (typeof s.view !== 'string' || !Object.hasOwn(views, s.view))) bad(`${q}/view`, `a view the show names (${Object.keys(views).join(', ') || 'none'}), or null`);
      if (s.hold !== undefined && !(msOf(s.hold as string, 0) > 0)) bad(`${q}/hold`, 'a time: 3s, 800ms');
      (Array.isArray(s.then) ? s.then : s.then === undefined ? [] : (bad(`${q}/then`, 'a list'), [])).forEach((x: unknown, j: number) => { state(x, `${q}/then/${j}`); if (isObj(x) && x.view !== undefined && x.view !== null && !Object.hasOwn(views, x.view as string)) bad(`${q}/then/${j}/view`, 'a view the show names, or null'); });
    });
  };
  if (doc.timeline !== undefined) timeline(doc.timeline, '/timeline');
  if (doc.stories !== undefined) { if (!isObj(doc.stories)) bad('/stories', 'stories by name'); else for (const [k, s] of Object.entries(doc.stories)) { if (!isObj(s)) bad(`/stories/${k}`, 'title, timeline'); else timeline(s.timeline, `/stories/${k}/timeline`); } }
  if (doc.timeline === undefined && doc.stories === undefined) bad('', 'a timeline, or stories');
  return out;
}

/** one change at a moment: what it sets (statuses resolved), the opening, what is open, the view */
export interface ShowAct { at: number; step: number; set?: Record<string, ItemStatus | string>; opening?: StackMode; open?: string | true | null; view?: string | null; building?: string }
export interface ShowPlan {
  title?: string;
  /** each step: its start and end (ms) and what it says */
  beats: { name: string; index: number; start: number; end: number; say?: { title?: string; text?: string } }[];
  acts: ShowAct[];
  duration: number;
  views: Record<string, ShowView>;
}
/** after a step's own move, each `then` comes this long after the one before */
export const THEN_AFTER = 1000;

/** The show's plan (one story, or its timeline): every step's time and every change's moment, the shorthand resolved (a look's
 *  name for an object of a kind becomes that look's status). Throws for a show with faults. */
export function showPlan(doc: ShowDoc, story?: string, objects?: StackObject[], buildings?: string[]): ShowPlan {
  const p = checkShow(doc, objects, buildings); if (p.length) throw new Error(p.map(x => `${x.path || '/'}: ${x.message}`).join('\n'));
  const st = story !== undefined ? doc.stories?.[story] : undefined;
  if (story !== undefined && !st) throw new Error(`no story "${story}" (there is ${Object.keys(doc.stories ?? {}).join(', ') || 'none'})`);
  const steps = st?.timeline ?? doc.timeline ?? Object.values(doc.stories ?? {})[0]?.timeline ?? [];
  const kindOf = new Map((objects ?? []).flatMap(o => [[o.id, o.kind], [o.modelId, o.kind]] as const));
  const resolve = (set: ShowState['set']) => set && Object.fromEntries(Object.entries(set).map(([id, v]) => [id, typeof v === 'string' && (LOOKS as readonly string[]).includes(v) && kindOf.has(id) ? statusFor(v as Look, kindOf.get(id)!) : v]));
  const beats: ShowPlan['beats'] = [], acts: ShowAct[] = [];
  let t = 0;
  steps.forEach((s, i) => {
    const named = s.state ? doc.states![s.state] : {};
    const set = { ...(named.set ?? {}), ...(s.set ?? {}) };
    const act: ShowAct = { at: t, step: i };
    if (Object.keys(set).length) act.set = resolve(set);
    const opening = s.opening ?? named.opening, open = s.open !== undefined ? s.open : named.open;
    if (opening !== undefined) act.opening = opening;
    if (open !== undefined) act.open = open;
    if (s.view !== undefined) act.view = s.view;
    const building = s.building ?? named.building; if (building !== undefined) act.building = building;
    acts.push(act);
    (s.then ?? []).forEach((x, j) => {
      const a: ShowAct = { at: t + msOf(x.after, THEN_AFTER) * (j + 1), step: i };
      if (x.set) a.set = resolve(x.set); if (x.building !== undefined) a.building = x.building; if (x.opening !== undefined) a.opening = x.opening; if (x.open !== undefined) a.open = x.open; if (x.view !== undefined) a.view = x.view;
      acts.push(a);
    });
    const say = typeof s.say === 'string' ? { title: s.say } : s.say;
    const hold = msOf(s.hold, 3000);
    beats.push({ name: `step ${i + 1}`, index: i, start: t, end: t + hold, ...(say ? { say } : {}) });
    t += hold;
  });
  acts.sort((a, b) => a.at - b.at);
  return { ...(st?.title ?? doc.title ? { title: st?.title ?? doc.title } : {}), beats, acts, duration: t, views: doc.views ?? {} };
}

/** what the show shows at a moment: every status set so far (merged, partial on partial), the opening, what is open, the view,
 *  the step, and when each of the last changes came (for a move to ease from) */
export interface ShowAt { set: Record<string, ItemStatus | string>; opening?: StackMode; open?: string | true | null; view: string | null; step: number; viewSince: number; prevView: string | null; /** (0.47.0) the building by then (none: the element's own stack) */ building?: string }
export function showAt(plan: ShowPlan, t: number): ShowAt {
  const out: ShowAt = { set: {}, view: null, step: 0, viewSince: -Infinity, prevView: null };
  for (const a of plan.acts) {
    if (a.at > t) break;
    if (a.set) for (const [id, v] of Object.entries(a.set)) { const was = out.set[id]; out.set[id] = typeof v === 'string' || typeof was !== 'object' ? v : { ...was, ...v, ...(v.drift === null ? { drift: undefined } : {}) }; }
    if (a.opening !== undefined) out.opening = a.opening;
    if (a.building !== undefined) out.building = a.building;
    if (a.open !== undefined) out.open = a.open;
    if (a.view !== undefined && a.view !== out.view) { out.prevView = out.view; out.view = a.view; out.viewSince = a.at; }
    out.step = a.step;
  }
  return out;
}

/** A view's frame, in the drawing's units, at a pose: what it fits (a floor, a member's station, or the whole drawing: `own`),
 *  its margin, fitted to an aspect (width / height) and zoomed. Measured from the stack's geometry, not the page. */
export function viewBoxOf(view: ShowView | null | undefined, geo: StackGeometry, model: StackModel, pose: Pose, own: [number, number, number, number], aspect: number, objects?: StackObject[]): [number, number, number, number] {
  const u = (k: number) => pose[k]?.u ?? 0, zz = (k: number) => pose[k]?.z ?? 0, tall = geo.agents ? agentHeight(model.agents) + 0.6 : 1.8;
  // (0.49.2) the whole drawing as posed: its own frame (the closed drawing, its core and words) and every floor where the pose puts
  // it (opened all, the staircase reaches out of the closed drawing's frame), fitted to the aspect
  if (!view || view.fit === 'all') {
    const pts = geo.floors.flatMap((_, k) => [0, geo.W].flatMap(x => [u(k), geo.D + u(k)].flatMap(y => [geo.Z[k] + zz(k), geo.Z[k] + zz(k) + geo.T + 0.7 + tall].map(z => iso(x, y, z)))));
    const x0 = Math.min(own[0], ...pts.map(q => q[0] - 30)), y0 = Math.min(own[1], ...pts.map(q => q[1] - 30)), x1 = Math.max(own[0] + own[2], ...pts.map(q => q[0] + 30)), y1 = Math.max(own[1] + own[3], ...pts.map(q => q[1] + 30));
    if (x0 >= own[0] && y0 >= own[1] && x1 <= own[0] + own[2] && y1 <= own[1] + own[3]) return own;
    const w = x1 - x0, h = y1 - y0, Wd = Math.max(w, h * aspect), Hd = Wd / aspect;
    return [(x0 + x1) / 2 - Wd / 2, (y0 + y1) / 2 - Hd / 2, Wd, Hd];
  }
  const modelId = objects?.find(o => o.id === view.fit)?.modelId ?? view.fit.replace(/\//g, '--');
  let box: [number, number, number, number, number, number] | undefined, pad = view.margin;
  const k = geo.floors.indexOf(modelId);
  if (k >= 0) { box = [0, u(k), geo.Z[k] + zz(k), geo.W, geo.D + u(k), geo.Z[k] + zz(k) + geo.T + 0.7 + tall]; pad ??= 30; }
  else if (geo.avatars[modelId]) { const a = geo.avatars[modelId], f = a.floor, [px, py, pz] = a.plinth; box = [px, py + u(f), pz + zz(f), px + 3.6, py + 3.2 + u(f), pz + zz(f) + tall]; pad ??= 160; }
  if (!box) return own;
  const [x0, y0, z0, x1, y1, z1] = box, pts = [x0, x1].flatMap(x => [y0, y1].flatMap(y => [z0, z1].map(z => iso(x, y, z))));
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), p = pad ?? 30;
  const w = Math.max(...xs) - Math.min(...xs) + 2 * p, h = Math.max(...ys) - Math.min(...ys) + 2 * p, zoom = view.zoom ?? 1;
  const W = Math.max(w, h * aspect) / zoom, H = W / aspect, cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  return [cx - W / 2, cy - H / 2, W, H];
}
/** a camera move: from one frame to another, eased (smoothstep) over ms */
export const CAMERA_MS = 900;
export function easeView(from: number[], to: number[], f: number): [number, number, number, number] {
  const e = Math.max(0, Math.min(1, f)), s = e * e * (3 - 2 * e);
  return from.map((v, i) => v + (to[i] - v) * s) as [number, number, number, number];
}
