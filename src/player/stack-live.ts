// (0.42.0) A stack in <isometric-diagram>, live: drawn once, then changed in place. A new `open` moves the floors there
// (animated, the agents kept in painting order as they move); new statuses (el.set) swap only what they change, crossfading;
// an agent turns toward the viewer while pointed at (or focused) and back after. A new opening, mode, theme or a model of a
// different shape is drawn anew. No inline style in the text: styles go on as CSSOM (the element's CSP).

import { renderStackSvg, poseFor, stackDocument } from '../iso-systems/stack/render.ts';
import { applyPose, followAgents, keyed } from '../iso-systems/stack/mount.ts';
import { agentGroup, membersOf } from '../iso-systems/stack/paint.ts';
import { eyesOf, type StackModel } from '../iso-systems/stack/model.ts';
import { AGENT_YAW, restYaw } from '../iso-systems/stack/agent.ts';
import { linkPaths } from '../iso-systems/stack/links.ts';
import type { StackGeometry } from '../iso-systems/stack/layout.ts';
import { poseValues, type Pose, type StackMode } from '../iso-systems/stack/pose.ts';
import { iso } from '../iso-core/kernel.ts';

export interface StackShown {
  model: StackModel; theme: string; mode: 'light' | 'dark'; opening: StackMode; open: string | true | undefined;
  geo: StackGeometry; pose: Pose;
  /** the text it was last drawn from (what a patch compares with: the live drawing carries the player's own attributes) */
  text: string;
  /** (0.43.0) its own frame (the drawing's viewBox as drawn: a show's camera moves within it) */
  own: [number, number, number, number];
}
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SVGNS = 'http://www.w3.org/2000/svg';

/** the stack's picture (no style element, no style attributes: data-iso-style), and what it shows */
export function stackPicture(model: StackModel, theme: string, mode: 'light' | 'dark', opening: StackMode, open: string | true | undefined): { svg: string; shown: StackShown } {
  const geo = stackDocument(model, {}).geo, pose = poseFor(model, geo, opening, open);
  const svg = renderStackSvg(model, { theme, mode, opening, ...(open === undefined ? {} : { open }) }).replace(/<style>[^<]*<\/style>/, '').replace(/ style="/g, ' data-iso-style="');
  const vb = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg)?.slice(1).map(Number) as [number, number, number, number] | undefined;
  return { svg, shown: { model, theme, mode, opening, open, geo, pose, text: svg, own: vb ?? [0, 0, 100, 100] } };
}
/** its styles and its pose as they are now (the player paints again on a resize or a zoom: never back to an older pose) */
export function paintShown(root: Element, shown: StackShown): void {
  for (const e of Array.from(root.querySelectorAll<SVGElement>('[data-iso-style]'))) e.style.cssText = e.getAttribute('data-iso-style')!;
  applyPose(root, shown.geo, shown.opening, shown.pose, undefined);
  follow(root, shown);
  floorButtons(root, shown);
}
/** the agents in painting order and the links on their floors, each frame while the floors move */
const follow = (root: Element, shown: StackShown) => followAgents(root, shown.geo, shown.model.links?.length ? () => placeLinks(root, shown) : undefined);
/** (0.46.0) the links where their floors are now (each floor's slide as it is: mid-move too), shown or not, marching or not.
 *  Which floors are open is the pose they go to: a link to a floor that opens shows as it starts out */
export function placeLinks(root: Element, shown: StackShown): void {
  const m = shown.model; if (!m.links?.length) return;
  const blocks = root.querySelector('.g-blocks');
  const shift = (k: number): [number, number] => {
    const e = blocks?.querySelector<SVGElement>(`:scope > .st-f${k}:not(.st-agent)`); if (!e) return [0, 0];
    const t = getComputedStyle(e).transform; if (!t || t === 'none') return [0, 0];
    const mm = new DOMMatrix(t); return [mm.e, mm.f];
  };
  const ROOF = shown.geo.floors.length - 1, shifts = new Map<number, [number, number]>();
  // (0.47.0) a member moving on its own (to another floor, in a new building): where its agent is now
  const own = (id: string): [number, number] | undefined => {
    const e = shown.geo.avatars[id] ? blocks?.querySelector<SVGElement>(`:scope > .st-agent[data-agent="${CSS.escape(id)}"]`) : null; if (!e || !e.getAnimations().length) return undefined;
    const mm = new DOMMatrix(getComputedStyle(e).transform); return [mm.e, mm.f];
  };
  for (const { id, link, d } of linkPaths(m, shown.geo, (k, thing) => own(thing) ?? shifts.get(k) ?? shifts.set(k, shift(k)).get(k)!, k => k === ROOF || (shown.pose[k]?.open ?? 0) >= 0.5)) {
    const g = root.querySelector(`.st-link[data-link="${CSS.escape(id)}"]`); if (!g) continue;
    if (d) { g.removeAttribute('display'); for (const p of Array.from(g.children)) p.setAttribute('d', d); } else g.setAttribute('display', 'none');
    g.classList.toggle('st-ants', !!link.ants);
  }
}
/** (0.44.0) the floors as buttons, bottom up, named by their lettering (the roof is none) */
export function floorButtons(root: Element, shown: StackShown): void {
  shown.model.floors.forEach((f, k) => {
    const plate = root.querySelector(`[data-item="${CSS.escape(f.id)}"][data-part="block"]`); if (!plate) return;
    plate.setAttribute('tabindex', '0'); plate.setAttribute('role', 'button'); plate.setAttribute('aria-label', f.label); plate.setAttribute('data-floor', String(k));
    const out = shown.opening === 'one' ? shown.open === f.id : shown.open !== undefined;
    plate.setAttribute('aria-pressed', String(out));
  });
}
/** a model's shape: everything but its statuses (states, screens, chat lights, problems; (0.46.0) which links march) */
export function shapeKey(m: StackModel): string {
  return JSON.stringify(m, (k, v) => (k === 'state' || k === 'screen' || k === 'link' || k === 'problems' || k === 'ants' ? undefined : v));
}
/** the floors moved to a new `open`, animated (at once under reduced motion), the agents kept in order as they move */
export function repose(root: Element, shown: StackShown, open: string | true | undefined, move = 900, animate = true): void {
  const from = shown.pose, to = poseFor(shown.model, shown.geo, shown.opening, open);
  shown.open = open; shown.pose = to;
  applyPose(root, shown.geo, shown.opening, to, reduced() || !animate ? undefined : from, move);
  follow(root, shown);
  floorButtons(root, shown);
  refitAfterMove(root, shown, animate ? move : 0);
}
/** (0.45.0) the labels fitted again once the floors have moved (which show, and where they meet, changes with the pose) */
function refitAfterMove(root: Element, shown: StackShown, move: number): void {
  if (reduced() || !move) { fitLabels(root); return; }
  setTimeout(() => { if (root.isConnected) fitLabels(root); }, move + 180 * shown.geo.floors.length + 50);
}
/** text as nodes, its data-iso-style put on as CSSOM */
function nodes(text: string): Element[] {
  const doc = new DOMParser().parseFromString(`<svg xmlns="${SVGNS}">${text}</svg>`, 'image/svg+xml');
  const out = Array.from(doc.documentElement.children).map(c => document.importNode(c, true));
  for (const n of out) for (const e of [n, ...Array.from(n.querySelectorAll('[data-iso-style]'))] as SVGElement[]) { const v = e.getAttribute('data-iso-style'); if (v) e.style.cssText = v; }
  return out;
}
/** New statuses, in place: the model drawn again off the page, and each thing that differs (an agent, a ring, a glyph, a floor's
 *  lettering and badge, a resource) swapped in where the old one is, keeping its pose; the old one fades out over it */
export function patchStatuses(root: Element, shown: StackShown, next: StackModel, fade = 450): void {
  const text = renderStackSvg(next, { theme: shown.theme, mode: shown.mode, opening: shown.opening, ...(shown.open === undefined ? {} : { open: shown.open }) }).replace(/<style>[^<]*<\/style>/, '').replace(/ style="/g, ' data-iso-style="');
  const parse = (t: string) => new DOMParser().parseFromString(t, 'image/svg+xml').documentElement;
  const fresh = parse(text), before = parse(shown.text);
  const map = (r: Element) => { const m = keyed(r); for (const e of Array.from(r.querySelectorAll('[data-lettering]'))) m.set(`lettering:${e.getAttribute('data-lettering')}`, e); return m; };
  const live = map(root), had = map(before), want = map(fresh), swapped = new Set<Element>();
  const calm = reduced();
  for (const [k, n] of want) {
    const was = live.get(k), old = had.get(k); if (!was || !old) continue;
    if (old.outerHTML === n.outerHTML) continue;   // (what changed since it was drawn: data-iso-style kept, a tone's colour is there)
    if ([...swapped].some(s => s.contains(was))) continue;
    const node = document.importNode(n, true) as SVGElement;
    for (const e of [node, ...Array.from(node.querySelectorAll('[data-iso-style]'))] as SVGElement[]) { const v = e.getAttribute('data-iso-style'); if (v) e.style.cssText = v; }
    node.style.transform = (was as SVGElement).style.transform; node.style.opacity = (was as SVGElement).style.opacity;
    was.after(node); swapped.add(node);
    if (calm || typeof node.animate !== 'function') { was.remove(); continue; }
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade, easing: 'ease-in-out', fill: 'backwards' });
    for (const a of ['data-agent', 'data-item', 'data-ring', 'data-glyph', 'data-lettering']) was.removeAttribute(a);
    (was as SVGElement).animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => was.remove();
  }
  shown.model = next; shown.text = text;
  fitLabels(root);   // (0.45.0: a label swapped in is fitted too)
  placeLinks(root, shown);   // (0.46.0: which march)
}

/** (0.43.0) A new opening, in place: the drawing's contents swapped for the new opening's (its slot shells and frame), and the
 *  floors moved there from the pose they had (animated unless `animate` is false or under reduced motion), the agents starting
 *  beside their plinths and brought forward as their floors pass the floors above. The svg element itself stays. */
export function reopen(root: Element, shown: StackShown, model: StackModel, opening: StackMode, open: string | true | undefined, animate = true, move = 900): void {
  const from = shown.pose, next = stackPicture(model, shown.theme, shown.mode, opening, open);
  const fresh = new DOMParser().parseFromString(next.svg, 'image/svg+xml').documentElement;
  root.replaceChildren(...Array.from(fresh.childNodes).map(n => document.importNode(n, true)));
  const vb = fresh.getAttribute('viewBox'); if (vb) root.setAttribute('viewBox', vb);
  for (const e of Array.from(root.querySelectorAll<SVGElement>('[data-iso-style]'))) e.style.cssText = e.getAttribute('data-iso-style')!;
  Object.assign(shown, next.shown);
  for (const g of Array.from(root.querySelectorAll('.g-blocks > .st-agent[data-agent]'))) { const p = root.querySelector(`.g-blocks > [data-item="${CSS.escape(g.getAttribute('data-agent')!)}-plinth"]`); if (p) p.after(g); }
  applyPose(root, shown.geo, opening, shown.pose, animate && !reduced() ? from : undefined, move);
  follow(root, shown);
  floorButtons(root, shown);
  refitAfterMove(root, shown, animate ? move : 0);
}

/** an agent turning: toward the viewer (true) or back to where it faces (false), 0.7 s; a cut under reduced motion */
const turning = new WeakMap<Element, { raf: number; yaw: number; toward: boolean }>();
export function turnAgent(root: Element, shown: StackShown, id: string, toward: boolean): void {
  const x = membersOf(shown.model).get(id), a = shown.geo.avatars[id];
  const g = root.querySelector(`.st-agent[data-agent="${CSS.escape(id)}"]`);
  if (!x || !a || !g || !shown.geo.agents) return;
  const was = turning.get(g); if (was && was.toward === toward) return;
  const rest = restYaw(eyesOf(shown.model, x.state), shown.model.agents, !!a.rank);   // (0.49.0: a lead's rest is facing its team)
  if (!was && rest === AGENT_YAW.toward) return;   // (it faces the viewer already)
  const to = toward ? AGENT_YAW.toward : rest, from = was?.yaw ?? (toward ? rest : AGENT_YAW.toward);
  if (was) cancelAnimationFrame(was.raf);
  const paintAt = (yaw: number | undefined) => {
    const inner = nodes(agentGroup(shown.model, shown.geo, x, a.floor, shown.mode, yaw))[0]?.firstElementChild;
    if (inner) g.replaceChildren(inner);
  };
  // (a cut under reduced motion; still on the next frame, never while the pointer's own event is being sent: a press on a part
  //  drawn anew under it would land on a part no longer in the drawing)
  if (reduced()) { const raf = requestAnimationFrame(() => { paintAt(toward ? to : undefined); if (!toward) turning.delete(g); }); turning.set(g, { raf, yaw: to, toward }); return; }
  const t0 = performance.now(), ms = 700, ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / ms), yaw = from + (to - from) * ease(t);
    paintAt(t < 1 || toward ? yaw : undefined);
    if (t < 1) turning.set(g, { raf: requestAnimationFrame(step), yaw, toward });
    else if (toward) turning.set(g, { raf: 0, yaw: to, toward }); else turning.delete(g);
  };
  turning.set(g, { raf: requestAnimationFrame(step), yaw: from, toward });
}

// ---- (0.45.0) the stack's words, readable at any fit: names at least LABEL_MIN.name CSS px on screen, the words under them (a
//      port, an empty desk's) at least LABEL_MIN.sub; each grown from its foot, so a name stays over its agent; one grown into
//      another moved up clear of it, the front ones first. Again whenever the drawing's size or view changes (a resize, the
//      reader's zoom, a show's camera) ----
export const LABEL_MIN = { name: 11, sub: 10 };
/** (0.49.1) where a label may go, in steps, nearest first: up and down, and along its floor's long side (down to the right, or back) */
const TRIES: [number, number][] = (() => { const t: [number, number][] = []; for (let a = -12; a <= 12; a++) for (let b = -8; b <= 8; b++) t.push([b * 1.732, b + a * 1]); return t.sort((p, q) => Math.hypot(...p) - Math.hypot(...q) || p[1] - q[1]); })();
/** each label sized for the scale the drawing is shown at now (and, grown, kept off the others) */
export function fitLabels(root: Element): void {
  const ctm = (root as SVGGraphicsElement).getScreenCTM?.(); if (!ctm) return;
  const k = Math.hypot(ctm.a, ctm.b); if (!(k > 0)) return;
  const items: { g: SVGGElement; f: number; x: number; yb: number; seen: boolean }[] = [];
  for (const g of Array.from(root.querySelectorAll<SVGGElement>('.g-labels [data-part="label"] > g'))) {
    const texts = Array.from(g.querySelectorAll<SVGTextElement>(':scope > text')); if (!texts.length) continue;
    let f = 1;
    for (const t of texts) { const fs = parseFloat(t.getAttribute('font-size') ?? '') || 13; f = Math.max(f, (t.classList.contains('sub') ? LABEL_MIN.sub : LABEL_MIN.name) / (fs * k)); }
    const last = texts[texts.length - 1], x = parseFloat(texts[0].getAttribute('x') ?? '0'), yb = parseFloat(last.getAttribute('y') ?? '0') + 3;
    const lab = g.closest('[class*="st-lab"]'), seen = !lab || parseFloat(getComputedStyle(lab).opacity) > 0.5;
    items.push({ g, f, x, yb, seen });
  }
  const put = (it: (typeof items)[number], dy: number, dx = 0) => {
    const grow = it.f > 1.001 ? ` translate(${it.x} ${it.yb}) scale(${it.f.toFixed(3)}) translate(${-it.x} ${-it.yb})` : '', move = dy || dx ? `translate(${dx.toFixed(1)} ${dy.toFixed(1)})` : '';
    const t = (move + grow).trim();
    if ((it.g.getAttribute('transform') ?? '') !== t) { if (t) it.g.setAttribute('transform', t); else it.g.removeAttribute('transform'); }
  };
  // (0.49.0) the role words on the platforms' edges: shown only where they reach their readable size on screen (data-min, px)
  const roles = Array.from(root.querySelectorAll<SVGGElement>('.st-role'));
  for (const g of roles) { const t = g.querySelector('text'), fs = parseFloat(t?.getAttribute('font-size') ?? '') || 0, ok = fs * k >= (parseFloat(g.getAttribute('data-min') ?? '') || 10) - 0.01; if (g.style.display !== (ok ? '' : 'none')) g.style.display = ok ? '' : 'none'; }
  // (0.49.1) placed in the drawing's own units, from the floors' poses (their inline transforms: where they go, mid-move too) and
  // each shape's own box (getBBox), never from the browser's boxes on screen (WebKit's ignore an SVG group's CSS transform). The
  // floors' lettering (its slanted shape, not a box around it) and the role words that show are placed first: nothing moves them.
  // Then each label, the front ones first (the agents' names and an empty desk's words before the others): where it is, or the
  // nearest place up or down its floor clear of all placed; never off its floor (its foot stays on its floor's top, not under a
  // higher one) and never up over a higher floor's slab, unless it was there already
  const pose = new Map<number, [number, number]>();
  const poseOf = (k: number): [number, number] => {
    if (!pose.has(k)) { const e = root.querySelector<SVGElement>(`.st-f${k}`), t = e ? e.style.transform || getComputedStyle(e).transform : ''; let o: [number, number] = [0, 0]; if (t && t !== 'none') { try { const m = new DOMMatrix(t); o = [m.e, m.f]; } catch { /* (no pose) */ } } pose.set(k, o); }
    return pose.get(k)!;
  };
  const floorOf = (e: Element | null): number | undefined => { for (let n = e; n && n !== root; n = n.parentElement) { const c = Array.from(n.classList).find(x => /^st-f\d+$/.test(x)); if (c) return Number(c.slice(4)); } return undefined; };
  type Pt = [number, number];
  /** a shape's own box, through its own transforms up to its floor, then its floor's pose: four corners in the drawing */
  const shapeOf = (e: SVGGraphicsElement): Pt[] => {
    const b = e.getBBox(); let m = new DOMMatrix(), k: number | undefined;
    for (let n: Element | null = e; n && n !== root; n = n.parentElement) {
      const c = Array.from(n.classList).find(x => /^st-f\d+$/.test(x)); if (c) { k = Number(c.slice(4)); break; }
      const tl = (n as SVGGraphicsElement).transform?.baseVal; if (tl) for (let i = tl.numberOfItems - 1; i >= 0; i--) { const q = tl.getItem(i).matrix; m = new DOMMatrix([q.a, q.b, q.c, q.d, q.e, q.f]).multiply(m); }
    }
    const o = k === undefined ? [0, 0] : poseOf(k);
    return ([[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]] as Pt[]).map(([x, y]) => { const q = m.transformPoint(new DOMPoint(x, y)); return [q.x + o[0], q.y + o[1]] as Pt; });
  };
  const ptsOf = (poly: Element, o: Pt): Pt[] => (poly.getAttribute('points') ?? '').trim().split(/\s+/).map(q => { const [x, y] = q.split(',').map(Number); return [x + o[0], y + o[1]] as Pt; });
  const area = (P: Pt[]) => Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  // each floor's slab: its top, and its faces (the largest top on the floor is the floor's own: a desk or a plinth has one too)
  const slabs = new Map<number, { top: Pt[]; faces: Pt[][] }>();
  for (const top of Array.from(root.querySelectorAll('[data-part="block"] .blk > polygon.top'))) {
    const g = top.parentElement!, k = floorOf(g); if (k === undefined) continue;
    const o = poseOf(k);
    const t = ptsOf(top, o), was = slabs.get(k); if (was && area(was.top) >= area(t)) continue;
    slabs.set(k, { top: t, faces: Array.from(g.querySelectorAll('polygon')).map(e => ptsOf(e, o)) });
  }
  const inside = (P: Pt[], [x, y]: Pt) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  /** two convex shapes meet (separating axes), by more than a hair */
  const meet = (A: Pt[], B: Pt[]) => {
    for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
      const q = P[(i + 1) % P.length], nx = q[1] - P[i][1], ny = P[i][0] - q[0], l = Math.hypot(nx, ny) || 1;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of A) { const d = (p[0] * nx + p[1] * ny) / l; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const p of B) { const d = (p[0] * nx + p[1] * ny) / l; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      if (a1 <= b0 + 1 / k || b1 <= a0 + 1 / k) return false;
    }
    return true;
  };
  const placed: Pt[][] = Array.from(root.querySelectorAll<SVGGraphicsElement>('[data-lettering] text, .st-role text')).filter(t => (t.textContent ?? '').trim() && (t.closest('.st-role') as SVGElement | null)?.style.display !== 'none').map(shapeOf);
  const higher = (kf: number) => Array.from(slabs.entries()).filter(([j]) => j > kf).flatMap(([, s]) => s.faces);
  const first = (it: (typeof items)[number]) => { const id = it.g.getAttribute('data-id'); return id && (id.endsWith('-desk') || root.querySelector(`[data-agent="${CSS.escape(id)}"]`)) ? 0 : 1; };
  // a label's box in the drawing, grown from its foot (it.x, it.yb), then its floor's pose: [left, top, right, bottom] (its texts
  // that show: an empty desk's second line may be set aside, below)
  const boxOf = (it: (typeof items)[number], o: Pt) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of Array.from(it.g.querySelectorAll<SVGGraphicsElement>(':scope > text'))) { if (t.style.display === 'none') continue; const b = t.getBBox(); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); }
    return [it.x + (x0 - it.x) * it.f + o[0], it.yb + (y0 - it.yb) * it.f + o[1], it.x + (x1 - it.x) * it.f + o[0], it.yb + (y1 - it.yb) * it.f + o[1]];
  };
  const shown = items.filter(it => it.seen).map(it => {
    put(it, 0);
    for (const t of Array.from(it.g.querySelectorAll<SVGTextElement>(':scope > text.sub'))) if (t.style.display) t.style.display = '';
    const kf = floorOf(it.g) ?? 0, o = poseOf(kf);
    return { it, kf, o, box: boxOf(it, o), a: first(it) };
  }).sort((p, q) => p.a - q.a || q.box[3] - p.box[3]);
  for (const { it, kf, o: pose0 } of shown) {
    const slab = slabs.get(kf), above = higher(kf), others = Array.from(slabs.entries()).filter(([j]) => j !== kf).flatMap(([, x]) => x.faces), desk = !!it.g.getAttribute('data-id')?.endsWith('-desk');
    const subs = desk ? Array.from(it.g.querySelectorAll<SVGTextElement>(':scope > text.sub')) : [];
    /** the nearest place for it as it is now: [how bad, where, dx, its box] */
    const tryAll = (): [number, Pt, number, Pt[]] => {
      const box = boxOf(it, pose0), h = box[3] - box[1];
      // (0.48.0) an empty desk's words kept on their floor: moved in along it, clear of its top's ends
      let dx = 0;
      if (desk && slab) { const xs = slab.top.map(p => p[0]), pad = 6 / k, over = box[2] - (Math.max(...xs) - pad), under = Math.min(...xs) + pad - box[0]; dx = over > 0 ? -over : under > 0 ? under : 0; }
      // the places tried, nearest first: up or down, and along the floor (its long side, down to the right, or back), in steps
      const step = Math.max(4 / k, h / 3);
      const at = ([ex, ey]: Pt): Pt[] => [[box[0] + dx + ex, box[1] + ey], [box[2] + dx + ex, box[1] + ey], [box[2] + dx + ex, box[3] + ey], [box[0] + dx + ex, box[3] + ey]];
      const onFloor = ([ex, ey]: Pt) => { const f: Pt = [(box[0] + box[2]) / 2 + dx + ex, box[3] + ey]; return !others.some(P => inside(P, f)); };   // (over its own floor, or nothing: never over another floor)
      const xs = slab ? slab.top.map(p => p[0]) : [], lo = Math.min(...xs) + 1 / k, hi = Math.max(...xs) - 1 / k;
      const clearAbove = (e: Pt) => { const r = at(e); return !above.some(P => meet(r, P)); };
      // (a desk's words also within its floor's ends, where they are no wider than it)
      const pastEnds = (e: Pt) => { const r = at(e); return desk && !!slab && box[2] - box[0] <= hi - lo && (r[0][0] < lo || r[1][0] > hi); };
      const keepOn = true, keepClear = desk || clearAbove([0, 0]);   // (every label on its own floor; an empty desk's words never on the slab above)
      let best: Pt = [0, 0], worst = Infinity;
      for (const e of TRIES) {
        const q: Pt = [e[0] * step, e[1] * step], r = at(q);
        const bad = placed.filter(P => meet(r, P)).length * 2 + (keepOn && !onFloor(q) ? 3 : 0) + (keepClear && !clearAbove(q) ? 2 : 0) + (pastEnds(q) ? 1 : 0);
        if (bad < worst) { worst = bad; best = q; } if (!bad) break;
      }
      return [worst, best, dx, at(best)];
    };
    let [bad, best, dx, shape] = tryAll();
    // (0.49.1) an empty desk's words that fit nowhere on their floor at a readable size: its second line set aside (the desk's
    // words stay in the page's text), and tried again
    if (bad && subs.length) { for (const t of subs) t.style.display = 'none'; const again = tryAll(); if (again[0] < bad) [bad, best, dx, shape] = again; else for (const t of subs) t.style.display = ''; }
    put(it, best[1], dx + best[0]);
    placed.push(shape);
  }
  for (const it of items) if (!it.seen) put(it, 0);
}
const watched = new WeakSet<Element>();
/** a drawing's labels fitted now, and again (on the next frame) whenever its size or its view changes; once per drawing */
export function keepLabelsReadable(root: Element): void {
  if (watched.has(root)) return;   // (watched already: what changes it is seen; a change in place fits its own)
  watched.add(root);
  fitLabels(root);
  if (typeof ResizeObserver !== 'function') return;
  let due = 0;
  const later = () => { if (!due) due = requestAnimationFrame(() => { due = 0; if (root.isConnected) fitLabels(root); }); };
  new ResizeObserver(later).observe(root);
  new MutationObserver(later).observe(root, { attributes: true, attributeFilter: ['viewBox'] });
}

// ---- (0.47.0) another building, in place: the move from one to the other (a show's step: a team leaves for a floor of its own) ----
const S34 = 34, C30 = Math.cos(Math.PI / 6);
/** (0.48.0) how long a move between buildings takes, staged (slow enough to be seen) */
export const REBUILD_MS = 2800;
/** where a pose puts the things of floor k (px), as poseValues' transform */
const slideOf = (pose: Pose, k: number): [number, number] => { const p = pose[k]; return p ? [-p.u * C30 * S34, p.u * 0.5 * S34 - (p.z ?? 0) * S34] : [0, 0]; };
/** Another building drawn in place of the one shown: `as` names what became what (model ids, old → new; the same id: the same
 *  thing). Floors found in both move from where they were to their new slots (a floor that came rises into its own, the
 *  others make room); a member found in both moves from its old station to its new one, whichever floors they are on; what is
 *  only in the new fades in, what is only in the old fades out where it was. Animated unless `animate` is false or under
 *  reduced motion (then a cut). The svg element stays. */
export function rebuild(root: Element, shown: StackShown, model: StackModel, opening: StackMode, open: string | true | undefined, as: Record<string, string> = {}, animate = true, move = REBUILD_MS): void {
  const was = { geo: shown.geo, pose: shown.pose }, back = new Map(Object.entries(as).map(([o, n]) => [n, o]));
  const oldOf = (id: string) => back.get(id) ?? (Object.hasOwn(as, id) ? undefined : id);
  const moving = animate && !reduced() && typeof (root as SVGElement).animate === 'function';
  // what goes: kept as it was drawn (its pose on it), to fade out over the new
  const ghosts: Element[] = [];
  if (moving) {
    const next = stackDocument(model, {}).geo, kept = new Set([...next.floors, ...Object.keys(next.avatars), ...Object.keys(next.floorOf)].map(id => oldOf(id) ?? ''));
    const gone = (id: string | null) => !!id && !kept.has(id.replace(/-(plinth|badge|desk|door|roof-door)$/, ''));
    for (const e of Array.from(root.querySelectorAll<SVGElement>('.g-blocks > [data-item], .g-blocks > [data-agent], .g-blocks > [class*="st-f"] > [data-item]'))) {
      const id = e.getAttribute('data-agent') ?? e.getAttribute('data-item');
      if (!gone(id)) continue;
      const top = e.parentElement?.classList.contains('g-blocks') ? e : e.parentElement!;
      const c = top.cloneNode(true) as SVGElement; c.style.transform = getComputedStyle(top).transform; c.removeAttribute('class'); c.setAttribute('aria-hidden', 'true');
      for (const x of [c, ...Array.from(c.querySelectorAll('[data-item],[data-agent],[tabindex]'))]) { x.removeAttribute('data-item'); x.removeAttribute('data-agent'); x.removeAttribute('tabindex'); x.removeAttribute('role'); }
      ghosts.push(c);
    }
  }
  reopen(root, shown, model, opening, open, false);
  if (!moving) { fitLabels(root); placeLinks(root, shown); return; }
  const geo = shown.geo, pose = shown.pose, ease = 'cubic-bezier(.45,0,.2,1)';
  const values = poseValues(geo, pose, opening);
  const from = (k: number, d: [number, number]) => { const t = values[`st-f${k}`]?.transform ?? 'translate(0px,0px)', m = /translate\(([-\d.]+)px,([-\d.]+)px\)/.exec(t)!; return `translate(${(+m[1] + d[0]).toFixed(1)}px,${(+m[2] + d[1]).toFixed(1)}px)`; };
  // (0.48.0) staged, so it can be seen: the floors there make room (0–40%), a new floor rises into its slot (20–65%), the members
  // walk from their old stations to their new ones (50–100%)
  const STAGE = { floor: [0, 0.4], rise: [0.2, 0.45], walk: [0.5, 0.5] } as const;
  const go = (e: SVGElement, k: number, d: [number, number], fade: boolean, stage: keyof typeof STAGE) => e.animate([{ transform: from(k, d), ...(fade ? { opacity: 0 } : {}) }, { transform: values[`st-f${k}`]?.transform ?? 'none', ...(fade ? { opacity: 1 } : {}) }], { delay: move * STAGE[stage][0], duration: move * STAGE[stage][1], easing: ease, fill: 'backwards' });
  // each floor: from its old slot (its z, and the slide it had) to its new
  const delta = (k: number): [number, number] | undefined => {
    const j = was.geo.floors.indexOf(oldOf(geo.floors[k]) ?? '\u0000'); if (j < 0) return undefined;
    const a = slideOf(was.pose, j), b = slideOf(pose, k); return [a[0] - b[0], a[1] - b[1] - (was.geo.Z[j] - geo.Z[k]) * S34];
  };
  // each member found in both: from its old station to its new (its agent, plinth, name, and what is on its plinth)
  const memberDelta = (id: string): [number, number] | undefined => {
    const o = oldOf(id), a = o ? was.geo.avatars[o] : undefined, b = geo.avatars[id]; if (!a || !b) return undefined;
    const p = iso(...a.plinth), q = iso(...b.plinth), sa = slideOf(was.pose, a.floor), sb = slideOf(pose, b.floor);
    return [p[0] + sa[0] - (q[0] + sb[0]), p[1] + sa[1] - (q[1] + sb[1])];
  };
  const own = new Set<Element>();
  for (const id of Object.keys(geo.avatars)) {
    const d = memberDelta(id), k = geo.avatars[id].floor; if (!d) continue;
    const fd = delta(k); if (fd && Math.hypot(d[0] - fd[0], d[1] - fd[1]) < 0.5) continue;   // (it moves with its floor)
    const parts = [root.querySelector(`.g-blocks > .st-agent[data-agent="${CSS.escape(id)}"]`), root.querySelector(`.g-blocks > [data-item="${CSS.escape(id)}-plinth"]`), root.querySelector(`.g-labels [data-item="${CSS.escape(id)}"]`)?.closest(`.st-f${k}`)];
    for (const e of parts) if (e && !own.has(e)) { own.add(e); go(e as SVGElement, k, d, false, 'walk'); }
  }
  for (let k = 0; k < geo.floors.length; k++) {
    const d = delta(k);
    for (const e of Array.from(root.querySelectorAll<SVGElement>(`.st-f${k}`))) if (!own.has(e) && !(e.parentElement && own.has(e.parentElement))) go(e, k, d ?? [0, geo.H * S34 * 0.6], !d, d ? 'floor' : 'rise');
  }
  // what went fades out over the new, where it was
  const blocks = root.querySelector('.g-blocks');
  for (const c of ghosts) { blocks?.append(c); (c as SVGElement).animate([{ opacity: 1 }, { opacity: 0 }], { duration: move * 0.35, easing: 'ease-in', fill: 'forwards' }).onfinish = () => c.remove(); }
  follow(root, shown);
  refitAfterMove(root, shown, move);
}
