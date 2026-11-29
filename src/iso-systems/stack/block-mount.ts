// (0.38.0) A block drawn live: mountBlock(el, model, options) → { update, open, close, setMode, … }. As mountStack, for every
// stack building on the block: update(model) animates only the difference; a click on a floor opens its building that way
// (`one`: that floor; `drawers`, `all`: the whole building), one building open at a time; a click on a floor already open
// asks the host (onOpen(buildingId, floorId)); a click on a member, in a building or across the street, selects it
// (onSelect). The floors are buttons in the tab order (building by building, bottom up): Enter or Space, Escape closes.

import type { StackMode, Pose } from './pose.ts';
import { closedPose } from './pose.ts';
import { blockDrawing, blockPoses, drawnBlock, type BlockGeometry, type BlockModel, type BlockOptions } from './block.ts';
import { applyPose, crossfade, keyed } from './mount.ts';

export interface MountBlockOptions extends Omit<BlockOptions, 'open'> {
  initialOpen?: { building: string; floor?: string };
  fade?: number;
  move?: number;
  onOpen?(buildingId: string, floorId: string): void;
  onSelect?(memberId: string): void;
}
export interface MountedBlock {
  update(model: BlockModel): void;
  /** a stack building: `one`, that floor out (a floor is needed); `drawers`, `all`, the whole building */
  open(building: string, floor?: string): void;
  close(): void;
  setMode(mode: StackMode): void;
  readonly mode: StackMode;
  readonly opened: { building: string; floor?: string } | undefined;
  svg(): string;
  dispose(): void;
}

export function mountBlock(el: Element, model: BlockModel, o: MountBlockOptions): MountedBlock {
  let current = model, mode: StackMode = o.opening ?? 'one', geo: BlockGeometry = blockDrawing(model, o).geo, disposed = false;
  let opened = o.initialOpen, poses: Pose[] = [];
  const svgEl = () => el.querySelector('svg');
  const has = (b: string, f?: string) => { const s = geo.stacks.find(x => x.id === b); return !!s && (f === undefined || (s.geo.floors.indexOf(f) >= 0 && s.geo.floors.indexOf(f) < s.geo.floors.length - 1)); };
  if (opened && (!has(opened.building, opened.floor) || (mode === 'one' && opened.floor === undefined))) opened = undefined;
  if (opened && mode !== 'one') opened = { building: opened.building };
  const target = () => blockPoses(geo, mode, opened);
  const under = (root: Element) => { for (const e of Array.from(root.querySelectorAll<SVGElement>('.st-under'))) e.style.setProperty('opacity', opened && mode === 'all' ? '0' : '1'); };
  const pose_ = (to: Pose[], from?: Pose[]) => {
    const root = svgEl(); if (!root) return;
    geo.stacks.forEach((s, i) => { const scope = root.querySelector(`.st-b${i}`); if (scope) applyPose(scope, s.geo, mode, to[i], from?.[i], o.move); });
    under(root); poses = to;
  };
  const a11y = () => {
    const root = svgEl(); if (!root) return;
    geo.stacks.forEach((s, i) => {
      const scope = root.querySelector(`.st-b${i}`); if (!scope) return;
      s.model.floors.forEach((f, k) => {
        const plate = scope.querySelector(`[data-item="${CSS.escape(f.id)}"][data-part="block"]`); if (!plate) return;
        plate.setAttribute('tabindex', '0'); plate.setAttribute('role', 'button'); plate.setAttribute('aria-label', `${s.model.core?.label ?? s.id}: ${f.label}`);
        plate.setAttribute('data-floor', String(k));
      });
    });
  };
  const draw = () => { el.innerHTML = drawnBlock(current, { ...o, opening: mode }).svg; a11y(); };
  draw(); pose_(target());

  const go = (next: typeof opened) => { const from = poses; opened = next; pose_(target(), from); };
  const redraw = (fade: boolean) => {
    if (disposed) return;
    const before = svgEl(), old = before && fade ? keyed(before) : new Map<string, Element>();
    draw(); pose_(poses);
    const after = svgEl();
    if (before && after && fade) crossfade(old, after, o.fade);
  };

  // ---- clicks and keys ----
  const members = () => new Set([...geo.stacks.flatMap(s => Object.keys(s.geo.avatars)), ...Object.keys(geo.kiosk)]);
  const memberOf = (t: Element) => {
    const g = t.closest('[data-ring],[data-glyph],[data-item]');
    const id = g?.getAttribute('data-ring') ?? g?.getAttribute('data-glyph') ?? g?.getAttribute('data-item')?.replace(/-(plinth|badge)$/, '');
    return id && members().has(id) ? id : undefined;
  };
  const floorOf = (t: Element): { building: string; floor: string } | undefined => {
    const b = t.closest('[data-building]'); if (!b) return;
    const s = geo.stacks.find(x => x.id === b.getAttribute('data-building')); if (!s) return;
    const g = t.closest('[class*="st-f"]'), k = g ? Number(/\bst-f(\d+)\b/.exec(g.getAttribute('class') ?? '')?.[1]) : NaN;
    return Number.isInteger(k) && k < s.geo.floors.length - 1 ? { building: s.id, floor: s.geo.floors[k] } : undefined;
  };
  const act = (at: { building: string; floor: string }) => {
    const same = opened?.building === at.building && (mode !== 'one' || opened.floor === at.floor);
    if (same) o.onOpen?.(at.building, at.floor); else go(mode === 'one' ? at : { building: at.building });
  };
  const onClick = (ev: Event) => {
    const t = ev.target as Element | null; if (!t || disposed) return;
    const who = memberOf(t); if (who) { o.onSelect?.(who); return; }
    const at = floorOf(t); if (at) act(at);
  };
  const onKey = (ev: Event) => {
    const k = ev as KeyboardEvent, t = k.target as Element | null;
    if (k.key === 'Escape') { if (opened) { go(undefined); k.preventDefault(); } return; }
    if ((k.key === 'Enter' || k.key === ' ') && t && t.getAttribute('data-floor') !== null) { const at = floorOf(t); if (at) { act(at); k.preventDefault(); } }
  };
  el.addEventListener('click', onClick); el.addEventListener('keydown', onKey);

  return {
    update(next) {
      current = next; geo = blockDrawing(next, o).geo;
      if (opened && !has(opened.building, opened.floor)) opened = undefined;
      poses = target(); redraw(true);
    },
    open(building, floor) {
      if (!has(building, floor) || (mode === 'one' && floor === undefined)) throw new Error(`open: no ${mode === 'one' ? `floor "${floor}" in ` : ''}stack building "${building}"`);
      const next = mode === 'one' ? { building, floor } : { building };
      if (opened?.building !== next.building || opened.floor !== next.floor) go(next);
    },
    close() { if (opened) go(undefined); },
    setMode(next) {
      if (next === mode) return;
      const keep = opened?.building; mode = next; opened = undefined;
      poses = geo.stacks.map(s => closedPose(s.geo)); redraw(false);
      // drawers and all: the building that was open opens the new way; one starts closed
      if (keep && mode !== 'one') go({ building: keep });
    },
    get mode() { return mode; },
    get opened() { return opened; },
    svg: () => el.innerHTML,
    dispose() { disposed = true; el.removeEventListener('click', onClick); el.removeEventListener('keydown', onKey); el.innerHTML = ''; },
  };
}
