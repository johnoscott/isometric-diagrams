// (0.42.0) A member drawn as an agent: a body (sphere, cone, dome or a geodesic sphere, in the host's colour) floating over
// its plinth with a soft contact shadow, eyes that say its state, a headset with its chat light, a screen behind it on the
// plinth that shows its conversation (blank unless it needs to say something; working as scrolling lines), and a mark (the
// host's, registered; or the engine's plain one) drawn on the floor under it or on its screen. It faces its screen; one that
// needs a person, or is down, turns to the viewer. Only its eyes and headset turn (and a geodesic body's facets): the body is
// round about its vertical axis.
//
// Pure string work: no DOM. Coordinates are the plinth's: its corner at the origin, its top at z = 0, 3.6 × 3.2 grid units,
// the engine's isometric projection (34 px a unit). The engine names no program: shapes, colours and marks are the host's.

import { agentMarksOf, type AgentMark } from './agent-marks.ts';
import { iso } from '../../iso-core/kernel.ts';
import type { AgentShape, AgentsOptions, Eyes } from './model.ts';

const S = 34, C = Math.cos(Math.PI / 6), D2R = Math.PI / 180;
const isoP = (x: number, y: number, z: number): [number, number] => [(x - y) * C, (x + y) * 0.5 - z];
const f1 = (n: number) => n.toFixed(1), f2 = (n: number) => n.toFixed(2);
const P = (...ps: [number, number, number][]) => ps.map(p => iso(...p).map(f1).join(',')).join(' ');

/** the plinth an agent stands on (grid units), and its foot on it: across the middle, midway between the screen and the front */
export const AGENT_PLINTH: [number, number] = [3.6, 3.2];
export const AGENT_FOOT: [number, number] = [1.8, 1.7];
const SCREEN = { x: 0.1, y: 0.2, w: 3.4, h: 2.0, z: 0.04 };
const RC = 34, RS = RC * 1.2247;   // the body's radius (px) and its outline's on the page
/** yaw (degrees) for each facing; an agent that needs a person, or is down, faces the viewer */
/** (0.49.0) away: squarely at its screen (the screen along the plinth's back edge), so a floor's members all face one way; and
 *  a lead (a floor's manager, the stack's own) faces its team, toward the front */
export const AGENT_YAW = { toward: 0, turned: -30, away: -118, team: 62 } as const;
const ATTEND: readonly Eyes[] = ['needs-you', 'down'];
export const AGENT_DEFAULTS = { facing: 'away', mark: 'floor', headset: 'normal', band: 1, working: 'screen', size: 1.25, float: 1.25 } as const;
const A_FACE = 28 * D2R;   // the face's angle round the axis when facing the viewer

// ---- colours: the theme's (light or dark), each a CSS custom property a host may set ----
type Ink = { hs: string; hs2: string; cush: string; scr: string; frame: string; line: string; shadow: string; body: string; ink: string };
const INKS: Record<'light' | 'dark', Ink> = {
  light: { hs: '#2b2f3a', hs2: '#454b5a', cush: '#5a6172', scr: '#f7f8fb', frame: '#b9c0cd', line: '#8a93a6', shadow: 'rgba(20,24,40,.32)', body: '#d5d9e2', ink: '#16171b' },
  dark: { hs: '#d7dbe4', hs2: '#aeb4c0', cush: '#8f96a5', scr: '#1f2430', frame: '#0b0d12', line: '#a9b3c8', shadow: 'rgba(0,0,0,.6)', body: '#c9ced8', ink: '#eceae3' },
};
const v = (name: string, fallback: string) => `var(--stack-agent-${name},${fallback})`;
const LINK_COLOUR = { connected: '#2fbf71', connecting: '#f0a830', disconnected: '#e5484d' } as const;
const CHAT_COLOUR = { quiet: '#7d8699', new: '#3b6fe0', asked: '#d98a00', attached: '#22a06b' } as const;
const AMBER = '#f0a020', RED = '#e5484d', OUTLINE = '#16171b';

// ---- marks: the host's, by name (each in a 24 × 24 box), a dark-mode variant if it needs one; else the engine's plain one ----
const MARKS = new Map<string, { light: string; dark?: string }>();
/** Marks agents may show (a member's agent.mark), by name: SVG markup drawn in a 24 × 24 box (what goes inside an icon's
 *  <svg viewBox="0 0 24 24">, not the <svg>), and, where its inks need it, a variant for dark mode in the same form. A name
 *  registered again is replaced. The engine ships none but its plain mark. */
export function registerAgentMarks(marks: Record<string, AgentMark>): void {
  // (0.45.0) checked first: inner markup for a 24 × 24 box, never a whole <svg> (agent-marks.ts); one wrong, none registered
  for (const [k, m] of Object.entries(agentMarksOf(marks))) MARKS.set(k, m);
}
/** the engine's plain mark: a ring and a dot, in the theme's ink */
const PLAIN = (ink: string) => `<circle cx="12" cy="12" r="8.5" fill="none" stroke="${ink}" stroke-width="2.4"/><circle cx="12" cy="12" r="3" fill="${ink}"/>`;
const markSvg = (name: string | undefined, mode: 'light' | 'dark', ink: string) => { const m = name ? MARKS.get(name) : undefined; return m ? (mode === 'dark' ? m.dark ?? m.light : m.light) : PLAIN(ink); };
/** a mark's ids made unique for one use (a mark may hold gradients, masks, filters) */
const uniq = (svg: string, tag: string) => svg.replace(/\bid="([^"]+)"/g, `id="$1-${tag}"`).replace(/url\(#([^)]+)\)/g, `url(#$1-${tag})`).replace(/href="#([^"]+)"/g, `href="#$1-${tag}"`);

// ---- colour helpers ----
const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lum = (h: string) => rgb(h).map(x => x / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
const hex = (n: number[]) => '#' + n.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
const shade = (c: string, k: number) => hex(rgb(c).map(x => (k > 0 ? x + (255 - x) * k : x * (1 + k))));

// ---- the turn: a feature drawn facing the viewer, placed on a cylinder round the vertical axis at its angle + the yaw ----
const front = (a: number) => Math.cos(a - Math.PI / 4);
const fade = (a: number) => Math.max(0, Math.min(1, front(a) / 0.28));
const tan = (a: number): [number, number] => [(Math.sin(a) + Math.cos(a)) * C, (Math.sin(a) - Math.cos(a)) * 0.5];
function decal(svg: string, a: number, a0: number, x: number, y: number): string {
  const al = fade(a); if (al <= 0.01) return '';
  const t = tan(a), t0 = tan(a0);
  return `<g transform="translate(${f2(x)} ${f2(y)}) matrix(${(t[0] / t0[0]).toFixed(4)} ${((t[1] - t0[1]) / t0[0]).toFixed(4)} 0 1 0 0)" opacity="${al.toFixed(3)}" data-feat="face">${svg}</g>`;
}
function feature(svg: string, dx: number, dy: number, r: number, yaw: number): string {
  const k = Math.max(-0.97, Math.min(0.97, dx / (r * C * Math.SQRT2))), a0 = Math.acos(k) - Math.PI / 4, z0 = (r * (Math.cos(a0) + Math.sin(a0))) / 2 - dy;
  const a = a0 + yaw, x = r * (Math.cos(a) - Math.sin(a)) * C, y = (r * (Math.cos(a) + Math.sin(a))) / 2 - z0;
  return decal(svg, a, a0, x, y);
}

// ---- the eyes: one language for every body. n: the near eye's centre, f: the far eye's; h: the near eye's height ----
function eyeShapes(st: Eyes, nx: number, ny: number, fx: number, fy: number, h: number, col: string): string {
  const w = h * 0.48;
  const cap = (x: number, y: number, ww: number, hh: number, rot = -24) => `<rect x="${f2(x - ww / 2)}" y="${f2(y - hh / 2)}" width="${f2(ww)}" height="${f2(hh)}" rx="${f2(Math.min(ww, hh) / 2)}" fill="${col}" transform="rotate(${rot} ${f2(x)} ${f2(y)})"/>`;
  const line = (x: number, y: number, l: number, rot = 0, sw = h * 0.22) => `<line x1="${f2(x - l / 2)}" y1="${f2(y)}" x2="${f2(x + l / 2)}" y2="${f2(y)}" stroke="${col}" stroke-width="${f2(sw)}" stroke-linecap="round" transform="rotate(${rot} ${f2(x)} ${f2(y)})"/>`;
  const both = (f: (x: number, y: number, k: number) => string) => f(nx, ny, 1) + f(fx, fy, 0.8);
  const word = (t: string, x: number, y: number, size: number) => `<text x="${f1(x)}" y="${f1(y)}" font-size="${f1(size)}" font-weight="800" font-family="Inter,system-ui,sans-serif" fill="${col}"${t === '?' ? ' text-anchor="middle"' : ''}>${t}</text>`;
  switch (st) {
    case 'working': return both((x, y, k) => cap(x, y, w * k, h * 0.72 * k) + line(x - 0.05 * h, y - h * 0.55 * k, w * 1.4 * k, -10, h * 0.1));
    case 'idle': return both((x, y, k) => cap(x, y + h * 0.18 * k, w * k, h * 0.45 * k));
    case 'needs-you': return both((x, y, k) => `<circle cx="${f2(x - h * 0.05)}" cy="${f2(y)}" r="${f2(h * 0.42 * k)}" fill="${col}"/><circle cx="${f2(x - h * 0.15 * k)}" cy="${f2(y - h * 0.14 * k)}" r="${f2(h * 0.15 * k)}" fill="#fff"/>`);
    case 'asleep': return both((x, y, k) => `<path d="M${f2(x - w * k)} ${f2(y)}q${f2(w * k)} ${f2(h * 0.35 * k)} ${f2(2 * w * k)} 0" fill="none" stroke="${col}" stroke-width="${f2(h * 0.2)}" stroke-linecap="round"/>`) + word('z', fx + h * 0.7, fy - h * 0.6, h * 0.9);
    case 'starting': return both((x, y, k) => cap(x, y + h * 0.28 * k, w * 1.1 * k, h * 0.2 * k, -12));
    case 'stopped': return both((x, y, k) => line(x, y + h * 0.15 * k, w * 1.5 * k));
    case 'down': return both((x, y, k) => { const d = h * 0.32 * k; return `<path d="M${f2(x - d)} ${f2(y - d)}l${f2(2 * d)} ${f2(2 * d)}m0 ${f2(-2 * d)}l${f2(-2 * d)} ${f2(2 * d)}" stroke="${col}" stroke-width="${f2(h * 0.22)}" stroke-linecap="round"/>`; });
    case 'unknown': return both((x, y, k) => `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(h * 0.15 * k)}" fill="${col}"/>`) + word('?', (nx + fx) / 2, Math.min(ny, fy) - h * 0.55, h * 0.95);
    case 'drift': return cap(nx, ny, w, h) + cap(fx - h * 0.2, fy + h * 0.45, w * 0.8, h * 0.8, 20);
  }
  return '';
}
/** needs-you wide and amber, down a red ✕: both outlined, so they read on any body */
function eyesOf(st: Eyes, nx: number, ny: number, fx: number, fy: number, h: number, col: string): string {
  if (st === 'needs-you') return eyeShapes(st, nx, ny, fx, fy, h * 1.12, AMBER).replace(new RegExp(`fill="${AMBER}"`, 'g'), `fill="${AMBER}" stroke="${OUTLINE}" stroke-width="${f2(h * 0.09)}"`);
  if (st === 'down') return eyeShapes(st, nx, ny, fx, fy, h, OUTLINE).replace(/stroke-width="([\d.]+)"/g, (_m, w) => `stroke-width="${f2(Number(w) * 1.7)}"`) + eyeShapes(st, nx, ny, fx, fy, h, RED);
  return eyeShapes(st, nx, ny, fx, fy, h, col);
}

// ---- the bodies: each its outline (still), where its face is and where its head is (for the headset) ----
interface Body { svg: string; face: [number, number, number, number]; head: [number, number, number]; eye: string }
function geodesic(base: string, yaw: number): string {
  const t = (1 + Math.sqrt(5)) / 2;
  const V: number[][] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(p => { const l = Math.hypot(...p); return p.map(x => x / l); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mid = new Map<string, number>(), m = (a: number, b: number) => { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!mid.has(k)) { const p = V[a].map((x, i) => x + V[b][i]), l = Math.hypot(...p); V.push(p.map(x => x / l)); mid.set(k, V.length - 1); } return mid.get(k)!; };
  F = F.flatMap(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  // (an icosphere split once, z up, turned by the yaw: its facets turn with the head)
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const P3 = V.map(([x, y, z]) => [(x * cy - z * sy) * RC, (x * sy + z * cy) * RC, y * RC] as [number, number, number]);
  const L = [-0.35, 0.25, 0.9], ln = Math.hypot(...L);
  return F.map(f => { const p = f.map(i => P3[i]), c = [0, 1, 2].map(k => (p[0][k] + p[1][k] + p[2][k]) / 3), nl = Math.hypot(...c), n = c.map(x => x / nl); return { p, depth: c[0] + c[1] + c[2], vis: n[0] + n[1] + n[2], lit: (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / ln }; })
    .filter(x => x.vis > 0).sort((a, b) => a.depth - b.depth)
    .map(x => `<polygon points="${x.p.map(q => isoP(...q).map(f1).join(',')).join(' ')}" fill="${shade(base, -0.28 + 0.5 * Math.max(0, x.lit + 0.25))}" stroke="${shade(base, -0.4)}" stroke-width=".5" stroke-linejoin="round"/>`).join('');
}
function body(shape: AgentShape, hue: string, yaw: number, id: (k: string) => string): Body {
  const dark = lum(hue) < 0.2, eye = dark ? '#f1efe8' : '#0b0b0d', g = id('b'), edge = dark ? '#0e0d0a' : shade(hue, -0.45);
  const grad = (cx = 0.36, cy = 0.3) => `<radialGradient id="${g}" cx="${cx}" cy="${cy}" r=".8"><stop offset="0" stop-color="${shade(hue, dark ? 0.25 : 0.6)}"/><stop offset=".62" stop-color="${hue}"/><stop offset="1" stop-color="${shade(hue, -0.25)}"/></radialGradient>`;
  if (shape === 'sphere') return { svg: `${grad()}<circle cx="0" cy="${-RC}" r="${f1(RS)}" fill="url(#${g})" stroke="${edge}" stroke-width=".8"/>`, face: [0, -RC, RS / 0.92, RS * 0.75], head: [0, -RC, RS * 1.02], eye };
  if (shape === 'geodesic') return { svg: `<g transform="translate(0 ${-RC})">${geodesic(hue, yaw)}</g>`, face: [0, -RC, RS / 0.92, RS * 0.75], head: [0, -RC, RS * 1.02], eye };
  // the dome and the cone sit with their base at the sphere's middle, so the gap under them shows the floor's mark too
  if (shape === 'dome') {
    const r = RS * 1.12, ry = r * 0.577, b0 = -RC;
    return { svg: `${grad(0.38, 0.25)}<path d="M${f1(-r)} ${b0}A${f1(r)} ${f1(r)} 0 0 1 ${f1(r)} ${b0}A${f1(r)} ${f1(ry)} 0 0 1 ${f1(-r)} ${b0}Z" fill="url(#${g})" stroke="${edge}" stroke-width=".8"/>`, face: [0, b0 - r * 0.48, (r / 0.92) * 0.86, r * 0.72], head: [0, b0 - r * 0.25, r * 0.96], eye };
  }
  const rx = RS * 0.95, ry = rx * 0.577, b0 = -RC * 0.85, top = b0 - RC * 1.65, lg = id('l');
  return { svg: `<linearGradient id="${lg}" x1="0" x2="1"><stop offset="0" stop-color="${shade(hue, dark ? 0.2 : 0.45)}"/><stop offset=".55" stop-color="${hue}"/><stop offset="1" stop-color="${shade(hue, -0.3)}"/></linearGradient><path d="M0 ${f1(top)}L${f1(-rx)} ${f1(b0)}A${f1(rx)} ${f1(ry)} 0 0 0 ${f1(rx)} ${f1(b0)}Z" fill="url(#${lg})" stroke="${edge}" stroke-width=".8" stroke-linejoin="round"/>`, face: [0, b0 - RC * 0.45, (RS * 0.8) / 0.92, RS * 0.6], head: [0, b0 - RC * 0.95, RS * 0.58], eye };
}
function face(b: Body, st: Eyes, yaw: number): string {
  const [cx, cy, R, rr] = b.face, n = [R * 0.02, -R * 0.22], f = [R * 0.56, -R * 0.38], mx = (n[0] + f[0]) / 2, my = (n[1] + f[1]) / 2;
  const svg = `<g class="st-eyes st-eyes-${st}">${eyesOf(st, n[0] - mx, n[1] - my, f[0] - mx, f[1] - my, R * 0.64, b.eye)}</g>`;
  return `<g transform="translate(${f1(cx)} ${f1(cy)})">${feature(svg, mx, my, rr, yaw)}</g>`;
}

// ---- the headset: a rigid part of the head (it turns with it). normal: band, a cup each side (the light on the near one), the
// boom; boom: a small earpiece with the light, and the boom. band 0.2–1: the band slimmer and lower ----
// (0.49.0) side: the boom's, 1 (a member's) or -1 (a lead's, on the other side of its head)
function headset(cx: number, cy: number, r: number, link: keyof typeof LINK_COLOUR, yaw: number, mode: 'normal' | 'boom', band: number, ink: Ink, side: 1 | -1 = 1): { back: string; front: string } {
  const af = A_FACE + yaw, e = [Math.cos(af + Math.PI / 2), Math.sin(af + Math.PI / 2)], fw = [Math.cos(af), Math.sin(af)], bw0 = Math.max(3, r * 0.2);
  const at = (x: number, y: number, z: number): [number, number] => { const q = isoP(x, y, z); return [cx + q[0], cy + q[1]]; }, vis = (x: number, y: number) => x + y >= 0;
  const back: string[] = [], fr: string[] = [], rb = r * 0.96, bw = bw0 * (0.3 + 0.7 * band), arch = r * (0.9 + 0.12 * band);
  const HS = v('headset', ink.hs), HS2 = v('headset-edge', ink.hs2), CUSH = v('headset-cushion', ink.cush);
  if (mode === 'normal') {
    const pts = Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * Math.PI; return [e[0] * rb * Math.cos(t), e[1] * rb * Math.cos(t), arch * Math.sin(t) - r * 0.05] as [number, number, number]; });
    for (let i = 0; i < 24; i++) { const a = pts[i], b = pts[i + 1], [x1, y1] = at(...a), [x2, y2] = at(...b); (vis(a[0] + b[0], a[1] + b[1]) || a[2] > r * 0.75 ? fr : back).push(`<path d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" style="stroke:${HS}" stroke-width="${f2(bw)}" stroke-linecap="round"/>`); }
  }
  for (const sgn of mode === 'boom' ? [side] : [1, -1]) {
    const ex = e[0] * rb * sgn, ey = e[1] * rb * sgn, near = vis(ex, ey), a = Math.atan2(ey, ex), [x, y] = at(ex, ey, -r * 0.05), t = tan(a);
    const mat = `translate(${f1(x)} ${f1(y)}) matrix(${(t[0] * 0.82).toFixed(3)} ${(t[1] * 0.82).toFixed(3)} 0 1 0 0)`;
    const cup = mode === 'boom'
      ? `<g transform="${mat}"><ellipse rx="${f1(r * 0.14)}" ry="${f1(r * 0.16)}" style="fill:${HS};stroke:${HS2}" stroke-width="${f2(bw0 * 0.2)}"/></g>`
      : `<g transform="${mat}"><ellipse rx="${f1(r * 0.32)}" ry="${f1(r * 0.3)}" style="fill:${CUSH}"/><ellipse rx="${f1(r * 0.27)}" ry="${f1(r * 0.27)}" style="fill:${HS};stroke:${HS2}" stroke-width="${f2(bw0 * 0.25)}"/></g>`;
    const lr = mode === 'boom' ? 0.8 : 1;
    const light = front(a) > 0.15 ? `<g data-part="light" data-link="${link}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(Math.max(4.6, r * 0.22) * lr)}" fill="${LINK_COLOUR[link]}" opacity="${f2(0.3 * fade(a))}"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(Math.max(3, r * 0.13) * lr)}" fill="${LINK_COLOUR[link]}" stroke="#fff" stroke-width="1.2" opacity="${f2(fade(a))}"/></g>` : '';
    (near ? fr : back).push(cup + light);
    if (sgn === side) {
      const bp = Array.from({ length: 9 }, (_, i) => { const s2 = i / 8; return at(ex * (1 - 0.5 * s2) + fw[0] * r * 0.5 * s2, ey * (1 - 0.5 * s2) + fw[1] * r * 0.5 * s2, -r * 0.05 - r * 0.32 * s2); });
      const tip = [ex * 0.5 + fw[0] * r * 0.5, ey * 0.5 + fw[1] * r * 0.5];
      (vis(tip[0], tip[1]) ? fr : back).unshift(`<path d="M${bp.map(q => q.map(f1).join(' ')).join('L')}" fill="none" style="stroke:${HS}" stroke-width="${f2(Math.max(1.6, r * 0.075))}" stroke-linecap="round"/><circle cx="${f1(bp[8][0])}" cy="${f1(bp[8][1])}" r="${f2(Math.max(2.4, r * 0.1))}" style="fill:${HS2}"/>`);
    }
  }
  return { back: back.join(''), front: fr.join('') };
}

// ---- the screen: the agent's place and the person's way in ----
function chatGlyph(chat: keyof typeof CHAT_COLOUR, x: number, y: number, k: number, bg: string): string {
  const c = CHAT_COLOUR[chat], q = (n: number) => f2(n * k);
  const bub = (fill: string) => `<path d="M${f2(x - 7 * k)} ${f2(y - 5 * k)}h${q(14)}a${q(2.5)} ${q(2.5)} 0 0 1 ${q(2.5)} ${q(2.5)}v${q(5)}a${q(2.5)} ${q(2.5)} 0 0 1 ${q(-2.5)} ${q(2.5)}h${q(-8)}l${q(-3.5)} ${q(3)}v${q(-3)}h${q(-2.5)}a${q(2.5)} ${q(2.5)} 0 0 1 ${q(-2.5)} ${q(-2.5)}v${q(-5)}a${q(2.5)} ${q(2.5)} 0 0 1 ${q(2.5)} ${q(-2.5)}z" fill="${fill}" stroke="${c}" stroke-width="${q(1.3)}" stroke-linejoin="round"/>`;
  if (chat === 'new') return bub(c) + `<circle cx="${f2(x + 8 * k)}" cy="${f2(y - 6 * k)}" r="${q(3.6)}" fill="#e5484d" style="stroke:${bg}" stroke-width="${q(1.2)}"/>`;
  if (chat === 'asked') return bub(c) + `<text x="${f2(x)}" y="${f2(y + 3.2 * k)}" text-anchor="middle" font-size="${q(9)}" font-weight="800" font-family="Inter,system-ui,sans-serif" fill="#fff">?</text>`;
  if (chat === 'attached') return `<circle cx="${f2(x)}" cy="${f2(y - 2.5 * k)}" r="${q(3.6)}" fill="${c}"/><path d="M${f2(x - 6.5 * k)} ${f2(y + 7 * k)}a${q(6.5)} ${q(5.5)} 0 0 1 ${q(13)} 0z" fill="${c}"/>`;
  return '';
}

/** what one agent shows */
export interface AgentLook {
  shape: AgentShape;
  /** its body's colour, #rrggbb (default a neutral grey) */
  colour?: string;
  eyes: Eyes;
  screen: keyof typeof CHAT_COLOUR;
  link: keyof typeof LINK_COLOUR;
  mark?: string;
  /** (0.49.0) a lead (a floor's manager, the stack's own): it faces its team, its boom on the other side, its screen a lead's */
  lead?: boolean;
}
/** One agent on its plinth, as SVG in the plinth's coordinates: { screen (its footing, panel, conversation and mark), floor
 *  (its shadow and the mark on the floor), agent (the body, eyes and headset, floating) }. yaw (degrees) overrides the facing
 *  (mid-turn). id: a prefix for the ids it defines (unique in the drawing). */
export function agentParts(look: AgentLook, o: AgentsOptions | undefined, mode: 'light' | 'dark', id: string, yawDeg?: number): { screen: string; floor: string; agent: string; over: string } {
  const opt = { ...AGENT_DEFAULTS, ...(o ?? {}) }, ink = INKS[mode];
  let n = 0; const uid = (k: string) => `${id}-${k}${n++}`;
  const yaw = (yawDeg ?? restYaw(look.eyes, o, look.lead)) * D2R;
  const b = body(look.shape, look.colour ?? ink.body, yaw, uid);
  const hs = opt.headset === 'off' ? { back: '', front: '' } : headset(b.head[0], b.head[1], b.head[2], look.link, yaw, opt.headset, opt.band, ink, look.lead ? -1 : 1);
  const [ax, ay] = AGENT_FOOT, foot = iso(ax, ay, 0), k = opt.size, lift = opt.float * S, up = lift / (2 * RC * k);
  // the contact shadow: smaller and fainter the higher it floats
  const sg = uid('sh'), sr = RS * k * Math.max(0.45, 0.95 - 0.35 * up), so = Math.max(0.3, 1 - 0.55 * up), SH = v('shadow', ink.shadow);
  const shadow = `<radialGradient id="${sg}"><stop offset="0" style="stop-color:${SH}"/><stop offset=".6" style="stop-color:${SH}" stop-opacity=".55"/><stop offset="1" style="stop-color:${SH}" stop-opacity="0"/></radialGradient><ellipse data-part="shadow" cx="${f1(foot[0])}" cy="${f1(foot[1] + 2)}" rx="${f1(sr)}" ry="${f1(sr * 0.577)}" fill="url(#${sg})" opacity="${f2(so)}"/>`;
  const agent = `<g data-part="body" transform="translate(${f1(foot[0])} ${f1(foot[1] - lift)}) scale(${k})"><g data-part="headset-back">${hs.back}</g>${b.svg}<g data-part="face">${face(b, look.eyes, yaw)}</g><g data-part="headset">${hs.front}</g></g>`;
  // the mark on the floor: flat on the plinth's top under the agent, as if projected from above, kept to the plinth
  const [W, Dp] = AGENT_PLINTH, r = 1.4 * RC, clip = uid('fc');
  const mk = (sz: number, tag: string) => `<g transform="translate(${f2(-sz / 2)} ${f2(-sz / 2)}) scale(${(sz / 24).toFixed(4)})">${uniq(markSvg(look.mark, mode, v('mark-ink', ink.ink)), tag)}</g>`;
  const floorMark = opt.mark === 'floor' || opt.mark === 'both' ? `<clipPath id="${clip}"><polygon points="${P([0, 0, 0], [W, 0, 0], [W, Dp, 0], [0, Dp, 0])}"/></clipPath><g data-part="floor-mark" clip-path="url(#${clip})"><g opacity=".78" transform="matrix(${C.toFixed(4)} 0.5 ${(-C).toFixed(4)} 0.5 ${f1(foot[0])} ${f1(foot[1])})">${mk(2 * r * 0.72, uid('fm'))}</g></g>` : '';
  // the screen: along the plinth's back edge, facing the viewer's left; blank unless the conversation needs a glyph
  const { x: x0, y: y0, w: SW, h: SHh, z: zb } = SCREEN, z1 = zb + SHh, or = iso(x0, y0, z1), a = iso(x0 + 1, y0, z1);
  const m = `matrix(${(a[0] - or[0]).toFixed(3)} ${(a[1] - or[1]).toFixed(3)} 0 ${S} ${f1(or[0])} ${f1(or[1])})`;
  const BG = v('screen', ink.scr), FR = v('screen-frame', ink.frame), LN = v('screen-line', ink.line);
  let c = `<rect x="0" y="0" width="${SW}" height="${SHh}" rx=".09" style="fill:${BG};stroke:${FR}" stroke-width=".06"/>`;
  if (look.eyes === 'working' && opt.working === 'screen') {
    const LH = 0.2, rows = Math.ceil(SHh / LH) + 1, cl = uid('sc'), len = (i: number) => 0.18 + (((i * 7919) % 13) / 13) * 0.62, ind = (i: number) => ((i * 31) % 5 === 0 ? 0 : ((i * 17) % 3) * 0.1);
    const lines = Array.from({ length: rows * 2 }, (_, i) => `<rect x="${f2(0.16 + ind(i % rows))}" y="${(0.16 + i * LH).toFixed(3)}" width="${f2(len(i % rows) * (SW - 0.5))}" height=".075" rx=".035" style="fill:${LN}" opacity="${f2(0.55 + (0.25 * ((i * 5) % 3)) / 2)}"/>`).join('');
    c += `<clipPath id="${cl}"><rect x=".05" y=".05" width="${SW - 0.1}" height="${SHh - 0.1}" rx=".07"/></clipPath><g clip-path="url(#${cl})"><g class="st-scroll" style="--st-scroll:${(-rows * LH).toFixed(3)}px;animation-duration:${(rows * 0.9).toFixed(1)}s">${lines}</g></g>`;
  }
  if (look.screen !== 'quiet') { const gx = SW * 0.84, gy = SHh * 0.3, kk = 0.032; c += `<circle cx="${f2(gx)}" cy="${f2(gy)}" r="${f2(11 * kk)}" style="fill:${BG}" opacity=".9"/>` + chatGlyph(look.screen, gx, gy, kk, BG); }
  if (opt.mark === 'screen' || opt.mark === 'both') c += `<g transform="translate(${SW - 0.42} ${SHh - 0.42})">${mk(0.6, uid('sm'))}</g>`;
  if (look.lead) { const l = leadScreen(opt.leadScreen ?? 'curved-right', look, opt, uid, BG, FR, LN); return { screen: l.behind, floor: floorMark + shadow, agent, over: l.over }; }
  const screen = `<g data-part="screen" data-screen="${look.screen}"><polygon points="${P([x0, y0, zb], [x0 + SW, y0, zb], [x0 + SW, y0, 0], [x0, y0, 0])}" style="fill:${FR}"/><g transform="${m}">${c}</g></g>`;
  return { screen, floor: floorMark + shadow, agent, over: '' };
}
/** (0.49.0) a lead's screen. curved-right: a wide panel curved round its front-right, from its own point of view (a quarter turn
 *  at 1.85 from its foot, in segments); curved-front: the same round its front; front: flat, squarely in front of it, between it
 *  and its team. Each segment shows its face where it faces the viewer, else its back; what stands between the lead and the
 *  viewer (in front of it) is drawn after the lead, its back see-through, so the lead always shows. Every screen state: the
 *  working lines (each segment its own, scrolling), the conversation's glyph on the middle segment, the mark if asked */
function leadScreen(kind: 'curved-right' | 'curved-front' | 'front', look: AgentLook, opt: { working: string }, uid: (k: string) => string, BG: string, FR: string, LN: string): { behind: string; over: string } {
  const [fx, fy] = AGENT_FOOT, a0 = (AGENT_YAW.team * D2R) + A_FACE, zb = 0.04, behind: string[] = [], over: string[] = [];
  type Seg = { a: number; cx: number; cy: number; w: number; h: number; dist: number; mid: boolean };
  const segs: Seg[] = kind === 'front' ? [{ a: a0, cx: fx + Math.cos(a0) * 1.3, cy: fy + Math.sin(a0) * 1.3, w: 2.6, h: 1.3, dist: 1.3, mid: true }]
    : (() => { const [from, to] = kind === 'curved-front' ? [-45, 45] : [12, 102], n = 8, step = (to - from) / n, R = 1.85, w = 2 * R * Math.sin((step / 2) * D2R) * 1.04;
      return Array.from({ length: n }, (_, i) => { const a = a0 + (from + step * (i + 0.5)) * D2R; return { a, cx: fx + Math.cos(a) * R, cy: fy + Math.sin(a) * R, w, h: 1.45, dist: R, mid: i === Math.floor(n / 2) }; }); })();
  segs.sort((p, q) => (p.cx + p.cy) - (q.cx + q.cy));
  for (const g of segs) {
    const d = [Math.cos(g.a), Math.sin(g.a)], u = [-d[1], d[0]], A: [number, number] = [g.cx - u[0] * g.w / 2, g.cy - u[1] * g.w / 2], B: [number, number] = [g.cx + u[0] * g.w / 2, g.cy + u[1] * g.w / 2];
    const faces = -d[0] - d[1] > 0, front = d[0] + d[1] > 0;   // (its face, toward the lead, turned to the viewer; it stands in front of the lead)
    const quad = P([A[0], A[1], zb], [B[0], B[1], zb], [B[0], B[1], zb + g.h], [A[0], A[1], zb + g.h]);
    let svg: string;
    // (a screen put in front of the lead, curved-front or front: its back see-through, so the lead shows through it)
    if (!faces) svg = `<polygon points="${quad}" style="fill:${FR}"${front && kind !== 'curved-right' ? ' fill-opacity=".28" stroke-opacity=".7"' : ''} stroke="${FR}" stroke-width=".8"/>`;
    else {
      const [s0, s1] = [B, A], o0 = iso(s0[0], s0[1], zb + g.h), e = iso(s0[0] + (s1[0] - s0[0]) / g.w, s0[1] + (s1[1] - s0[1]) / g.w, zb + g.h);
      const m = `matrix(${(e[0] - o0[0]).toFixed(3)} ${(e[1] - o0[1]).toFixed(3)} 0 ${S} ${f1(o0[0])} ${f1(o0[1])})`;
      let c = `<rect x="0" y="0" width="${f2(g.w)}" height="${f2(g.h)}" style="fill:${BG};stroke:${FR}" stroke-width=".05"/>`;
      if (look.eyes === 'working' && opt.working === 'screen') {
        const LH = 0.2, rows = Math.ceil(g.h / LH) + 1, cl = uid('lsc'), len = (i: number) => 0.2 + (((i * 7919 + Math.round(g.a * 100)) % 13) / 13) * 0.6;
        const lines = Array.from({ length: rows * 2 }, (_, i) => `<rect x=".08" y="${(0.12 + i * LH).toFixed(3)}" width="${f2(len(i % rows) * (g.w - 0.16))}" height=".07" rx=".03" style="fill:${LN}" opacity=".7"/>`).join('');
        c += `<clipPath id="${cl}"><rect x=".03" y=".03" width="${f2(g.w - 0.06)}" height="${f2(g.h - 0.06)}"/></clipPath><g clip-path="url(#${cl})"><g class="st-scroll" style="--st-scroll:${(-rows * LH).toFixed(3)}px;animation-duration:${(rows * 0.9).toFixed(1)}s">${lines}</g></g>`;
      }
      if (g.mid && look.screen !== 'quiet') { const gx = g.w / 2, gy = g.h * 0.3, kk = 0.03; c += `<circle cx="${f2(gx)}" cy="${f2(gy)}" r="${f2(11 * kk)}" style="fill:${BG}" opacity=".9"/>` + chatGlyph(look.screen, gx, gy, kk, BG); }
      svg = `<polygon points="${quad}" style="fill:${BG};stroke:${FR}" stroke-width="1.2"/><g transform="${m}">${c}</g>`;
    }
    (front ? over : behind).push(svg);
  }
  const wrap = (x: string[]) => (x.length ? `<g data-part="screen" data-screen="${look.screen}" data-lead-screen="${kind}">${x.join('')}</g>` : '');
  return { behind: wrap(behind), over: wrap(over) };
}
/** (0.49.0) where an agent faces when not turned by hand (degrees): a lead its team; else its facing; the viewer if it needs a
 *  person or is down */
export const restYaw = (eyes: Eyes, o?: AgentsOptions, lead = false): number => (ATTEND.includes(eyes) && (o?.facing ?? AGENT_DEFAULTS.facing) !== 'toward' ? AGENT_YAW.toward : lead ? AGENT_YAW.team : AGENT_YAW[o?.facing ?? AGENT_DEFAULTS.facing]);
/** where an agent faces when not turned by hand: its facing, or the viewer if it needs a person or is down */
export const agentFacing = (eyes: Eyes, o?: AgentsOptions): keyof typeof AGENT_YAW => { const f = o?.facing ?? AGENT_DEFAULTS.facing; return f !== 'toward' && ATTEND.includes(eyes) ? 'toward' : f; };
/** how tall an agent stands over its plinth's top (grid units): its float and its body, and the headset over it */
export const agentHeight = (o?: AgentsOptions) => { const opt = { ...AGENT_DEFAULTS, ...(o ?? {}) }; return opt.float + 2.25 * opt.size; };

/** (0.42.0) the agents' motion, for a live drawing (the element adopts it; a host page may): working, the eyes drift a little;
 *  idle, a slow blink; needs a person, the eyes pulse; the working screen's lines scroll. None under reduced motion */
export const AGENT_MOTION_CSS = `@keyframes st-drift{0%,100%{transform:translateX(-1.2px)}50%{transform:translateX(1.6px)}}@keyframes st-blink{0%,90%,100%{transform:scaleY(1)}94%{transform:scaleY(.12)}}@keyframes st-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.16)}}@keyframes st-scroll{to{transform:translateY(var(--st-scroll))}}.st-eyes{transform-box:fill-box;transform-origin:center}.st-eyes-working{animation:st-drift 3s ease-in-out infinite}.st-eyes-idle{animation:st-blink 5s ease-in-out infinite}.st-eyes-needs-you{animation:st-pulse 2s ease-in-out infinite}.st-scroll{animation:st-scroll 9s linear infinite}@media (prefers-reduced-motion:reduce){.st-eyes,.st-scroll{animation:none}}`;
