// (0.50.0) The holder: a thick platform that holds what stands on it between two jaws. Each jaw lies flush in a slot in
// the platform's top, hinged on an axle at the floor along its edge next to what is held, in two halves with a gap; a
// half ring centred on the axle turns with it through the gap, and grows at its hidden tail as it clamps. Its grip (0:
// released, flat; 1: clamped, up) is its pose (iso-objects/poses.ts): a step or a motion turns it, and the parts are
// drawn again for each frame. Other actions (rise, rise-close, slide) and jaw shapes are options. Loading this module
// registers it, with the marks it brings (jaw teeth, a vice screw, a frame's rows): a bundle that never draws a holder
// leaves it out, and draws a holder as a plain block.

import { type Box, type Kernel, type P3, iso, pt, tag, faceFrame, matStr } from '../iso-core/kernel.ts';
import type { MonoLook } from '../iso-core/mono.ts';
import type { PoseSpec, PosedPart, PoseStyle, Poser, PoseStyler } from '../iso-objects/poses.ts';
import type { IconPainter } from '../iso-objects/assets.ts';
import type { FacePainter } from '../iso-core/glyphs.ts';
import type { ResolveOptions } from '../iso-objects/resolve.ts';

export const HOLDER_JAWS = ['serrated', 'square', 'studs', 'pads', 'wedge', 'comb'] as const;
export const HOLDER_ACTIONS = ['hinge', 'rise', 'rise-close', 'slide'] as const;
export const HOLDER_FRAMES = ['rows', 'plain', 'none'] as const;
export type HolderJaw = typeof HOLDER_JAWS[number];
export type HolderAction = typeof HOLDER_ACTIONS[number];
export type HolderFrame = typeof HOLDER_FRAMES[number];
/** a holder region's `holder:` (docs/ASSETS.md) */
export interface HolderOptions {
  /** 0 released (the jaws flat in the floor) to 1 clamped (up against what is held); its pose in the still */
  grip?: number;
  jaw?: HolderJaw; action?: HolderAction;
  /** the half ring that turns a hinged jaw: its radii (grid units) and how far round it runs (degrees), released and clamped */
  ring?: { inner?: number; outer?: number; released?: number; clamped?: number };
  /** the axle's height, 0 = the floor */
  axle?: number;
  /** the clear pane on the held thing's front: with two rows at its bottom, plain, or none */
  frame?: HolderFrame;
  /** what it holds, by id (default: the first node in it) */
  holds?: string;
}

type V = P3;
type Face = V[];
type Solid = Face[];
const DEG = Math.PI / 180;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mean = (ps: V[]): V => mul(ps.reduce(add, [0, 0, 0]), 1 / ps.length);
const VIEW: V = [1, 1, 1];
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);

/** a box in local (u, v, w) as six faces */
const cuboid = (u0: number, v0: number, w0: number, u1: number, v1: number, w1: number): Solid => {
  const p = (a: number, b: number, c: number): V => [a ? u1 : u0, b ? v1 : v0, c ? w1 : w0];
  return [[p(0, 0, 0), p(0, 1, 0), p(0, 1, 1), p(0, 0, 1)], [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)],
    [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], [p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1)],
    [p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0)], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)]];
};
/** a convex profile in (u, w), run along v */
const prism = (prof: [number, number][], v0: number, v1: number): Solid => {
  const A = prof.map(([u, w]): V => [u, v0, w]), B = prof.map(([u, w]): V => [u, v1, w]), faces: Solid = [A, B];
  for (let i = 0; i < prof.length; i++) { const j = (i + 1) % prof.length; faces.push([A[i], A[j], B[j], B[i]]); }
  return faces;
};
/** a four-sided pyramid on the plate (u = u0), its point at u = 0 */
const pyramid = (u0: number, v0: number, w0: number, v1: number, w1: number): Solid => {
  const a: V = [u0, v0, w0], b: V = [u0, v1, w0], c: V = [u0, v1, w1], d: V = [u0, v0, w1], e: V = [0, (v0 + v1) / 2, (w0 + w1) / 2];
  return [[a, b, c, d], [a, b, e], [b, c, e], [c, d, e], [d, a, e]];
};

/** everything a holder's drawing is made from, worked out once for its box and options */
function geometry(s: PoseSpec) {
  const o = s.opts as HolderOptions, b = s.box;
  // what it holds; holding nothing, a box the size a session has, in its middle
  const hb: Box = s.held ?? (() => {
    const w = Math.max(0.6, Math.min(2.6, b.x1 - b.x0 - 2.8)), d = Math.max(0.6, Math.min(2.6, b.y1 - b.y0 - 2.8)), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - d / 2, y1: cy + d / 2, z0: b.z1, z1: b.z1 + 1.8 };
  })();
  const CX = hb.x1 - hb.x0, CY = hb.y1 - hb.y0, CZ = hb.z1 - hb.z0, O: V = [hb.x0, hb.y0, b.z1];
  const JD = Math.max(0.5, Math.min(CY, CY - 0.35)), JY = (CY - JD) / 2, JH = Math.max(0.3, Math.min(1.2, CZ * 2 / 3));
  const TOOTH = 0.14, BODY = 0.3, DEPTH = TOOTH + BODY, NT = 6, GAP = 0.04;
  const ring = o.ring ?? {}, r1 = Math.max(0.3, num(ring.outer, JH)), r0 = Math.max(0, Math.min(num(ring.inner, 0.14), r1 - 0.05));
  const span0 = Math.max(10, Math.min(360, num(ring.released, 180))), span1 = Math.max(10, Math.min(360, num(ring.clamped, 220)));
  const axle = num(o.axle, 0), action = oneOf(o.action, HOLDER_ACTIONS, 'hinge'), jaw = oneOf(o.jaw, HOLDER_JAWS, 'serrated');
  const frame = oneOf(o.frame, HOLDER_FRAMES, 'rows'), PLAT = b.z1 - b.z0, RW = Math.min(0.42, JD * 0.3), YM = JD / 2;
  // how far a jaw reaches out from its axle, and up, at any grip; the slot it lies in, and how deep
  // (a sliding jaw starts no further out than the platform has room for)
  const room = Math.min(hb.x0 - b.x0, b.x1 - hb.x1) - DEPTH - (jaw === 'wedge' ? 0.32 : 0) - 0.12;
  const OUT = Math.max(0, Math.min(action === 'slide' ? 1.7 : action === 'rise-close' ? 0.9 : 0, room));
  const reach = action === 'hinge' ? Math.max(JH * 1.05, r1, DEPTH + 0.32) + 0.06 : OUT + DEPTH + 0.38;
  const up = action === 'hinge' ? Math.max(JH * 1.05, r1) : action === 'rise' ? JH * 1.25 : JH * 1.08;
  const slotD = action === 'slide' ? 0 : Math.max(0, Math.min(PLAT - 0.08, (action === 'hinge' ? Math.max(DEPTH, -axle + r1) : JH) + 0.06));
  const slotX0 = -GAP - (action === 'hinge' ? Math.max(JH, r1) : OUT + DEPTH + (jaw === 'wedge' ? 0.32 : 0)) - 0.06;
  const P = (q: V) => pt(iso(O[0] + q[0], O[1] + q[1], O[2] + q[2]));
  const world = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ x0: O[0] + x0, y0: O[1] + y0, z0: O[2] + z0, x1: O[0] + x1, y1: O[1] + y1, z1: O[2] + z1 });
  return { o, b, CX, CY, CZ, O, JD, JY, JH, TOOTH, BODY, DEPTH, NT, GAP, r0, r1, span0, span1, axle, action, jaw, frame, RW, YM, OUT, reach, up, slotD, slotX0, P, world };
}
type G = ReturnType<typeof geometry>;

/** one half of a jaw (v0..v1, along its length) as a plate and what stands on its face, in local (u across the plate, its
 *  gripping edge at u = 0; v along; w up its face) */
function jawHalf(g: G, v0: number, v1: number): { body?: Solid; parts: Solid[]; rubber?: boolean } {
  const { JH, NT, TOOTH, DEPTH } = g;
  const tooth = (w0: number, w1: number): Solid => {
    const A = (v: number): V => [-TOOTH, v, w0], B = (v: number): V => [-TOOTH, v, w1], E = (v: number): V => [0, v, w1];
    return [[A(v0), B(v0), E(v0)], [A(v1), B(v1), E(v1)], [A(v0), A(v1), E(v1), E(v0)], [B(v0), B(v1), E(v1), E(v0)], [A(v0), A(v1), B(v1), B(v0)]];
  };
  const teeth = () => Array.from({ length: NT }, (_, i) => tooth(JH * i / NT, JH * (i + 1) / NT));
  const plate = cuboid(-DEPTH, v0, 0, -TOOTH, v1, JH);
  switch (g.jaw) {
    case 'square': return { body: plate, parts: Array.from({ length: NT }, (_, i) => cuboid(-TOOTH, v0, JH * (i + 0.2) / NT, 0, v1, JH * (i + 0.75) / NT)) };
    case 'studs': {
      const nv = Math.max(1, Math.round((v1 - v0) / 0.24)), parts: Solid[] = [];
      for (let i = 0; i < NT; i++) for (let j = 0; j < nv; j++) { const a = v0 + (v1 - v0) * j / nv, c = v0 + (v1 - v0) * (j + 1) / nv; parts.push(pyramid(-TOOTH, a + 0.02, JH * i / NT + 0.02, c - 0.02, JH * (i + 1) / NT - 0.02)); }
      return { body: plate, parts };
    }
    case 'pads': return { body: cuboid(-DEPTH, v0, 0, -0.1, v1, JH), parts: [cuboid(-0.1, v0 + 0.04, 0.06, 0, v1 - 0.04, JH - 0.06)], rubber: true };
    case 'wedge': return { body: prism([[-DEPTH - 0.32, 0], [-TOOTH, 0], [-TOOTH, JH], [-TOOTH - 0.12, JH]], v0, v1), parts: teeth() };
    case 'comb': { const n = 3, w = (v1 - v0) / n; return { parts: Array.from({ length: n }, (_, i) => cuboid(-DEPTH, v0 + i * w + 0.05, 0, 0, v0 + (i + 1) * w - 0.05, JH * 1.05)) }; }
    default: return { body: plate, parts: teeth() };
  }
}

/** where a jaw is at a grip: turned theta about its hinge, and moved by [dx, dz] (dx out, away from what is held) */
function poseOf(g: G, grip: number): { theta: number; dx: number; dz: number } {
  const f = g.action === 'hinge' ? clamp01(grip) : Math.max(0, Math.min(g.action === 'rise' ? 1.2 : 1, grip));
  if (g.action === 'hinge') return { theta: (Math.PI / 2) * f, dx: 0, dz: 0 };
  if (g.action === 'rise') return { theta: Math.PI / 2, dx: 0, dz: -g.JH * (1 - f) };
  if (g.action === 'rise-close') return { theta: Math.PI / 2, dx: g.OUT * (1 - clamp01(f * 2 - 1)), dz: -g.JH * (1 - clamp01(f * 2)) };
  return { theta: Math.PI / 2, dx: g.OUT * (1 - f), dz: 0 };
}

/** keep the part of a face above the floor (z = 0), or below it */
function clipZ(f: Face, above: boolean): Face | null {
  const out: Face = [], inside = (p: V) => (above ? p[2] > 1e-7 : p[2] < -1e-7);
  for (let i = 0; i < f.length; i++) {
    const a = f[i], c = f[(i + 1) % f.length], ia = inside(a), ic = inside(c);
    if (ia) out.push(a);
    if (ia !== ic) out.push(add(a, mul(sub(c, a), a[2] / (a[2] - c[2]))));
  }
  return out.length >= 3 ? out : null;
}
const shade = (n: V) => { const a = n.map(Math.abs); return a[2] >= a[0] && a[2] >= a[1] ? 'top' : a[0] >= a[1] ? 'rgt' : 'lft'; };
const poly = (g: G, f: Face, cls: string, style?: string) => tag('polygon', { points: f.map(g.P).join(' '), class: cls, ...(style ? { style } : {}) });
/** the ring's bands: each stroked in its own fill, so that they meet with no seam, and every other one lighter; and the
 *  slots' pits, darker than the floor they are cut in, in either theme. Written on the parts themselves (a style), so a
 *  drawing with no holder carries none of it */
const lit = (l: string, alt: boolean) => alt ? `color-mix(in srgb,hsl(var(--h) var(--s) var(--l-${l})) 60%,white)` : `hsl(var(--h) var(--s) var(--l-${l}))`;
const bandStyle = (face: string, alt: boolean) => { const c = lit(face === 'top' ? 'top' : face === 'lft' ? 'left' : 'right', alt); return `fill:${c};stroke:${c}`; };
const pitStyle = (pc: number) => `fill:color-mix(in srgb,var(--pad-top) ${pc}%,black);stroke:none`;

/** a convex solid's faces that look at us (outward from its centre), clipped to one side of the floor; a face lying in the
 *  floor itself (a flat jaw's face, flush) is the floor's top: drawn with what is above */
function solid(g: G, faces: Solid, side?: 'above' | 'below'): string {
  const c = mean(faces.flat());
  let s = '';
  for (const f of faces) {
    let n = cross(sub(f[1], f[0]), sub(f[2], f[0]));
    if (Math.hypot(...n) < 1e-9) continue;
    if (dot(n, sub(mean(f), c)) < 0) n = mul(n, -1);
    if (dot(n, VIEW) <= 1e-6) continue;
    let q = side ? clipZ(f, side === 'above') : f;
    if (!q && side === 'above' && f.every(p => Math.abs(p[2]) < 1e-6)) q = f;
    if (q) s += poly(g, q, shade(n));
  }
  return s;
}

/** the frame a jaw is in at a grip: local (u, v, w) to the holder's local x, y, z, on one side (mirror: the near jaw) */
function frameOf(g: G, grip: number, mirror: boolean): (q: V) => V {
  const { theta, dx, dz } = poseOf(g, grip), AX: V = [-g.GAP - dx, g.JY, g.axle + dz];
  const U: V = [Math.sin(theta), 0, Math.cos(theta)], W: V = [-Math.cos(theta), 0, Math.sin(theta)];
  return q => { const p = add(add(AX, mul(U, q[0])), add([0, q[1], 0], mul(W, q[2]))); return mirror ? [g.CX - p[0], p[1], p[2]] : p; };
}
/** one half of a jaw at a grip, the part on one side of the floor: its plate and what stands on it, in the order they hide each other */
function jaw(g: G, grip: number, mirror: boolean, side: 'above' | 'below', which: 'back' | 'front' | 'whole'): string {
  const J = which === 'whole' ? jawHalf(g, 0, g.JD) : which === 'back' ? jawHalf(g, 0, g.YM - (g.RW / 2 + 0.05)) : jawHalf(g, g.YM + g.RW / 2 + 0.05, g.JD);
  const to = frameOf(g, grip, mirror), w = (faces: Solid) => faces.map(f => f.map(to));
  // the parts are on the face towards what is held: in front of the plate when that face looks at us
  const front = dot(sub(to([1, 0, 0]), to([0, 0, 0])), VIEW) > 0, depth = (fs: Solid) => dot(mean(fs.flat()), VIEW);
  const ps = J.parts.map(w).sort((a, c) => depth(a) - depth(c)).map(t => solid(g, t, side)).join('');
  const parts = ps && (J.rubber ? tag('g', { class: 'blk k-gate' }, ps) : ps);
  if (!J.body) return parts;
  const body = solid(g, w(J.body), side);
  return front ? body + parts : parts + body;
}

/** the arm: a thick segment of a ring, centred on the axle, in the gap in the middle of the jaw, turning with it. It runs
 *  from its leading end (at the jaw's angle) back round under the floor, and grows at that hidden tail from its released
 *  length to its clamped one as the jaw rises. Bands of alternating tint, counted from the leading end, turn with it. */
function ring(g: G, grip: number, mirror: boolean, side: 'above' | 'below'): string {
  const { theta: lead } = poseOf(g, grip), Hw = g.RW / 2, STEP = 12.5 * DEG, AX: V = [-g.GAP, g.JY, g.axle];
  const span = (g.span0 + (g.span1 - g.span0) * clamp01(lead / (Math.PI / 2))) * DEG;
  const m = (p: V): V => (mirror ? [g.CX - p[0], p[1], p[2]] : p);
  const at = (phi: number, r: number, dy: number) => m(add(AX, add([0, g.YM + dy, 0], mul([-Math.cos(phi), 0, Math.sin(phi)], r))));
  const hinge = m(AX), radial = (p: V): V => [p[0] - hinge[0], 0, p[2] - hinge[2]];
  const n = Math.max(1, Math.ceil(span / STEP - 1e-6)), psi = (i: number) => Math.max(lead - span, lead - (n - i) * STEP);
  const keep = (q: V) => (side === 'above' ? q[2] > 1e-7 : q[2] < -1e-7);
  const face = (f: Face, nv: V | undefined, cls: string, alt: boolean, flush = false) => {
    if (nv && dot(nv, VIEW) <= 1e-6) return '';
    let q = clipZ(f, side === 'above');
    if (!q && flush && side === 'above' && f.every(p => Math.abs(p[2]) < 1e-6)) q = f;
    if (!q) return '';
    return poly(g, q, cls, cls.includes(' band') ? bandStyle(cls.split(' ')[0], alt) : undefined);
  };
  // an edge, only where it is on this side of the floor
  const edge = (pts: V[]) => {
    let out = '', run: V[] = [];
    const flush = () => { if (run.length > 1) out += tag('polyline', { points: run.map(g.P).join(' '), class: 'det' }); run = []; };
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[i + 1];
      if (keep(a)) run.push(a);
      if (c && keep(a) !== keep(c)) { run.push(add(a, mul(sub(c, a), a[2] / (a[2] - c[2])))); if (keep(a)) flush(); }
    }
    flush();
    return out;
  };
  let inner = '', outer = '', sides = '';
  for (let i = 0; i < n; i++) {
    const p0 = psi(i), p1 = psi(i + 1), alt = (n - 1 - i) % 2 === 1;
    const fi = [at(p0, g.r0, -Hw), at(p1, g.r0, -Hw), at(p1, g.r0, Hw), at(p0, g.r0, Hw)];
    const fo = [at(p0, g.r1, -Hw), at(p1, g.r1, -Hw), at(p1, g.r1, Hw), at(p0, g.r1, Hw)];
    const fs = [at(p0, g.r0, Hw), at(p0, g.r1, Hw), at(p1, g.r1, Hw), at(p1, g.r0, Hw)];
    const ni = mul(radial(mean(fi)), -1), no = radial(mean(fo));
    // a band is stroked in its own fill, so that bands meet with no seam; the outline is drawn over them
    const band = (c: string) => `${c} band`;
    if (g.r0 > 0) inner += face(fi, ni, band(shade(ni)), alt);
    outer += face(fo, no, band(shade(no)), alt);
    sides += face(fs, [0, 1, 0], band('lft'), alt);
  }
  const cap = (phi: number) => [at(phi, g.r0, -Hw), at(phi, g.r1, -Hw), at(phi, g.r1, Hw), at(phi, g.r0, Hw)];
  const mid = (g.r0 + g.r1) / 2, tan = (phi: number) => sub(at(phi + 1e-3, mid, 0), at(phi, mid, 0));
  const tn = mul(tan(psi(0)), -1), ln = tan(lead);
  const caps = face(cap(psi(0)), tn, shade(tn), false) + face(cap(lead), ln, shade(ln), false, true);
  const arc = (r: number) => Array.from({ length: n + 1 }, (_, i) => at(psi(i), r, Hw));
  const end = (phi: number) => [at(phi, g.r0, Hw), at(phi, g.r1, Hw)];
  const s = inner + caps + outer + sides + edge(arc(g.r1)) + (g.r0 > 0 ? edge(arc(g.r0)) : '') + edge(end(psi(0))) + edge(end(lead));
  return s && tag('g', { class: 'blk k-key' }, s);
}

/** the axle along a hinged jaw's edge: a thin square bar, a little longer than the jaw */
function axleBar(g: G, mirror: boolean): string {
  const r = 0.04, x = mirror ? g.CX + g.GAP : -g.GAP;
  return solid(g, cuboid(x - r, g.JY - 0.12, g.axle - r, x + r, g.JY + g.JD + 0.12, g.axle + r));
}

/** what shows of one side below the floor, through its slot: the pit, and the jaw (and its ring) under the floor */
function slotSide(g: G, grip: number, mirror: boolean, clipId: string): string {
  if (g.slotD <= 0) return '';
  const m = (p: V): V => (mirror ? [g.CX - p[0], p[1], p[2]] : p);
  const x0 = g.slotX0, x1 = -g.GAP + 0.02, y0 = g.JY - 0.03, y1 = g.JY + g.JD + 0.03, z = -g.slotD;
  const open = ([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]] as V[]).map(m);
  const floor = ([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]] as V[]).map(m);
  // the far walls, seen from above: the one at low y, and the one at the far end (on the near side, the end by the axle)
  const xf = mirror ? g.CX - x1 : x0, xa = Math.min(m([x0, 0, 0])[0], m([x1, 0, 0])[0]), xb = Math.max(m([x0, 0, 0])[0], m([x1, 0, 0])[0]);
  const wallY: Face = [[xa, y0, 0], [xb, y0, 0], [xb, y0, z], [xa, y0, z]], wallX: Face = [[xf, y0, 0], [xf, y1, 0], [xf, y1, z], [xf, y0, z]];
  // darker than the floor it is cut in, in either theme (pitStyle)
  const pit = poly(g, open, 'slot', pitStyle(16)) + poly(g, floor, 'slot', pitStyle(26)) + poly(g, wallY, 'slot', pitStyle(38)) + poly(g, wallX, 'slot', pitStyle(38));
  const hinged = g.action === 'hinge';
  const under = hinged ? jaw(g, grip, mirror, 'below', 'back') + ring(g, grip, mirror, 'below') + jaw(g, grip, mirror, 'below', 'front') : jaw(g, grip, mirror, 'below', 'whole');
  return tag('clipPath', { id: clipId }, tag('polygon', { points: open.map(g.P).join(' ') })) + tag('g', { 'clip-path': `url(#${clipId})` }, pit + tag('g', { class: 'blk k-grey' }, under));
}

/** a jaw's set above the floor: its back half, the ring turning through the gap, its front half (or the whole jaw) */
function jawSet(g: G, grip: number, mirror: boolean): string {
  if (g.action !== 'hinge') return tag('g', { class: 'blk k-grey' }, jaw(g, grip, mirror, 'above', 'whole'));
  // the far jaw's axle is on its near side (towards what is held), drawn after it; the near jaw's on its far side, before it
  const set = tag('g', { class: 'blk k-grey' }, jaw(g, grip, mirror, 'above', 'back')) + ring(g, grip, mirror, 'above') + tag('g', { class: 'blk k-grey' }, jaw(g, grip, mirror, 'above', 'front'));
  const bar = tag('g', { class: 'blk k-grey' }, axleBar(g, mirror));
  return mirror ? bar + set : set + bar;
}

/** the rows on a frame's face: a thin rule, and a bar with a line of words and a light in it (in the face's own pixels) */
export function frameRows(w: number, h: number): string {
  const bar = Math.max(9, h * 0.17), y1 = h - 3 - bar, y0 = y1 - 4, r = (v: number) => Math.round(v * 10) / 10;
  return tag('rect', { class: 'm', x: 3, y: r(y0), width: r(w - 6), height: 1.6 }) + tag('rect', { class: 'bar', x: 3, y: r(y1), width: r(w - 6), height: r(bar) })
    + tag('line', { class: 'ln', x1: r(w * 0.12), y1: r(y1 + bar / 2), x2: r(w * 0.6), y2: r(y1 + bar / 2) })
    + tag('rect', { class: 'w', x: r(w - 12), y: r(y1 + bar / 2 - 2), width: 4, height: 4, rx: 2 });
}

/** the holder's parts at a grip */
export function holderParts(s: PoseSpec, grip: number): PosedPart[] {
  const g = geometry(s), b = s.box, clip = (side: string) => `${s.scene}-${s.id}-slot-${side}`.replace(/[^\w-]/g, '_');
  const top: Face = [[b.x0, b.y0, b.z1], [b.x1, b.y0, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]];
  const at = (p: number[]) => pt(iso(p[0], p[1], p[2]));
  const wq = (f: number[][], cls: string) => tag('polygon', { points: f.map(at).join(' '), class: cls });
  const platform = wq([[b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]], 'lft') + wq([[b.x1, b.y0, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1], [b.x1, b.y0, b.z1]], 'rgt') + wq(top, 'top');
  const parts: PosedPart[] = [{ part: 'block', layer: 'base', box: b, cls: `blk k-${s.role}`, svg: platform + slotSide(g, grip, false, clip('a')) + slotSide(g, grip, true, clip('b')) }];
  const y0 = g.JY - 0.15, y1 = g.JY + g.JD + 0.15;
  parts.push({ part: 'jaw-1', layer: 'blocks', box: g.world(-g.reach, y0, 0, -0.001, y1, g.up), cls: 'holder-jaw', svg: jawSet(g, grip, false) });
  parts.push({ part: 'jaw-2', layer: 'blocks', box: g.world(g.CX + 0.001, y0, 0, g.CX + g.reach, y1, g.up), cls: 'holder-jaw', svg: jawSet(g, grip, true) });
  if (g.frame !== 'none') {
    // flush on the held thing's front face; its box runs past the near jaw so that it is drawn over it
    const F = g.world(0, g.CY + 0.02, 0, g.CX, g.CY + 0.14, g.CZ), pane = solid(g, cuboid(0, g.CY + 0.02, 0, g.CX, g.CY + 0.14, g.CZ));
    const f = faceFrame(F, 'left');
    const rows = g.frame === 'rows' ? tag('g', { class: 'scr', transform: matStr(f.m) }, frameRows(f.w, f.h)) : '';
    parts.push({ part: 'frame', layer: 'blocks', box: { ...F, x1: F.x1 + g.reach }, cls: `blk k-term wall`, svg: pane + rows });
  }
  return parts;
}

/** what a holder's options say, checked: each fault by its path under `holder` */
export function holderFaults(o: unknown): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [], say = (path: string, message: string) => { out.push({ path, message }); };
  const map = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  const keys = (v: Record<string, unknown>, at: string, all: string[]) => { for (const k of Object.keys(v)) if (!all.includes(k)) say(`${at}/${k}`, `"${k}" isn't one of ${all.join(', ')}`); };
  const n = (v: unknown, at: string, lo: number, hi: number) => { if (v !== undefined && !(typeof v === 'number' && v >= lo && v <= hi)) say(at, `${JSON.stringify(v)} isn't a number from ${lo} to ${hi}`); };
  const one = (v: unknown, at: string, all: readonly string[]) => { if (v !== undefined && !all.includes(v as string)) say(at, `${JSON.stringify(v)} isn't one of ${all.join(', ')}`); };
  if (o === undefined) return out;
  if (!map(o)) return [{ path: '', message: 'a holder\'s options are a map: grip, jaw, action, ring, axle, frame, holds' }];
  keys(o, '', ['grip', 'jaw', 'action', 'ring', 'axle', 'frame', 'holds']);
  n(o.grip, '/grip', 0, 1); n(o.axle, '/axle', -1, 1);
  one(o.jaw, '/jaw', HOLDER_JAWS); one(o.action, '/action', HOLDER_ACTIONS); one(o.frame, '/frame', HOLDER_FRAMES);
  if (o.holds !== undefined && typeof o.holds !== 'string') say('/holds', 'the id of a node in it');
  if (o.ring !== undefined) {
    if (!map(o.ring)) say('/ring', 'a map: inner, outer, released, clamped');
    else { keys(o.ring, '/ring', ['inner', 'outer', 'released', 'clamped']); n(o.ring.inner, '/ring/inner', 0, 4); n(o.ring.outer, '/ring/outer', 0.3, 4); n(o.ring.released, '/ring/released', 10, 360); n(o.ring.clamped, '/ring/clamped', 10, 360); }
  }
  return out;
}

// ---------- marks: jaw teeth on a block, a vice screw, a frame's rows ----------

/** a jaw's teeth painted on a block (jaw-STYLE-a: behind what it holds, its gripping side +x; -b: in front, its gripping
 *  side -x, of which only what rises above its top shows) */
function jawMark(style: string, side: 'a' | 'b') {
  return (k: Kernel, b: Box): string => {
    const s = side === 'a' ? 1 : -1, xi = side === 'a' ? b.x1 : b.x0, xo = side === 'a' ? b.x0 : b.x1, z1 = b.z1, y0 = b.y0, y1 = b.y1, D = y1 - y0;
    let out = '';
    if (style === 'serrated') {
      const n = 9, st = D / n, t = 0.22;
      for (let i = 0; i < n; i++) {
        const ya = y0 + i * st, yb = ya + st;
        out += k.poly([[xi, ya, z1], [xi, yb, z1], [xi + s * t, (ya + yb) / 2, z1]], 'lft');
        if (side === 'a') out += k.poly([[xi, ya, z1], [xi + s * t, (ya + yb) / 2, z1], [xi + s * t, (ya + yb) / 2, b.z0 + 0.05], [xi, ya, b.z0 + 0.05]], 'rgt');
      }
    } else if (style === 'blocks') {
      const n = 5, st = D / n;
      for (let i = 0; i < n; i++) { const ya = y0 + i * st + st * 0.18; out += k.blockFaces({ x0: side === 'a' ? xi - 0.2 : xi, x1: side === 'a' ? xi : xi + 0.2, y0: ya, y1: ya + st * 0.64, z0: z1, z1: z1 + 0.22 }); }
    } else if (style === 'knurl') {
      const w = Math.abs(xi - xo), n = 8, st = D / n, c = (y: number) => Math.max(y0, Math.min(y1, y));
      for (let i = -2; i <= n + 2; i++) { const ya = y0 + i * st; out += k.line3([xo, c(ya), z1 + 0.004], [xi, c(ya + w * 1.2), z1 + 0.004], 'det') + k.line3([xo, c(ya), z1 + 0.004], [xi, c(ya - w * 1.2), z1 + 0.004], 'det'); }
    } else if (style === 'claws') {
      const top = z1 + 0.8;
      for (const f of [0.2, 0.5, 0.8]) {
        const y = y0 + D * f, xm = xi + s * 0.12, xh = xi + s * 0.55;
        out += k.line3([xi, y, z1], [xm, y, top], 'det') + k.line3([xm, y, top], [xh, y, top], 'det') + k.line3([xh, y, top], [xh, y, top - 0.22], 'det');
      }
    } else if (style === 'pads') {
      const xp = xi - s * 0.02, t = 0.16;
      let p = k.poly([[xp, y0 + 0.08, z1 + 0.004], [xp, y1 - 0.08, z1 + 0.004], [xp - s * t, y1 - 0.08, z1 + 0.004], [xp - s * t, y0 + 0.08, z1 + 0.004]], 'top');
      if (side === 'a') p += k.poly([[xi + 0.03, y0 + 0.08, b.z0 + 0.1], [xi + 0.03, y1 - 0.08, b.z0 + 0.1], [xi + 0.03, y1 - 0.08, z1], [xi + 0.03, y0 + 0.08, z1]], 'rgt');
      out += tag('g', { class: 'blk k-gate' }, p);
    } else if (style === 'grooves') {
      for (let i = 1; i < 6; i++) { const y = y0 + D * i / 6; out += k.line3([xo, y, z1 + 0.004], [xi, y, z1 + 0.004], 'det'); if (side === 'a') out += k.line3([xi + 0.004, y, z1], [xi + 0.004, y, b.z0 + 0.08], 'det'); }
    }
    return out;
  };
}
/** a vice's screw out of a block's +x face, with a cross handle, and a line across its top */
function viceScrew(k: Kernel, b: Box): string {
  const zc = (b.z0 + b.z1) / 2, yc = (b.y0 + b.y1) / 2, x2 = b.x1 + 1.1, r = 0.06;
  return k.blockFaces({ x0: b.x1, x1: x2, y0: yc - r, y1: yc + r, z0: zc - r, z1: zc + r }) + k.blockFaces({ x0: x2 - r, x1: x2 + r, y0: yc - 0.7, y1: yc + 0.7, z0: zc - r, z1: zc + r })
    + k.line3([b.x0 + 0.08, b.y0 + 0.2, b.z1 + 0.005], [b.x0 + 0.08, b.y1 - 0.2, b.z1 + 0.005], 'det');
}
/** the jaw marks' styles, by name */
export const JAW_MARKS = ['serrated', 'blocks', 'knurl', 'claws', 'pads', 'grooves'] as const;
const icons: Record<string, (k: Kernel, b: Box) => string> = { 'vice-screw': viceScrew, 'frame-rows': (k, b) => k.onFace(b, 'left', frameRows, 'scr') };
for (const st of JAW_MARKS) for (const sd of ['a', 'b'] as const) icons[`jaw-${st}-${sd}`] = jawMark(st, sd);

// ---------- installed: the poser, how a self-contained drawing's parts are painted, the marks ----------

/** what installing the holder registers it with: the registries of the bundle it is drawn in (and, for a self-contained
 *  drawing, its stylesheet reader), given, so that a part loaded on its own (isometric-holder.js) uses its page's */
export interface HolderHost {
  registerPoser(name: string, poser: Poser, paint?: PoseStyler): void;
  registerMarks(marks: { icons?: Record<string, IconPainter>; faces?: Record<string, FacePainter> }): void;
  resolveSvg?(svg: string, o: ResolveOptions): string;
  paintMono?(svg: string, look: MonoLook, id: string): string;
}
/** the holder's poser */
export const HOLDER_POSER: Poser = { draw: holderParts, still: o => clamp01(num(o.grip, 0)), check: holderFaults };
/** registers the holder's poser and its marks with a host */
export function installHolder(h: HolderHost): void {
  // a part's inside in a self-contained drawing: resolved as the whole drawing was, in its layer (and in black and white)
  const paint: PoseStyler | undefined = h.resolveSvg && ((inside, st: PoseStyle, where) => {
    const attr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    let svg = h.resolveSvg!(`<svg xmlns="http://www.w3.org/2000/svg"><g class="g-${where.layer}"><g data-item="${attr(where.id)}" data-part="${attr(where.part)}">${inside}</g></g></svg>`, st as ResolveOptions);
    if (st.mono && h.paintMono) svg = h.paintMono(svg, st.mono as MonoLook, where.scene);
    const i = svg.indexOf('data-part='), a = svg.indexOf('>', i) + 1, z = svg.lastIndexOf('</g></g></svg>');
    return a > 0 && z > a ? svg.slice(a, z) : inside;
  });
  h.registerPoser('holder', HOLDER_POSER, paint);
  h.registerMarks({ icons, faces: { 'frame-rows': frameRows } });
}
