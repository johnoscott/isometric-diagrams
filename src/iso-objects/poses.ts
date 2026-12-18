// (0.50.0) Things drawn again for a pose: a region kind whose geometry moves with one number (its kind's `poser`; the
// systems pack's holder turns its jaws with it). The still is drawn at the thing's own pose; a state's `poses` asks for
// another, and svgAt and paint draw the thing's parts again for it. A poser is plain code over plain data, registered by
// the pack that has it (a bundle that never draws one carries none): with none registered, the thing is drawn as a
// plain block, and its poses are its still.

import { type Box, tag } from '../iso-core/kernel.ts';

/** what a posed thing is, as plain JSON: all a poser needs to draw it again, with no layout and no compiler */
export interface PoseSpec {
  /** the poser that draws it (its region kind's `poser`) */
  poser: string;
  id: string;
  /** the scene's id: what its own ids (a clip's) begin with */
  scene: string;
  /** its colour role, and whether it is a ghost, and whether its visibility changes by step (data-vis) */
  role: string; ghost?: boolean; vis?: boolean;
  /** its own box, and the box of what it holds (none: it holds nothing) */
  box: Box; held?: Box;
  /** its kind's own options, as the drawing says them */
  opts: Record<string, unknown>;
  /** its pose in the still */
  pose: number;
}
/** one part of a posed thing: drawn in the regions' layer (`base`) or among the blocks, by its box */
export interface PosedPart { part: string; layer: 'base' | 'blocks'; box: Box; cls: string; svg: string }
/** how a self-contained drawing's parts are painted (compile's resolveVars): what the poser resolves its parts with */
export interface PoseStyle { mode: 'light' | 'dark'; theme: unknown; css: string; fonts?: { sans: string; mono: string }; mono?: unknown }
export interface Poser {
  /** its parts at a pose */
  draw(spec: PoseSpec, pose: number): PosedPart[];
  /** the pose its options say it has in the still (default 0) */
  still?(opts: Record<string, unknown>): number;
  /** what is wrong with its options, by the path under them (a compile says each where it is) */
  check?(opts: unknown): { path: string; message: string }[];
}

/** a part's inside, painted as a self-contained drawing is (its wrapper's id and part, the layer it is in) */
export type PoseStyler = (inside: string, style: PoseStyle, where: { scene: string; id: string; part: string; layer: string }) => string;

const POSERS: Record<string, Poser> = Object.create(null);
let styler: PoseStyler | undefined;
/** a pack's poser, by the name its region kinds give; and, once, how a self-contained drawing's parts are painted (a pack
 *  that draws posed things in one registers it, so that a bundle with none carries no stylesheet reader) */
export function registerPoser(name: string, poser: Poser, paint?: PoseStyler): void { POSERS[name] = poser; if (paint) styler = paint; }
export const poserOf = (name: string | undefined): Poser | undefined => (name !== undefined && Object.hasOwn(POSERS, name) ? POSERS[name] : undefined);

/** a part's inside, as its wrapper holds it: the same in the still and drawn again */
export const poseInside = (s: PoseSpec, p: PosedPart): string =>
  tag('g', { class: p.cls + (s.ghost && p.layer === 'base' ? ' ghost' : ''), 'data-id': s.id, 'data-dim': '1', ...(s.vis ? { 'data-vis': '1' } : {}) }, p.svg);

/** a posed thing's parts at a pose, by part: what is inside each of its wrappers, painted as the drawing is (none: its poser
 *  isn't here, or the drawing is self-contained and nothing here paints it) */
export function posedInsides(s: PoseSpec, pose: number, style?: PoseStyle): Map<string, string> | undefined {
  const p = poserOf(s.poser);
  if (!p || (style && !styler)) return undefined;
  return new Map(p.draw(s, pose).map(x => [x.part, style ? styler!(poseInside(s, x), style, { scene: s.scene, id: s.id, part: x.part, layer: x.layer === 'base' ? 'base' : 'blocks' }) : poseInside(s, x)]));
}
