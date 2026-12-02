// (0.46.0) A stack's links: relationships between the things on it (a manager and its workers, a group's manager and each
// floor's, a schedule and what it prompts, a service and its owner: the host's kinds, `linkKinds` says how each looks), drawn as
// lines between them. Each end is where its thing is in the pose (its floor's slide), so a link moves with its floors; an end on
// a closed floor meets the floor's front edge (its lettering), and a link with both ends on closed floors isn't drawn. `ants`:
// it marches. Pure: the static drawing and the live one (stack-live.ts, each frame while floors move) use the same paths.

import { iso } from '../../iso-core/kernel.ts';
import type { StackGeometry } from './layout.ts';
import { linkIdOf, type LinkLook, type StackLink, type StackModel, type Tone } from './model.ts';
import type { Pose } from './pose.ts';

const S = 34, C = Math.cos(Math.PI / 6);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TONE_INK: Record<Tone, string> = { critical: '#d64545', warning: '#e8a33a', working: '#2f9e6a', good: '#2f9e6a', idle: '#9aa0ab', off: '#6b6f78', done: '#5b7fd1' };
const DASH: Record<string, string> = { solid: '', dashed: '9 6', dotted: '2 6' };

/** a floor's slide in a pose, in px: the same as poseValues' transform */
export const poseShift = (pose: Pose, k: number): [number, number] => { const p = pose[k]; return p ? [-p.u * C * S, p.u * 0.5 * S - (p.z ?? 0) * S] : [0, 0]; };
/** a floor open in a pose (the roof always is) */
const isOpen = (geo: StackGeometry, pose: Pose, k: number) => k === geo.floors.length - 1 || (pose[k]?.open ?? 0) >= 0.5;

export interface LinkDrawn { id: string; link: StackLink; d: string | undefined }
/** each link's path in a pose: shift(k, id), where the thing on floor k is moved now (px: its floor's slide; (0.47.0) live, a
 *  member that moves on its own, its own); open(k), whether its things show (else its edge) */
export function linkPaths(m: StackModel, geo: StackGeometry, shift: (k: number, id: string) => [number, number], open: (k: number) => boolean): LinkDrawn[] {
  const ROOF = geo.floors.length - 1;
  const end = (id: string): { p: [number, number]; closed: boolean } | undefined => {
    const k = geo.floorOf[id]; if (k === undefined) return undefined;
    const shut = k < ROOF && !open(k), a = shut ? geo.anchors[geo.floors[k]] : geo.anchors[id]; if (!a) return undefined;
    const q = iso(...a), s = shift(k, shut ? geo.floors[k] : id);
    return { p: [q[0] + s[0], q[1] + s[1]], closed: shut };
  };
  return (m.links ?? []).map(l => {
    const a = end(l.from), b = end(l.to), id = linkIdOf(l);
    if (!a || !b || (a.closed && b.closed)) return { id, link: l, d: undefined };
    // a shallow arc over the two: higher the further apart (never more than 160 px)
    const lift = Math.min(160, Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) * 0.35), mx = (a.p[0] + b.p[0]) / 2, my = Math.min(a.p[1], b.p[1]) - lift;
    return { id, link: l, d: `M${a.p[0].toFixed(1)} ${a.p[1].toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${b.p[0].toFixed(1)} ${b.p[1].toFixed(1)}` };
  });
}
/** a link's paths in a pose (the still's) */
export const linkPathsIn = (m: StackModel, geo: StackGeometry, pose: Pose): LinkDrawn[] => linkPaths(m, geo, k => poseShift(pose, k), k => isOpen(geo, pose, k));

/** a kind's look: its ink (a host's CSS custom property --stack-link-<kind> wins), its dash */
export function linkLook(m: StackModel, kind: string): { ink: string; dash: string } {
  const l: LinkLook = m.linkKinds?.[kind] ?? {};
  const ink = l.ink ?? TONE_INK[l.tone ?? 'idle'];
  return { ink: `var(--stack-link-${kind.replace(/[^\w-]/g, '')},${ink})`, dash: DASH[l.dash ?? 'solid'] };
}
/** the links layer (over the building): each link a group with a wide hit line (a click selects it) and the line itself */
export function linkLayerSvg(m: StackModel, geo: StackGeometry, pose: Pose): string {
  if (!m.links?.length) return '';
  const lines = linkPathsIn(m, geo, pose).map(({ id, link, d }) => {
    const look = linkLook(m, link.kind);
    return `<g class="st-link${link.ants ? ' st-ants' : ''}" data-link="${esc(id)}" data-kind="${esc(link.kind)}"${d ? '' : ' display="none"'}><path class="st-link-hit" d="${d ?? ''}" fill="none" stroke="transparent" stroke-width="12" pointer-events="stroke"/><path class="st-link-line" d="${d ?? ''}" fill="none" style="stroke:${look.ink}" stroke-linecap="round" pointer-events="none"${look.dash ? ` stroke-dasharray="${look.dash}" data-dash="${look.dash}"` : ''}/></g>`;
  });
  return `<g class="st-links" data-part="links">${lines.join('')}</g>`;
}
/** the links' looks as CSS: quiet until they march (ants: wider, solid ink, the dashes moving; still under reduced motion) */
export const LINK_CSS = '.st-link-line{stroke-width:2;stroke-opacity:.45}.st-ants .st-link-line{stroke-width:3.5;stroke-opacity:.95;stroke-dasharray:10 8;animation:st-ants 1.6s linear infinite}@keyframes st-ants{to{stroke-dashoffset:-18}}@media (prefers-reduced-motion:reduce){.st-ants .st-link-line{animation:none}}';
