// (0.49.0) The block part of <isometric-diagram>'s stack part: a block (block/1: several stacks on one ground, a street, doors)
// drawn as a show's building, so a show can move between separate buildings and one stack (two workspaces become a group). The
// stack part imports it the first time a show's building is a block: a page that shows stacks only never fetches it. Nothing
// here runs on loading.

import { drawnBlock, type BlockModel, type BlockGeometry } from '../iso-systems/stack/block.ts';
import { closedPose, openPose, poseValues, type Pose } from '../iso-systems/stack/pose.ts';
export { provide } from './block-engine.ts';
export type { BlockModel, BlockGeometry };

/** A block as a show draws it: every building open (its floors out, its people seen), as SVG with no style element and no style
 *  attributes (data-iso-style, set as CSSOM by the stack part), its geometry, and each building's pose as inline values by
 *  selector (`.st-b<i> .st-f<k>`) */
export function blockPicture(m: BlockModel, theme: string, mode: 'light' | 'dark'): { svg: string; geo: BlockGeometry; poses: Pose[]; values: Record<string, Record<string, string>>; own: [number, number, number, number] } {
  const { svg, geo } = drawnBlock(m, { theme, mode, opening: 'one' });
  // (each building's floors out toward the street at once, a floor with people each: one floor, out; more, the first)
  const poses = geo.stacks.map(s => (s.geo.floors.length > 1 ? openPose(s.geo, 'one', 0) : closedPose(s.geo)));
  const values: Record<string, Record<string, string>> = {};
  geo.stacks.forEach((s, i) => { for (const [c, v] of Object.entries(poseValues(s.geo, poses[i], 'one'))) values[`.st-b${i} .${c}`] = v; });
  values['.st-under'] = { opacity: '1' };
  const out = svg.replace(/<style>[^<]*<\/style>/, '').replace(/ style="/g, ' data-iso-style="');
  const vb = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(out)?.slice(1).map(Number) as [number, number, number, number] | undefined;
  return { svg: out, geo, poses, values, own: vb ?? [0, 0, 100, 100] };
}
