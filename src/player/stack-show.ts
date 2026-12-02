// (0.43.0) A show played over a stack in <isometric-diagram>: its plan as the player's timeline (the steps as beats: the
// transport, the caption, the scrubber, the deep links all as for any motion), and a paint for any moment: the statuses, the
// opening and what is open by then, and the camera on the step's view, easing from the last. Played forward, each change
// moves (statuses crossfade, floors slide, the camera eases); sought or stepped back, it cuts.

import type { Timeline, Cue, BeatInfo } from '../iso-objects/timeline.ts';
import type { SceneState } from '../iso-objects/motion.ts';
import { showAt, viewBoxOf, easeView, CAMERA_MS, type ShowPlan } from '../iso-systems/stack/show.ts';
import { applyStatuses, lookOf, modelIdOf, type ItemStatus, type StackObject } from '../iso-systems/stack/objects.ts';
import { membersOf } from '../iso-systems/stack/paint.ts';
import type { StackModel } from '../iso-systems/stack/model.ts';
import { patchStatuses, repose, reopen, rebuild, shapeKey, type StackShown } from './stack-live.ts';
import { toBlock, fromBlock, isBlockShown, blockOwn } from './stack-block.ts';
/** a frame widened or heightened to an aspect, about its middle */
const fitTo = (f: [number, number, number, number], aspect: number): [number, number, number, number] => { const [x, y, w, h] = f; return w / h > aspect ? [x, y + h / 2 - w / aspect / 2, w, w / aspect] : [x + w / 2 - (h * aspect) / 2, y, h * aspect, h]; };
import type { BlockModel } from '../iso-systems/stack/block.ts';

/** the plan as the player's timeline: a beat a step; the camera is the paint's (at gives none) */
export function showTimeline(plan: ShowPlan): Timeline {
  const beats: BeatInfo[] = plan.beats.map(b => ({ name: b.name, index: b.index, start: b.start, end: b.end, ...(b.say ? { say: b.say } : {}) }));
  const beatAt = (ms: number) => beats.find(b => ms >= b.start && ms < b.end) ?? (ms >= plan.duration ? beats[beats.length - 1] : undefined);
  return {
    ok: true, diags: [], duration: plan.duration, beats, markers: Object.fromEntries(beats.map(b => [b.name, b.start])), ambient: 'off', loops: false,
    at: (): SceneState => ({}),
    cues: (ms: number): Cue | undefined => { const b = beatAt(ms); return b ? { beat: b.name, index: b.index, of: beats.length, progress: (ms - b.start) / Math.max(1, b.end - b.start), ...(b.say ? { say: b.say } : {}) } : undefined; },
    beatAt, startOf: (name: string) => beats.find(b => b.name === name)?.start,
  };
}

/** statuses on a model: a status by an object's id (or the model's), or a state word of the model's own */
export function withStatuses(model: StackModel, objects: StackObject[] | undefined, statuses: Record<string, ItemStatus | string>): StackModel {
  const byObject: Record<string, ItemStatus> = {}, words: [string, ItemStatus | string][] = [];
  for (const [id, v] of Object.entries(statuses)) { const ob = objects?.find(o => o.id === id || o.modelId === id); if (ob && typeof v !== 'string') byObject[ob.id] = v; else words.push([ob?.modelId ?? modelIdOf(id), v]); }
  const m = objects && Object.keys(byObject).length ? applyStatuses(model, objects, byObject) : structuredClone(model) as StackModel;
  const things = new Map<string, { state?: string; screen?: unknown; link?: unknown; ants?: boolean; from?: string }>([...membersOf(m), ...[...m.floors.flatMap(f => f.resources ?? []), ...(m.roof?.resources ?? [])].map(r => [r.id, r] as const), ...m.floors.map(f => [f.id, f] as const), ...(m.links ?? []).map(l => [`${l.from}>${l.to}`, l] as const)]);
  for (const [mid, v] of words) {
    const x = things.get(mid); if (!x) throw new Error(`nothing on the stack is "${mid}"`);
    if (mid.includes('>')) { if (typeof v === 'string' || typeof v.ants !== 'boolean') throw new Error(`a link takes { ants: true | false } ("${mid}")`); x.ants = v.ants; continue; }
    if (typeof v === 'string') { if (!Object.hasOwn(m.states, v)) throw new Error(`the model's states have no "${v}"`); x.state = v; }
    else { if (v.state !== undefined || v.activity !== undefined || v.drift !== undefined) x.state = lookOf(v); if (v.screen) x.screen = v.screen; if (v.link) x.link = v.link; }
  }
  return m;
}

/** (0.47.0) a building a show can switch to: its model and objects, and `as`: what each of the element's own stack's objects
 *  became in it (object ids, old → new; one not named is the same, or gone if it isn't in this building) */
export type ShowBuilding = { model: StackModel; objects?: StackObject[]; as?: Record<string, string> }
  /** (0.49.0) or a block (block/1): separate buildings, drawn by the block part; the floors and members found in both move */
  | { block: BlockModel; model?: undefined; objects?: StackObject[]; as?: Record<string, string> };
const isBlock = (b: ShowBuilding | undefined): b is ShowBuilding & { block: BlockModel } => !!b && 'block' in b && !!b.block;

/** a show's paint: what it showed last, and the frame each view gives */
export class ShowPaint {
  #done = -1;
  #lastT = -1;
  #lastStep = -1;
  /** (0.47.0) the building shown (none: the element's own stack) */
  #building: string | undefined;
  /** (0.48.0) a camera move on the clock (a step stepped to: the time didn't pass through it): from, and when */
  #cam: { from: [number, number, number, number]; at: number } | undefined;
  readonly plan: ShowPlan; readonly base: StackModel; readonly baseObjects: StackObject[] | undefined; readonly shown: () => StackShown | undefined; readonly onStep: (i: number) => void;
  readonly buildings: Record<string, ShowBuilding>; readonly onBuilding: (to: string | undefined, rename: (id: string) => string | undefined) => void;
  constructor(plan: ShowPlan, base: StackModel, objects: StackObject[] | undefined, shown: () => StackShown | undefined, onStep: (i: number) => void, buildings: Record<string, ShowBuilding> = {}, onBuilding: (to: string | undefined, rename: (id: string) => string | undefined) => void = () => {}) {
    this.plan = plan; this.base = base; this.baseObjects = objects; this.shown = shown; this.onStep = onStep; this.buildings = buildings; this.onBuilding = onBuilding;
  }
  /** the building shown now: its model and objects */
  get current(): ShowBuilding & { model: StackModel } {
    const b = this.#building !== undefined ? this.buildings[this.#building] : undefined;
    // ((0.49.0) a block: what the stack shown last was, its objects the block's own)
    if (isBlock(b)) return { ...b, model: this.shown()?.model ?? this.base } as ShowBuilding & { model: StackModel };
    return (b as ShowBuilding & { model: StackModel } | undefined) ?? { model: this.base, ...(this.baseObjects ? { objects: this.baseObjects } : {}) };
  }
  get objects(): StackObject[] | undefined { return this.current.objects; }
  /** (0.44.0) draw the show's state again at the next paint (after the reader changed the stack by hand) */
  reset(): void { this.#done = -1; }
  /** (0.47.0) an id in one building as it is in another: back to the element's own stack's (`as` the other way), then on */
  rename(from: string | undefined, to: string | undefined): (id: string) => string | undefined {
    const inv = from !== undefined ? new Map(Object.entries(this.buildings[from]?.as ?? {}).map(([a, b]) => [b, a])) : new Map<string, string>();
    const fwd = to !== undefined ? this.buildings[to]?.as ?? {} : {};
    const has = new Set((to !== undefined ? this.buildings[to]?.objects : this.baseObjects)?.map(o => o.id) ?? []);
    const one = (id: string) => { const b = inv.get(id) ?? id, n = Object.hasOwn(fwd, b) ? fwd[b] : b; return !has.size || has.has(n) ? n : undefined; };
    // a link's id: each end
    return id => { if (!id.includes('>')) return one(id); const [a, b] = id.split('>'), x = one(a), y = one(b), l = x && y ? `${x}>${y}` : undefined; return l && (!has.size || has.has(l)) ? l : undefined; };
  }
  /** the drawing at ms; `playing`: moving forward in time (a change just passed moves; else it cuts) */
  paint(root: Element, t: number, playing: boolean): void {
    const s = this.shown(); if (!s) return;
    const at = showAt(this.plan, t), done = this.plan.acts.filter(a => a.at <= t).length;
    if (done !== this.#done) {
      // played through it, or (0.48.0) stepped to: one step from the one shown, at its start (the transport's back and forward;
      // back plays the reverse: the same moves, from what is shown to the earlier state). A scrub, a far seek, the first: a cut
      const played = playing && t >= this.#lastT && done === this.#done + 1 && t - this.plan.acts[done - 1].at < 1200;
      const stepped = this.#lastT >= 0 && Math.abs(at.step - this.#lastStep) === 1 && Math.abs(t - (this.plan.beats[at.step]?.start ?? -1)) < 2;
      const forward = played || stepped;
      if (stepped && !played) this.#cam = { from: (root.getAttribute('viewBox') ?? '').split(/\s+/).map(Number) as [number, number, number, number], at: performance.now() };
      const opening = at.opening ?? s.opening, open = at.open === null ? undefined : at.open ?? (at.opening !== undefined ? undefined : s.open);
      if (at.building !== this.#building) {
        // (0.47.0) another building: the statuses so far as they are named in it (what isn't in it left out), what became what,
        // and the move from the one to the other
        const was = this.#building, renameTo = this.rename(undefined, at.building), carry = this.rename(was, at.building);
        this.#building = at.building;
        const b = this.current, set = Object.fromEntries(Object.entries(at.set).flatMap(([id, v]) => { const n = b.objects?.some(o => o.id === id) ? id : renameTo(id); return n ? [[n, v]] : []; }));
        const next = withStatuses(b.model, b.objects, set);
        const as: Record<string, string> = {};
        for (const o of (was !== undefined ? this.buildings[was].objects : this.baseObjects) ?? []) { const n = carry(o.id); if (n !== undefined && n !== o.id) as[o.modelId] = modelIdOf(n); }
        // (0.49.0) to a block, from one, or (0.47.0) between stacks
        if (isBlock(this.buildings[at.building ?? '\u0000'])) toBlock(root, s, (this.buildings[at.building!] as { block: BlockModel }).block, as, forward);
        else if (isBlockShown(root)) fromBlock(root, s, next, opening, open, as, forward);
        else rebuild(root, s, next, opening, open, as, forward);
        this.onBuilding(at.building, carry);
      } else if (!isBlockShown(root)) {   // ((0.49.0) a block shown: nothing of a stack's to change)
        const next = withStatuses(this.current.model, this.objects, at.set);
        if (opening !== s.opening || shapeKey(next) !== shapeKey(s.model)) reopen(root, s, next, opening, open, forward);
        else {
          if (next !== s.model) patchStatuses(root, s, next, forward ? 450 : 0);
          if (open !== s.open) repose(root, s, open, forward ? 900 : 0, forward);
        }
      }
      this.#done = done;
    }
    // the camera: the step's view, easing from the one before over CAMERA_MS after it changed (a function of the time: seekable)
    const r = (root as SVGSVGElement).getBoundingClientRect(), aspect = r.width && r.height ? r.width / r.height : 1.6;
    // (0.47.0) a view of an object, in another building: that object as it is named there
    const here = (v: ShowPaint['plan']['views'][string] | undefined) => { if (!v || v.fit === 'all' || this.#building === undefined || this.objects?.some(o => o.id === v.fit)) return v; const n = this.rename(undefined, this.#building)(v.fit); return n ? { ...v, fit: n } : { ...v, fit: 'all' }; };
    // ((0.49.0) a block shown: the whole block, its own frame)
    const blockFrame = blockOwn(root);
    const frame = (name: string | null) => (blockFrame ? fitTo(blockFrame, aspect) : viewBoxOf(name ? here(this.plan.views[name]) : null, s.geo, s.model, s.pose, s.own, aspect, this.objects));
    const to = frame(at.view), clock = this.#cam ? (performance.now() - this.#cam.at) / CAMERA_MS : 1;
    if (clock >= 1) this.#cam = undefined;
    const vb = this.#cam && this.#cam.from.length === 4 && this.#cam.from.every(Number.isFinite) ? easeView(this.#cam.from, to, clock) : t - at.viewSince < CAMERA_MS ? easeView(frame(at.prevView), to, (t - at.viewSince) / CAMERA_MS) : to;
    root.setAttribute('viewBox', vb.map(v => v.toFixed(1)).join(' '));
    if (at.step !== this.#lastStep) { this.#lastStep = at.step; this.onStep(at.step); }
    this.#lastT = t;
  }
}
