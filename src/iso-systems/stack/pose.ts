// (0.37.0) A stack's pose: where each floor is (slid toward the viewer, or back) and how open it is (its walls sunk into its
// slab, its slot shelled, its names showing). Every way a stack opens is a pose, or poses over time: closed; `one`, a floor
// out toward the viewer just clear of the floor above; `drawers`, every floor above the base slid back, a cascade; `all`,
// every floor below the roof out toward the viewer, a staircase, each clear of the one above. A still draws one pose (as CSS
// rules), the live mount moves between poses, and the export samples them over time: one definition for all three.
// (0.39.1) Opened every way at once (`all`, `drawers`), the floors also spread apart by one station's height (`openGap`), so
// what stands on a floor is lower than the slab above it: bottom up is then back to front, and nothing is cut by the slab above.

import type { StackGeometry } from './layout.ts';

export type StackMode = 'one' | 'drawers' | 'all';
export const STACK_MODES: readonly StackMode[] = ['one', 'drawers', 'all'];
/** per floor index: u, grid units toward the viewer (negative: back); open, 0 to 1; (0.39.1) z, grid units up (negative: down) */
export type Pose = Record<number, { u: number; open: number; z?: number }>;

const S = 34, C = Math.cos(Math.PI / 6);
/** how far a floor moves toward the viewer to show its whole top: just clear of the floor above (D − headroom) */
export const clearance = (g: StackGeometry) => g.D - (g.H - g.T);
/** drawers: each floor back this much more than the one under it (enough, at a tight storey, for its top to show) */
export const backStep = (g: StackGeometry) => clearance(g) * 5.5 / 6.6;
/** (0.39.1) all and drawers: the floors spread apart this much more, one station's height (a plinth and its avatar), so what
 *  stands on a floor stays under the slab above with room to spare */
export const openGap = (_g: StackGeometry) => STATION;
const STATION = 0.7 + 1.4;   // (0.49.0: platforms 0.7 high)

export function closedPose(g: StackGeometry): Pose {
  return Object.fromEntries(g.floors.map((_, k) => [k, { u: 0, open: 0 }]));
}
/** the pose a mode opens to. `one` needs a floor; `drawers` and `all` open every floor they move. */
export function openPose(g: StackGeometry, mode: StackMode, floor?: number): Pose {
  const p = closedPose(g), ROOF = g.floors.length - 1;
  if (mode === 'one') { if (floor === undefined || floor < 0 || floor >= ROOF) throw new Error('one: a floor below the roof'); p[floor] = { u: clearance(g), open: 1 }; }
  // drawers: each floor up a gap more than the one under it; all: each down a gap more than the one above (the roof stays on its core)
  else if (mode === 'drawers') for (let k = 1; k <= ROOF; k++) p[k] = { u: -backStep(g) * k, open: 1, z: openGap(g) * k };
  else for (let k = 0; k < ROOF; k++) p[k] = { u: clearance(g) * (ROOF - k), open: 1, z: -openGap(g) * (ROOF - k) };
  return p;
}
/** how deep each floor's slot shell is in a mode (only where a floor comes forward out of its place) */
export function slotDepths(g: StackGeometry, mode: StackMode): Record<number, number> {
  const ROOF = g.floors.length - 1, out: Record<number, number> = {};
  if (mode === 'one') for (let k = 0; k < ROOF; k++) out[k] = clearance(g);
  if (mode === 'all') for (let k = 1; k < ROOF; k++) out[k] = Math.min(g.D, clearance(g) * (ROOF - k));
  return out;
}
/** the pose's transforms and opacities, as CSS values by class */
export function poseValues(g: StackGeometry, p: Pose, mode: StackMode): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}, ROOF = g.floors.length - 1, drop = (g.H - g.T) * S;
  for (const [ks, { u, open, z = 0 }] of Object.entries(p)) {
    const k = Number(ks);
    out[`st-f${k}`] = { transform: `translate(${(-u * C * S).toFixed(1)}px,${(u * 0.5 * S - z * S).toFixed(1)}px)` };
    out[`st-drop${k}`] = { transform: `translate(0px,${(drop * open).toFixed(1)}px)` };
    // ((0.49.0) a floor's hidden names take no pointer: they lie over what shows (a badge, the floor below) and would catch it)
    out[`st-lab${k}`] = { opacity: k === ROOF ? '1' : open.toFixed(3), 'pointer-events': k === ROOF || open > 0.5 ? 'auto' : 'none' };
    if (mode !== 'drawers') out[`st-slot${k}`] = { opacity: Math.min(1, open * 4).toFixed(3) };
  }
  return out;
}
/** the pose as CSS rules; `scope` is a selector the rules are inside (a block's building: `.st-b2 `) */
export const poseCss = (g: StackGeometry, p: Pose, mode: StackMode, scope = '') =>
  Object.entries(poseValues(g, p, mode)).map(([c, v]) => `${scope}.${c}{${Object.entries(v).map(([k, x]) => `${k}:${x}`).join(';')}}`).join('');

/** room in the frame for every pose a mode reaches: [left, down, right, up] in px past the closed drawing */
export function reach(g: StackGeometry, mode: StackMode): [number, number, number, number] {
  const ROOF = g.floors.length - 1, f = clearance(g), lift = openGap(g) * ROOF * S;
  if (mode === 'one') return [f * C * S + 10, f * 0.5 * S + 10, 0, 0];
  if (mode === 'all') return [f * ROOF * C * S + 10, f * ROOF * 0.5 * S + lift + 10, 0, 0];
  return [0, 0, backStep(g) * ROOF * C * S + 10, backStep(g) * ROOF * 0.5 * S + lift + 10];
}
