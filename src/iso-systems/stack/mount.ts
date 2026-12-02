// (0.36.0, 0.37.0) A stack drawn live in a host's element: mountStack(el, model, options) → { update, open, close, setMode,
// dispose, … }. update(model) animates only the difference (what changed crossfades from its old look, what came fades in,
// what went fades out; places are kept). Opening moves between poses (pose.ts): `one` (the default) slides a floor out
// toward the viewer, its walls sinking; `drawers` slides every floor above the base back; `all` brings every floor below the
// roof out in a staircase. A click on a floor opens it; a second click on an open floor asks the host to open it
// (onOpen); a click on a member selects it (onSelect). Floors are buttons in the tab order, bottom up: Enter or Space as a
// click, Escape closes. Nothing depends on hover. Under reduced motion every change is at once.

import { pickInitialOpen, type StackModel } from './model.ts';
import { renderStackSvg, stackDocument, poseFor, type StackSvgOptions } from './render.ts';
import { closedPose, poseValues, type Pose, type StackMode } from './pose.ts';
import type { StackGeometry } from './layout.ts';

export interface MountStackOptions extends Omit<StackSvgOptions, 'open'> {
  /** the floor to show open first (`one`): an id, or ids in the host's order of urgency (the first that is a floor wins).
   *  pickInitialOpen(model) gives one by tone. Without it the stack starts closed. */
  initialOpen?: string | readonly string[];
  /** ms of a crossfade (default 450) and of a floor's move (default 900) */
  fade?: number;
  move?: number;
  /** a second click (or Enter) on a floor that is open: the host opens it */
  onOpen?(floorId: string): void;
  /** a click on a member (its avatar, plinth, badge, ring or glyph) */
  onSelect?(memberId: string): void;
}
export interface MountedStack {
  update(model: StackModel): void;
  /** one: that floor out; drawers, all: the whole opening (the id is ignored) */
  open(floorId?: string): void;
  close(): void;
  /** how the stack opens from now on; drawers and all open at once, one starts closed */
  setMode(mode: StackMode): void;
  readonly mode: StackMode;
  /** one: the floor out; drawers, all: '*' when open */
  readonly opened: string | undefined;
  svg(): string;
  dispose(): void;
}

const KEY = /\sdata-(item|ring|glyph|wall)="([^"]*)"(?:[^>]*?\sdata-part="([^"]*)")?/;
export function keyed(root: Element): Map<string, Element> {
  const out = new Map<string, Element>();
  for (const el of Array.from(root.querySelectorAll('[data-item],[data-ring],[data-glyph],[data-wall]'))) {
    const m = KEY.exec(el.outerHTML.slice(0, el.outerHTML.indexOf('>') + 1));
    if (!m) continue;
    const key = `${m[1]}:${m[2]}:${m[3] ?? ''}`;
    if (!out.has(key)) out.set(key, el);
  }
  return out;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** (0.38.0) a pose on the drawing under `scope` (a stack's svg, a block's building): inline styles; from a pose before, moved
 *  there with the Web Animations API, each floor in the opening's order (at once under reduced motion) */
export function applyPose(scope: Element, geo: StackGeometry, mode: StackMode, to: Pose, from: Pose | undefined, move = 900): void {
  const want = poseValues(geo, to, mode), was = from ? poseValues(geo, from, mode) : undefined;
  const ROOF = geo.floors.length - 1, order = (k: number) => (mode === 'all' ? ROOF - k : mode === 'drawers' ? k : 0);
  const animate = !!was && !reducedMotion() && typeof (scope as SVGElement).animate === 'function';
  for (const [cls, props] of Object.entries(want)) {
    const k = Number(/(\d+)$/.exec(cls)![1]);
    for (const e of Array.from(scope.querySelectorAll<SVGElement>(`.${cls}`))) {
      const before = was?.[cls];
      for (const [p, v] of Object.entries(props)) e.style.setProperty(p, v);
      if (animate && before && Object.entries(props).some(([p, v]) => before[p] !== v))
        e.animate([before, props], { duration: move, delay: order(k) * 180, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'backwards' });
    }
  }
}
/** (0.42.0) Painting order, live: each agent back to front among the floors by its foot (its station's ground), from the floors'
 *  poses as they are now (their computed transforms: mid-move too). While floors move, an agent's place only goes toward the
 *  place it has in the pose they move to (their inline styles), never back: floors start at different moments, and an agent
 *  taller than its storey can meet a slab that passes over it; this keeps it from going behind and coming back (a pop). */
export function sortStackAgents(root: Element, geo: StackGeometry): void {
  const blocks = root.querySelector('.g-blocks'); if (!blocks) return;
  const N = geo.floors.length, CS = Math.cos(Math.PI / 6) * 34;
  const slide = (k: number, final: boolean) => {
    const e = blocks.querySelector<SVGElement>(`:scope > .st-f${k}:not(.st-agent)`); if (!e) return 0;
    const t = final ? e.style.transform : getComputedStyle(e).transform; if (!t || t === 'none') return 0;
    return -new DOMMatrix(t).e / CS;
  };
  const u = Array.from({ length: N }, (_, k) => slide(k, false)), uF = Array.from({ length: N }, (_, k) => slide(k, true));
  const kids = Array.from(blocks.children);
  const last = new Map<number, Element>();
  for (const c of kids) { if (c.classList.contains('st-agent')) continue; const mm = /\bst-f(\d+)\b/.exec(c.getAttribute('class') ?? ''); if (mm) last.set(Number(mm[1]), c); }
  const order = [...last].sort((p, q) => kids.indexOf(p[1]) - kids.indexOf(q[1]));
  const groups = new Map<Element, { g: Element; depth: number }[]>();
  for (const g of Array.from(blocks.querySelectorAll(':scope > .st-agent[data-agent]'))) {
    const id = g.getAttribute('data-agent')!, a = geo.avatars[id]; if (!a) continue;
    const f = a.floor, own = blocks.querySelector(`:scope > [data-item="${CSS.escape(id)}-plinth"]`); if (!own) continue;
    const place = (uu: number[]) => {
      const ay = a.at[1] + uu[f];
      let anchor: Element = own, at = kids.indexOf(own);
      for (const [j, end] of order) { if (j === f) continue; const i = kids.indexOf(end); if (i < at) continue; if (ay > geo.D + uu[j]) { anchor = end; at = i; } else break; }
      return { anchor, at };
    };
    const now = place(u), fin = place(uF);
    let prev = g.previousElementSibling; while (prev && prev.classList.contains('st-agent')) prev = prev.previousElementSibling;
    const cur = prev ? kids.indexOf(prev) : now.at, lo = Math.min(cur, fin.at), hi = Math.max(cur, fin.at);
    const anchor = now.at >= lo && now.at <= hi ? now.anchor : cur === fin.at || !prev ? fin.anchor : prev;
    (groups.get(anchor) ?? groups.set(anchor, []).get(anchor)!).push({ g, depth: a.at[0] + a.at[1] + u[f] });
  }
  for (const [anchor, list] of groups) {
    list.sort((p, q) => p.depth - q.depth);
    let prev: Element = anchor;
    for (const { g } of list) { if (prev.nextElementSibling !== g) prev.after(g); prev = g; }
  }
}
/** (0.42.0) keep a drawing's agents in painting order while its floors move (each frame, until no floor animates); (0.46.0) and
 *  anything else that follows them */
export function followAgents(root: Element, geo: StackGeometry, each?: () => void): void {
  // (0.46.0) each: something else that follows the floors each frame (the links)
  if ((!geo.agents && !each) || typeof requestAnimationFrame !== 'function') return;
  const moving = () => Array.from(root.querySelectorAll<SVGElement>('.g-blocks > [class*="st-f"]:not(.st-agent)')).some(e => e.getAnimations().length > 0);
  const tick = () => { if (!root.isConnected) return; if (geo.agents) sortStackAgents(root, geo); each?.(); if (moving()) requestAnimationFrame(tick); };
  tick(); requestAnimationFrame(tick);
}

/** (0.38.0) after a redraw: what changed crossfades from its old look, what came fades in, what went fades out as a ghost */
export function crossfade(old: Map<string, Element>, after: Element, ms = 450): void {
  if (reducedMotion() || typeof (after as SVGElement).animate !== 'function') return;
  const now = keyed(after);
  const fade = (e: Element, from: number, to: number, then?: () => void) => { const a = (e as SVGElement).animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' }); if (then) a.onfinish = then; };
  for (const [k, e] of now) {
    const was = old.get(k);
    if (!was) { fade(e, 0, 1); continue; }
    if (was.outerHTML === e.outerHTML) continue;
    const ghost = was.cloneNode(true) as Element;
    e.parentNode!.insertBefore(ghost, e.nextSibling);
    fade(ghost, 1, 0, () => ghost.remove());
  }
  for (const [k, was] of old) if (!now.has(k)) {
    const layer = after.querySelector(`.${(was.closest('[class^="g-"]')?.getAttribute('class') ?? 'g-blocks').split(' ')[0]}`) ?? after;
    const ghost = was.cloneNode(true) as Element;
    layer.appendChild(ghost);
    fade(ghost, 1, 0, () => ghost.remove());
  }
}

export function mountStack(el: Element, model: StackModel, o: MountStackOptions): MountedStack {
  let current = model, mode: StackMode = o.opening ?? 'one', opened: string | undefined, geo: StackGeometry = stackDocument(model, o).geo, pose: Pose;
  const ids = (m: StackModel) => new Set(m.floors.map(f => f.id));
  if (mode === 'one' && o.initialOpen !== undefined) opened = (typeof o.initialOpen === 'string' ? [o.initialOpen] : o.initialOpen).find(id => ids(model).has(id));
  if (mode !== 'one') opened = '*';
  const target = (): Pose => (opened === undefined ? closedPose(geo) : poseFor(current, geo, mode, opened === '*' ? true : opened));
  const svgEl = () => el.querySelector('svg');
  let disposed = false;

  const pose_ = (to: Pose, from?: Pose) => { const root = svgEl(); if (root) { applyPose(root, geo, mode, to, from, o.move); followAgents(root, geo); } pose = to; };
  const draw = () => { el.innerHTML = renderStackSvg(current, { ...o, opening: mode, open: undefined }).replace(/<style>[^<]*<\/style>/, ''); a11y(); };
  /** the floors as buttons, bottom up, named by their lettering */
  const a11y = () => {
    const root = svgEl(); if (!root) return;
    current.floors.forEach((f, k) => {
      const plate = root.querySelector(`[data-item="${CSS.escape(f.id)}"][data-part="block"]`);
      if (!plate) return;
      plate.setAttribute('tabindex', '0'); plate.setAttribute('role', 'button'); plate.setAttribute('aria-label', f.label);
      plate.setAttribute('data-floor', String(k));
    });
  };
  draw(); pose_(target());

  const redraw = (fadeChanges: boolean) => {
    if (disposed) return;
    const before = svgEl(), old = before && fadeChanges ? keyed(before) : new Map<string, Element>();
    draw(); pose_(pose);
    const after = svgEl();
    if (before && after && fadeChanges) crossfade(old, after, o.fade);
  };
  const go = (next: string | undefined) => { const from = pose; opened = next; pose_(target(), from); };

  // ---- clicks and keys ----
  const memberOf = (t: Element): string | undefined => {
    const g = t.closest('[data-ring],[data-glyph],[data-item]');
    const id = g?.getAttribute('data-ring') ?? g?.getAttribute('data-glyph') ?? g?.getAttribute('data-item')?.replace(/-(plinth|badge)$/, '');
    return id !== undefined && id !== null && Object.hasOwn(geo.avatars, id) ? id : undefined;
  };
  const floorOf = (t: Element): string | undefined => {
    const g = t.closest('[class*="st-f"]'), k = g ? Number(/\bst-f(\d+)\b/.exec(g.getAttribute('class') ?? '')?.[1]) : NaN;
    return Number.isInteger(k) && k < geo.floors.length - 1 ? geo.floors[k] : undefined;
  };
  const act = (floor: string) => {
    if (mode === 'one') { if (opened === floor) o.onOpen?.(floor); else go(floor); }
    else if (opened === '*') o.onOpen?.(floor); else go('*');
  };
  const onClick = (ev: Event) => {
    const t = ev.target as Element | null; if (!t || disposed) return;
    const who = memberOf(t);
    if (who !== undefined) { o.onSelect?.(who); return; }
    const f = floorOf(t); if (f !== undefined) act(f);
  };
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent, t = k.target as Element | null;
    if (k.key === 'Escape') { if (opened !== undefined) { go(undefined); k.preventDefault(); } return; }
    if ((k.key === 'Enter' || k.key === ' ') && t?.getAttribute('data-floor') !== null && t) { const f = geo.floors[Number(t.getAttribute('data-floor'))]; if (f) { act(f); k.preventDefault(); } }
  };
  el.addEventListener('click', onClick); el.addEventListener('keydown', onKey);

  return {
    update(next) {
      current = next; geo = stackDocument(next, o).geo;
      if (opened !== undefined && opened !== '*' && !ids(next).has(opened)) opened = undefined;
      pose = target(); redraw(true);
    },
    open(id) {
      if (mode !== 'one') { if (opened !== '*') go('*'); return; }
      if (id === undefined || !ids(current).has(id)) throw new Error(`open: no floor "${id}"`);
      if (opened !== id) go(id);
    },
    close() { if (opened !== undefined) go(undefined); },
    setMode(next) {
      if (next === mode) return;
      const from = pose; mode = next; opened = mode === 'one' ? undefined : '*';
      // the slot shells differ by mode: drawn again (closed), then moved to the new mode's pose
      pose = closedPose(geo); redraw(false); pose_(target(), from && mode !== 'one' ? closedPose(geo) : from);
    },
    get mode() { return mode; },
    get opened() { return opened; },
    svg: () => el.innerHTML,
    dispose() { disposed = true; el.removeEventListener('click', onClick); el.removeEventListener('keydown', onKey); el.innerHTML = ''; },
  };
}

export { pickInitialOpen };

/** (0.40.0) The stack as renderStackSvg draws it, for a page whose CSP takes no inline style (the <isometric-diagram> element):
 *  no style element and no style attributes in the text; `style(root)` puts its styles and its pose on the drawing as CSSOM. */
export function stackCssom(m: StackModel, o: StackSvgOptions): { svg: string; style(root: Element): void } {
  const mode = o.opening ?? 'one', geo = stackDocument(m, o).geo, pose = poseFor(m, geo, mode, o.open);
  const svg = renderStackSvg(m, o).replace(/<style>[^<]*<\/style>/, '').replace(/ style="/g, ' data-iso-style="');
  return {
    svg,
    style(root) {
      for (const e of Array.from(root.querySelectorAll<SVGElement>('[data-iso-style]'))) e.style.cssText = e.getAttribute('data-iso-style')!;
      applyPose(root, geo, mode, pose, undefined);
    },
  };
}
