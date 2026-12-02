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
  // (0.48.0) the floors' lettering is placed first: nothing moves it, and a label that meets it gives way; (0.49.0) so are the role
  // words that show
  const placed: DOMRect[] = Array.from(root.querySelectorAll('[data-lettering] text, .st-role text')).map(t => t.getBoundingClientRect()).filter(r => r.width > 0);
  // the front ones (lower on screen) first, the agents' names and an empty desk's words before the others (a resource's label
  // gives way, a name stays over its agent); any that meets one placed is moved up, clear of it
  const first = (it: (typeof items)[number]) => { const id = it.g.getAttribute('data-id'); return id && (id.endsWith('-desk') || root.querySelector(`[data-agent="${CSS.escape(id)}"]`)) ? 0 : 1; };
  // (0.48.0) an empty desk's words kept on their floor: moved in along it, clear of its plate's edges
  const along = (it: (typeof items)[number]) => {
    const id = it.g.getAttribute('data-id'); if (!id?.endsWith('-desk')) return 0;
    const plate = root.querySelector(`[data-item="${CSS.escape(id.slice(0, -5))}"][data-part="block"]`)?.getBoundingClientRect(), r = it.g.getBoundingClientRect(); if (!plate) return 0;
    const pad = 6, over = r.right - (plate.right - pad), under = plate.left + pad - r.left;
    return (over > 0 ? -over : under > 0 ? under : 0) / k;
  };
  const shown = items.filter(it => it.seen).map(it => { put(it, 0); const dx = along(it); if (dx) put(it, 0, dx); return { it, dx, r: it.g.getBoundingClientRect(), a: first(it) }; }).sort((p, q) => p.a - q.a || q.r.bottom - p.r.bottom);
  for (const { it, dx } of shown) {
    let dy = 0, r = it.g.getBoundingClientRect();
    for (let n = 0; n < 12; n++) {   // ((0.49.0) twelve: deeper floors, more to clear at a small fit)
      const hit = placed.find(p => r.left < p.right - 1 && r.right > p.left + 1 && r.top < p.bottom - 1 && r.bottom > p.top + 1); if (!hit) break;
      dy -= (r.bottom - hit.top + 2) / k; put(it, dy, dx); r = it.g.getBoundingClientRect();
    }
    placed.push(r);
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
