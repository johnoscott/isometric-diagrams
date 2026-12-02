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
import { patchStatuses, repose, reopen, shapeKey, type StackShown } from './stack-live.ts';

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

/** a show's paint: what it showed last, and the frame each view gives */
export class ShowPaint {
  #done = -1;
  #lastT = -1;
  #lastStep = -1;
  readonly plan: ShowPlan; readonly base: StackModel; readonly objects: StackObject[] | undefined; readonly shown: () => StackShown | undefined; readonly onStep: (i: number) => void;
  constructor(plan: ShowPlan, base: StackModel, objects: StackObject[] | undefined, shown: () => StackShown | undefined, onStep: (i: number) => void) { this.plan = plan; this.base = base; this.objects = objects; this.shown = shown; this.onStep = onStep; }
  /** (0.44.0) draw the show's state again at the next paint (after the reader changed the stack by hand) */
  reset(): void { this.#done = -1; }
  /** the drawing at ms; `playing`: moving forward in time (a change just passed moves; else it cuts) */
  paint(root: Element, t: number, playing: boolean): void {
    const s = this.shown(); if (!s) return;
    const at = showAt(this.plan, t), done = this.plan.acts.filter(a => a.at <= t).length;
    if (done !== this.#done) {
      const forward = playing && t >= this.#lastT && done === this.#done + 1 && t - this.plan.acts[done - 1].at < 1200;
      const next = withStatuses(this.base, this.objects, at.set);
      const opening = at.opening ?? s.opening, open = at.open === null ? undefined : at.open ?? (at.opening !== undefined ? undefined : s.open);
      if (opening !== s.opening || shapeKey(next) !== shapeKey(s.model)) reopen(root, s, next, opening, open, forward);
      else {
        if (next !== s.model) patchStatuses(root, s, next, forward ? 450 : 0);
        if (open !== s.open) repose(root, s, open, forward ? 900 : 0, forward);
      }
      this.#done = done;
    }
    // the camera: the step's view, easing from the one before over CAMERA_MS after it changed (a function of the time: seekable)
    const r = (root as SVGSVGElement).getBoundingClientRect(), aspect = r.width && r.height ? r.width / r.height : 1.6;
    const frame = (name: string | null) => viewBoxOf(name ? this.plan.views[name] : null, s.geo, s.model, s.pose, s.own, aspect, this.objects);
    const to = frame(at.view), vb = t - at.viewSince < CAMERA_MS ? easeView(frame(at.prevView), to, (t - at.viewSince) / CAMERA_MS) : to;
    root.setAttribute('viewBox', vb.map(v => v.toFixed(1)).join(' '));
    if (at.step !== this.#lastStep) { this.#lastStep = at.step; this.onStep(at.step); }
    this.#lastT = t;
  }
}
