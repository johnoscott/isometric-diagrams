// (0.49.0) Between a block and a stack, in a show: separate buildings (a block, block/1) become one stack (two workspaces become a
// group), and back. The block is drawn by the block part (isometric-block.js, loaded the first time a show's building is a block);
// the move is this part's, as a move between two stacks is (stack-live.ts's rebuild): in the same drawing's space, floors found in
// both (by id) travel from where they stood to where they go, their members riding with them (a member that changes its place on
// its floor walks there), what comes in arrives (a roof and its manager come down onto the top), what goes fades out where it was.
// Staged as 0.48.0's moves are (2.8 s): what goes fades (0–35%), the floors travel (0–60%, the second building's floor rising onto
// the first), what comes arrives (40–85%), the links last (80–100%). Back plays it the other way. Under reduced motion, a cut.

import { iso } from '../iso-core/kernel.ts';
import type { BlockModel, BlockGeometry } from '../iso-systems/stack/block.ts';
import type { StackModel } from '../iso-systems/stack/model.ts';
import { avatarAsset, checkStack } from '../iso-systems/stack/model.ts';
import { stackDrawing } from '../iso-systems/stack/layout.ts';
import { groupsOf, paintStack, ringAndGlyph } from '../iso-systems/stack/paint.ts';
import { closedPose, openPose, poseCss, poseValues, type Pose, type StackMode } from '../iso-systems/stack/pose.ts';
import { StackModelError } from '../iso-systems/stack/render.ts';
import { compile } from '../iso-systems/compile.ts';
import { reopen, fitLabels, REBUILD_MS, type StackShown } from './stack-live.ts';

type BlockPart = typeof import('./isometric-block.ts');
let part: BlockPart | undefined, loading: Promise<BlockPart> | undefined;
/** the block part, loaded once (a literal relative specifier: the package's isometric-block.js beside this file); given the
 *  stack's modules it draws with */
export const loadBlock = (): Promise<BlockPart> => (loading ??= import('./isometric-block.ts').then(m => {
  m.provide({ compile, iso, avatarAsset, checkStack, stackDrawing, groupsOf, paintStack, ringAndGlyph, closedPose, openPose, poseCss, poseValues, StackModelError });
  part = m; return m;
}, e => { loading = undefined; throw e; }));
export const blockReady = (): boolean => !!part;

const S34 = 34, C30 = Math.cos(Math.PI / 6);
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** a pose's slide of floor k (px) */
const slideOf = (pose: Pose, k: number): [number, number] => { const p = pose[k]; return p ? [-p.u * C30 * S34, p.u * 0.5 * S34 - (p.z ?? 0) * S34] : [0, 0]; };
const add = (...v: [number, number][]): [number, number] => v.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
const tr = (d: [number, number]) => `translate(${d[0].toFixed(1)}px,${d[1].toFixed(1)}px)`;
const STAGE = { gone: [0, 0.35], floor: [0, 0.6], come: [0.4, 0.45], links: [0.8, 0.2] } as const;

/** what the block shows now, kept on the svg while it is shown (a stack's features rest: no turns, no statuses) */
interface BlockShown { geo: BlockGeometry; poses: Pose[]; own: [number, number, number, number] }
const shownBlock = new WeakMap<Element, BlockShown>();
export const isBlockShown = (root: Element): boolean => shownBlock.has(root);
/** the block's own frame while it is shown (a show's camera frames it whole) */
export const blockOwn = (root: Element): [number, number, number, number] | undefined => shownBlock.get(root)?.own;

/** where each floor (by id) and member (by id) stands in a block: [building's index, floor's index] and the screen offset of its
 *  things (the building's place, its pose's slide); a member's plinth too */
function blockPlaces(b: BlockShown) {
  const floors = new Map<string, { i: number; k: number; at: [number, number]; z: number }>(), members = new Map<string, { at: [number, number] }>();
  b.geo.stacks.forEach((s, i) => {
    const o = iso(...s.at) as [number, number];
    s.geo.floors.forEach((f, k) => floors.set(f, { i, k, at: add(o, slideOf(b.poses[i], k)), z: s.geo.Z[k] }));
    for (const [id, a] of Object.entries(s.geo.avatars)) members.set(id, { at: add(o, slideOf(b.poses[i], a.floor), iso(...a.plinth) as [number, number]) });
  });
  return { floors, members };
}
/** the same for a stack shown */
function stackPlaces(s: StackShown) {
  const floors = new Map<string, { k: number; at: [number, number]; z: number }>(), members = new Map<string, { at: [number, number] }>();
  s.geo.floors.forEach((f, k) => floors.set(f, { k, at: slideOf(s.pose, k), z: s.geo.Z[k] }));
  for (const [id, a] of Object.entries(s.geo.avatars)) members.set(id, { at: add(slideOf(s.pose, a.floor), iso(...a.plinth) as [number, number]) });
  return { floors, members };
}
/** what was drawn, kept to fade out over the new where it was: everything in the blocks and labels layers, but what `keep` says */
function ghostsOf(root: Element, keep: (id: string) => boolean): Element[] {
  const out: Element[] = [];
  for (const e of Array.from(root.querySelectorAll<SVGElement>('.g-blocks [data-item], .g-blocks [data-agent], .g-labels [data-item]'))) {
    const id = e.getAttribute('data-agent') ?? e.getAttribute('data-item') ?? '';
    if (keep(id.replace(/-(plinth|badge|desk|door|roof-door)$/, '')) || e.parentElement?.closest('[data-item],[data-agent]')) continue;
    const top = e.parentElement && /\bst-f\d+\b/.test(e.parentElement.getAttribute('class') ?? '') && !e.parentElement.classList.contains('g-blocks') ? e.parentElement : e;
    const c = top.cloneNode(true) as SVGElement, m = new DOMMatrix(getComputedStyle(top).transform), b = top.closest('.st-b')?.getAttribute('transform');
    c.style.transform = `${b ? b.replace(/translate\(([-\d.]+) ([-\d.]+)\)/, 'translate($1px,$2px)') + ' ' : ''}matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`;
    c.removeAttribute('class'); c.setAttribute('aria-hidden', 'true');
    for (const x of [c, ...Array.from(c.querySelectorAll('[data-item],[data-agent],[tabindex]'))]) { x.removeAttribute('data-item'); x.removeAttribute('data-agent'); x.removeAttribute('tabindex'); x.removeAttribute('role'); }
    out.push(c);
  }
  return out;
}
const timing = (move: number, stage: keyof typeof STAGE): KeyframeAnimationOptions => ({ duration: move * STAGE[stage][1], delay: move * STAGE[stage][0], easing: 'cubic-bezier(.45,0,.2,1)', fill: 'backwards' });
function fadeGhosts(root: Element, ghosts: Element[], move: number) {
  const blocks = root.querySelector('.g-blocks');
  for (const c of ghosts) { blocks?.append(c); (c as SVGElement).animate([{ opacity: 1 }, { opacity: 0 }], { ...timing(move, 'gone'), fill: 'forwards' }).onfinish = () => c.remove(); }
}
/** the svg's content swapped for a drawing's (its style attributes as CSSOM), its viewBox too */
function swapIn(root: Element, svg: string) {
  const fresh = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  root.replaceChildren(...Array.from(fresh.childNodes).map(n => document.importNode(n, true)));
  const vb = fresh.getAttribute('viewBox'); if (vb) root.setAttribute('viewBox', vb);
  for (const e of Array.from(root.querySelectorAll<SVGElement>('[data-iso-style]'))) e.style.cssText = e.getAttribute('data-iso-style')!;
}

/** A stack shown becomes a block (back: the group becomes separate buildings again). `as`: what became what (model ids, old →
 *  new). The block part must be loaded (loadBlock). The stack's own features rest while the block is shown. */
export function toBlock(root: Element, shown: StackShown, block: BlockModel, as: Record<string, string> = {}, animate = true, move = REBUILD_MS): void {
  const pic = part!.blockPicture(block, shown.theme, shown.mode), b: BlockShown = { geo: pic.geo, poses: pic.poses, own: pic.own };
  const moving = animate && !reduced() && typeof (root as SVGElement).animate === 'function';
  const back = new Map(Object.entries(as).map(([o, n]) => [n, o])), oldOf = (id: string) => back.get(id) ?? id;
  const there = blockPlaces(b), here = stackPlaces(shown);
  const kept = new Set([...there.floors.keys(), ...there.members.keys()].map(oldOf));
  const ghosts = moving ? ghostsOf(root, id => kept.has(id)) : [];
  swapIn(root, pic.svg);
  for (const [sel, props] of Object.entries(pic.values)) for (const e of Array.from(root.querySelectorAll<SVGElement>(sel))) for (const [p, v] of Object.entries(props)) e.style.setProperty(p, v);
  shownBlock.set(root, b); root.setAttribute('data-block', '');
  if (!moving) { fitLabels(root); return; }
  b.geo.stacks.forEach((s, i) => {
    s.geo.floors.forEach((f, k) => {
      const now = there.floors.get(f)!, was = here.floors.get(oldOf(f)), slide = slideOf(b.poses[i], k);
      for (const e of Array.from(root.querySelectorAll<SVGElement>(`.st-b${i} .st-f${k}`))) {
        // a floor found in the stack: from where it was there (its z there, its slide there) to its place here
        if (was) { const d = add(was.at, [-now.at[0], -now.at[1]], [0, -(was.z - now.z) * S34], slide); e.animate([{ transform: tr(d) }, { transform: tr(slide) }], timing(move, 'floor')); }
        else e.animate([{ opacity: 0 }, { opacity: 1 }], timing(move, 'come'));
      }
    });
  });
  // the block's own (the plate, the street, the doors, the kiosk): in
  for (const e of Array.from(root.querySelectorAll<SVGElement>('.g-blocks > [data-item]:not(.st-b *), .g-labels > [data-item]'))) if (!e.closest('.st-b')) e.animate([{ opacity: 0 }, { opacity: 1 }], timing(move, 'come'));
  fadeGhosts(root, ghosts, move);
  setTimeout(() => fitLabels(root), move + 50);
}

/** A block shown becomes a stack (two workspaces become a group): the stack drawn (reopen), each floor found in the block moved
 *  from its building's place to its slot, each member from its station there; the roof and its manager come down onto the top */
export function fromBlock(root: Element, shown: StackShown, model: StackModel, opening: StackMode, open: string | true | undefined, as: Record<string, string> = {}, animate = true, move = REBUILD_MS): void {
  const b = shownBlock.get(root); shownBlock.delete(root); root.removeAttribute('data-block');
  const moving = !!b && animate && !reduced() && typeof (root as SVGElement).animate === 'function';
  const back = new Map(Object.entries(as).map(([o, n]) => [n, o])), oldOf = (id: string) => back.get(id) ?? id;
  const there = b ? blockPlaces(b) : undefined;
  const ghosts = moving ? ghostsOf(root, id => { const n = Object.hasOwn(as, id) ? as[id] : id; return stackDocumentIds(model).has(n); }) : [];
  reopen(root, shown, model, opening, open, false);
  if (!moving || !there) return;
  const here = stackPlaces(shown), values = poseValues(shown.geo, shown.pose, opening), H = shown.geo.H;
  const own = new Set<Element>();
  // members that change their place on their floor walk there from their station in the block (agent, plinth, name)
  for (const [id, now] of here.members) {
    const was = there.members.get(oldOf(id)); if (!was) continue;
    const k = shown.geo.avatars[id].floor, f = there.floors.get(oldOf(shown.geo.floors[k])), slide = slideOf(shown.pose, k);
    const fd = f ? add(f.at, [-here.floors.get(shown.geo.floors[k])!.at[0], -here.floors.get(shown.geo.floors[k])!.at[1]], [0, -(f.z - shown.geo.Z[k]) * S34]) : undefined;
    const d = add(was.at, [-now.at[0], -now.at[1]]); if (fd && Math.hypot(d[0] - fd[0], d[1] - fd[1]) < 0.5) continue;
    for (const e of [root.querySelector(`.g-blocks > .st-agent[data-agent="${CSS.escape(id)}"]`), root.querySelector(`.g-blocks > [data-item="${CSS.escape(id)}-plinth"]`), root.querySelector(`.g-labels [data-item="${CSS.escape(id)}"]`)?.closest(`.st-f${k}`)])
      if (e && !own.has(e)) { own.add(e); (e as SVGElement).animate([{ transform: tr(add(d, slide)) }, { transform: tr(slide) }], timing(move, 'floor')); }
  }
  for (let k = 0; k < shown.geo.floors.length; k++) {
    const f = there.floors.get(oldOf(shown.geo.floors[k])), slide = slideOf(shown.pose, k), to = values[`st-f${k}`]?.transform ?? tr(slide);
    for (const e of Array.from(root.querySelectorAll<SVGElement>(`.st-f${k}`))) {
      if (own.has(e) || (e.parentElement && own.has(e.parentElement))) continue;
      // found in the block: from its building's place there; else (the roof, its manager): down from above onto the top
      if (f) e.animate([{ transform: tr(add(f.at, [0, -(f.z - shown.geo.Z[k]) * S34])) }, { transform: to }], timing(move, 'floor'));
      else e.animate([{ transform: tr(add(slide, [0, -H * S34 * 1.6])), opacity: 0 }, { transform: to, opacity: 1 }], timing(move, 'come'));
    }
  }
  for (const e of Array.from(root.querySelectorAll<SVGElement>('.g-blocks > [data-item]:not([class*="st-f"]), .st-link'))) e.animate([{ opacity: 0 }, { opacity: 1 }], timing(move, e.classList.contains('st-link') ? 'links' : 'come'));
  fadeGhosts(root, ghosts, move);
  setTimeout(() => fitLabels(root), move + 50);
}
/** every id a stack draws (its floors, members, resources and their parts) */
function stackDocumentIds(m: StackModel): Set<string> {
  const g = stackDrawing(m).geo; return new Set([...g.floors, ...Object.keys(g.avatars), ...Object.keys(g.floorOf)]);
}
