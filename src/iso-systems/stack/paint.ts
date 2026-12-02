// (0.36.0) What the engine draws of a stack, finished: the paint order (bottom up, floor by floor: right for the stack closed
// and for a floor out in front), each floor's lettering along its slab's edge, walls in exactly the slab's colours (seamless),
// the roof's marking painted flat, the members' state rings and glyphs, and one floor drawn out (`open`), its slot closed by a
// dark shell. Pure string work on the engine's SVG: no DOM.

import { iso } from '../../iso-core/kernel.ts';
import type { StackGeometry } from './layout.ts';
import { eyesOf, type Member, type StackModel, type Tone } from './model.ts';
import { closedPose, poseCss, reach, slotDepths, type Pose, type StackMode } from './pose.ts';
import { agentParts } from './agent.ts';
import { linkLayerSvg, LINK_CSS } from './links.ts';

/** a tone's colour: the host's CSS custom property, else this */
export const TONE_COLOURS: Record<Tone, string> = { critical: '#d64545', warning: '#e8a33a', working: '#2f9e6a', good: '#2f9e6a', idle: '#9aa0ab', off: '#6b6f78', done: '#5b7fd1' };
const tone = (t: string) => `var(--stack-tone-${t},${TONE_COLOURS[t as Tone] ?? '#9aa0ab'})`;
/** (0.38.0) a member's state ring (round its avatar's foot) and glyph, for things that stand outside a stack (a block's kiosk) */
export function ringAndGlyph(id: string, at: [number, number, number], t: string, g: string | undefined, cls = ''): { ring: string; glyph: string } {
  const [x, y, z] = at, rx = 1.3 * C * S, ry = rx * 0.58, c = iso(x, y, z), k = cls ? `${cls} ` : '';
  const ring = `<g class="${k}st-ring" data-ring="${esc(id)}" data-tone="${t}"><ellipse cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" style="stroke:${tone(t)}" stroke-width="3.5"${t === 'off' ? ' stroke-dasharray="3 4"' : t === 'working' ? ' stroke-dasharray="9 5"' : ''}/></g>`;
  if (!g) return { ring, glyph: '' };
  const q = iso(x + 0.75, y - 0.55, z + 1.6);
  return { ring, glyph: `<g class="${k}st-glyph" data-glyph="${esc(id)}"><circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="9" style="fill:${tone(t)}" stroke="#fff" stroke-width="2"/>${glyph(g, q[0], q[1])}</g>` };
}
const S = 34, C = Math.cos(Math.PI / 6);
const pts = (...ps: [number, number, number][]) => ps.map(p => iso(...p)).map(q => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** the groups (one per wrapper) of the engine's blocks layer, whole */
export function groupsOf(s: string): { at: number; end: number; text: string; id: string; part: string }[] {
  const out: { at: number; end: number; text: string; id: string; part: string }[] = [];
  let j = 0;
  for (;;) {
    const a = s.indexOf('<g data-item="', j); if (a < 0) break;
    let depth = 0, k = a;
    for (;;) { const o = s.indexOf('<g', k), c = s.indexOf('</g>', k); if (o !== -1 && o < c) { depth++; k = o + 2; } else { depth--; k = c + 4; if (depth === 0) break; } }
    const head = s.slice(a, s.indexOf('>', a));
    out.push({ at: a, end: k, text: s.slice(a, k), id: /data-item="([^"]*)"/.exec(head)![1], part: /data-part="([^"]*)"/.exec(head)?.[1] ?? '' });
    j = k;
  }
  return out;
}

export interface PaintOptions {
  walls?: boolean;
  /** how the stack opens: slot shells are drawn for it, and the frame has room for its furthest pose (default 'one') */
  mode?: StackMode;
  /** the pose drawn, as CSS rules inside the SVG (default: closed). Live hosts leave it out and pose the classes themselves */
  pose?: Pose | false;
  /** (0.42.0) the pose the agents are painted in order for (default: the pose drawn, or closed) */
  orderFor?: Pose;
  /** (0.42.0) the theme's mode, for the agents' colours (default light) */
  theme?: 'light' | 'dark';
  /** (0.42.0) also paint each agent that can come in front of a higher floor a second time, after the highest it can, hidden
   *  (data-late; an animation shows one or the other): for an export that can't reorder */
  lateCopies?: Record<string, number>;
  /** (0.46.0) the model's links, drawn over the building in the pose (default true; an export that moves its floors leaves them out) */
  links?: boolean;
}

/** (0.42.0) Painting order, back to front: for each agent, the floor it is painted after. Its own floor, unless its foot (its
 *  station's ground: a floating body sorts with its plinth, never by its head) stands in front of a higher floor's front
 *  face, the floors' slides counted: then after each such floor, in order, up to the first it is behind. */
export function agentsAfter(geo: StackGeometry, pose: Pose): Record<string, number> {
  const N = geo.floors.length, u = (k: number) => pose[k]?.u ?? 0, out: Record<string, number> = {};
  for (const [id, a] of Object.entries(geo.avatars)) {
    const f = a.floor, ay = a.at[1] + u(f);
    let after = f;
    for (let j = f + 1; j < N; j++) { if (ay > geo.D + u(j)) after = j; else break; }
    out[id] = after;
  }
  return out;
}
/** (0.42.0) a member's agent, drawn at its plinth: its screen, the mark on the floor and its shadow, and the agent floating */
export function agentGroup(m: StackModel, geo: StackGeometry, x: Member, k: number, theme: 'light' | 'dark', yaw?: number, cls = '', inner = ''): string {
  const a = geo.avatars[x.id], o = iso(...a.plinth);
  const eyes = eyesOf(m, x.state);
  const screen = x.screen && x.screen !== 'quiet' ? x.screen : eyes === 'needs-you' ? 'asked' : 'quiet';
  const link = x.link ?? (eyes === 'stopped' || eyes === 'down' ? 'disconnected' : 'connected');
  const p = agentParts({ shape: x.agent?.shape ?? 'sphere', ...(x.agent?.colour ? { colour: x.agent.colour } : {}), eyes, screen, link, ...(x.agent?.mark ? { mark: x.agent.mark } : {}), ...(a.rank ? { lead: true } : {}) }, m.agents, theme, `ag-${esc(x.id)}`, yaw);
  return `<g class="st-f${k} st-agent${cls ? ' ' + cls : ''}" data-agent="${esc(x.id)}" data-item="${esc(x.id)}" data-eyes="${eyes}" data-screen="${screen}" data-link="${link}" role="img" tabindex="0" aria-label="${esc(x.name)}"><g${inner ? ` class="${inner}"` : ''} transform="translate(${o[0].toFixed(1)} ${o[1].toFixed(1)})">${p.screen}${p.floor}${p.agent}${p.over}</g></g>`;
}
/** every member of a model, by id */
export const membersOf = (m: StackModel): Map<string, Member> => new Map([...m.floors.flatMap(f => [f.manager, ...(f.members ?? [])]), ...(m.roof?.members ?? [])].filter((x): x is Member => !!x).map(x => [x.id, x]));

/** The stack, posable: every floor's things tagged st-f<k> (its move), its walls st-drop<k> (their sinking), its names and
 *  glyphs st-lab<k>, its slot shell st-slot<k>; and a pose's CSS (closed by default) inside. */
export function paintStack(svg: string, m: StackModel, geo: StackGeometry, o: PaintOptions = {}): string {
  const { W, D, T, H, Z, floors } = geo, N = floors.length, ROOF = N - 1, mode = o.mode ?? 'one';
  const floorOf = (id: string) => (Object.hasOwn(geo.floorOf, id) ? geo.floorOf[id] : -1);
  const depth = slotDepths(geo, mode);

  // ---- the blocks: regrouped bottom up, each floor's slot shell, plate, lettering, its rings and contents, then its walls ----
  const b0 = svg.indexOf('<g class="g-blocks">') + '<g class="g-blocks">'.length, b1 = svg.indexOf('<g class="g-air">') - 4;
  const groups = groupsOf(svg.slice(b0, b1));
  const bucket = new Map<number, string[]>();
  // (0.42.0) agents: each member's avatar is drawn as its agent; painted after the floors it stands in front of (late[k]: after
  // floor k's walls), back to front among them
  const members = geo.agents ? membersOf(m) : new Map<string, Member>(), theme = o.theme ?? 'light';
  const after = geo.agents ? agentsAfter(geo, o.orderFor ?? (o.pose || closedPose(geo))) : {};
  const late = new Map<number, { depth: number; text: string }[]>();
  const depthOf = (id: string, k: number) => { const a = geo.avatars[id], u = (o.orderFor ?? (o.pose || closedPose(geo)))[k]?.u ?? 0; return a.at[0] + a.at[1] + u; };
  const slab: Record<number, { lft: string; rgt: string; top?: string; ink: string }> = {};
  // (0.49.0) each floor's colour, read first: a lead's platform takes it (its accent)
  const accent: Record<number, string> = {};
  for (const g of groups) { const k = floorOf(g.id); if (floors.includes(g.id)) { const l = /class="lft" fill="([^"]+)"/.exec(g.text); if (l) accent[k] = l[1]; } }
  const accentOf = (k: number) => accent[k] ?? accent[0] ?? Object.values(accent)[0] ?? '#3970d0';
  for (const g of groups) {
    const k = floorOf(g.id);
    if (floors.includes(g.id)) { const l = /class="lft" fill="([^"]+)" stroke="([^"]+)"/.exec(g.text), r = /class="rgt" fill="([^"]+)"/.exec(g.text), t = /class="top" fill="([^"]+)"/.exec(g.text); if (l && r) slab[k] = { lft: l[1], rgt: r[1], ...(t ? { top: t[1] } : {}), ink: l[2] }; }
    const cls = k >= 0 ? ` class="st-f${k}"` : '';
    let text = g.text.replace(/^<g data-item=/, `<g${cls} data-item=`);
    const ag = members.get(g.id);
    if (ag && Object.hasOwn(geo.avatars, g.id)) {
      // (an export's second copy, after the highest floor it can come in front of; its animation shows one copy or the other:
      //  st-ag<i> the first, st-agl<i> the second, each on the inner group, as the outer one's class carries its floor's move)
      const L = o.lateCopies?.[g.id], i = Object.keys(geo.avatars).indexOf(g.id), copy = L !== undefined && L !== k;
      text = agentGroup(m, geo, ag, k, theme, undefined, '', copy ? `st-ag${i}` : '');
      if (after[g.id] !== k) { (late.get(after[g.id]) ?? late.set(after[g.id], []).get(after[g.id])!).push({ depth: depthOf(g.id, k), text }); continue; }
      if (copy) (late.get(L) ?? late.set(L, []).get(L)!).push({ depth: depthOf(g.id, k), text: agentGroup(m, geo, ag, k, theme, undefined, 'st-late', `st-agl${i}`).replace(/ data-agent="/, ' data-late="').replace(/ data-item="[^"]*"/, '').replace(/ role="img" tabindex="0" aria-label="[^"]*"/, ' aria-hidden="true"') });
      const list = bucket.get(k) ?? bucket.set(k, []).get(k)!; list.push(text); continue;
    }
    // (0.49.0) an agent's platform: a lead's in its floor's accent (deeper for the stack's own manager), a rim if asked; the role
    // word on its right edge, the host's
    if (geo.agents && g.id.endsWith('-plinth') && Object.hasOwn(geo.avatars, g.id.slice(0, -7))) text = platform(text, g.id.slice(0, -7), k);
    // a ring under each member's avatar, just after its plinth (it lies on the plinth's top)
    const av = g.id.endsWith('-plinth') && !geo.agents ? geo.avatars[g.id.slice(0, -7)] : undefined;
    if (av) {
      const [x, y, z] = av.at, rx = 1.3 * C * S, ry = rx * 0.58, c = iso(x, y, z);   // wider than the avatar's own plate
      text += `<g class="st-f${k} st-ring" data-ring="${esc(g.id.slice(0, -7))}" data-tone="${av.tone}"><ellipse cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" style="stroke:${tone(av.tone)}" stroke-width="3.5"${av.tone === 'off' ? ' stroke-dasharray="3 4"' : av.tone === 'working' ? ' stroke-dasharray="9 5"' : ''}/></g>`;
    }
    const list = bucket.get(k) ?? bucket.set(k, []).get(k)!;
    // the plate first, then its lettering, then what stands on it (in the engine's order)
    if (floors.includes(g.id)) list.unshift(text, lettering(k)); else list.push(text);
  }
  function platform(text: string, id: string, k: number): string {
    const a = geo.avatars[id], rank = a.rank ?? 0, h = a.height ?? 0.7;
    if (rank) {
      const base = rank === 2 ? shadeHex(accentOf(Math.max(0, k - 1)), -0.3) : accentOf(k), edge = shadeHex(base, -0.45);
      text = text.replace(/class="lft" fill="[^"]+" stroke="[^"]+"/, `class="lft" fill="${shadeHex(base, -0.16)}" stroke="${edge}"`).replace(/class="rgt" fill="[^"]+" stroke="[^"]+"/, `class="rgt" fill="${shadeHex(base, -0.3)}" stroke="${edge}"`).replace(/class="top" fill="[^"]+" stroke="[^"]+"/, `class="top" fill="${base}" stroke="${edge}"`);
      if (m.agents?.leadRim) { const t = /<polygon points="([^"]+)" class="top"/.exec(text); if (t) text = text.replace(/(class="top"[^>]*\/>)/, `$1<polygon data-part="rim" points="${t[1]}" fill="none" stroke="${shadeHex(base, -0.42)}" stroke-width="2.6" stroke-linejoin="round"/>`); }
    }
    const word = m.words.roles?.[rank === 2 ? 'groupManager' : rank === 1 ? 'manager' : 'member'];
    if (!word) return text;
    // on the right edge (the face at x + 3.6, from its front corner back), fitted to the face; shown only where it reaches its
    // readable size on screen (stack-live sets that: 10 px a member's, 11 a lead's)
    const [x, y, top] = a.plinth, hpx = h * S, len = (3.2 - 0.5) * S, want = hpx * (rank ? 0.62 : 0.55), size = Math.min(want, len / (0.6 * word.length));
    const rgt = /class="rgt" fill="([^"]+)"/.exec(text)?.[1] ?? '#a9afbd', ink = inkOn(rgt, LETTER_INKS), [tx, ty] = iso(x + 3.6, y + 3.2 - 0.25, top);
    const t = `<g class="st-role" data-role-word="${rank}" data-min="${rank ? 11 : 10}"><text transform="matrix(${C.toFixed(4)} -0.5 0 1 ${tx.toFixed(1)} ${ty.toFixed(1)})" y="${((hpx + size * 0.7) / 2).toFixed(1)}" font-size="${size.toFixed(1)}px" font-weight="${[500, 800, 900][rank]}" letter-spacing="${rank ? 0.6 : 0.3}" fill="${ink}"${rank ? '' : ' fill-opacity=".62"'} font-family="Inter, system-ui, -apple-system, Helvetica, Arial, sans-serif">${esc(word)}</text></g>`;
    return text.replace(/<\/g><\/g>$/, `${t}</g></g>`);
  }
  function lettering(k: number): string {
    if (k === ROOF) return '';
    const f = m.floors[k], s = slab[k], ink = s ? inkOn(s.lft, LETTER_INKS) : '#ffffff';
    const [tx, ty] = iso(0.45, D, Z[k] + 0.27);
    const size = Math.min(T * S * 0.72, ((W - 1.2) * S) / Math.max(1, f.label.length * 0.66));
    return `<g class="st-f${k}" data-lettering="${esc(floors[k])}"><text transform="matrix(${C.toFixed(4)} 0.5 0 1 ${tx.toFixed(1)} ${ty.toFixed(1)})" font-size="${size.toFixed(1)}px" font-weight="800" letter-spacing="1" fill="${ink}" font-family="Inter, system-ui, -apple-system, Helvetica, Arial, sans-serif">${esc(f.label)}</text>${f.problems ? badge(k, f.problems) : ''}</g>`;
  }
  function badge(k: number, n: number): string {
    const [x, y] = iso(W - 0.6, D, Z[k] + T / 2);
    return `<g class="st-problems"><circle cx="${(x - 14).toFixed(1)}" cy="${y.toFixed(1)}" r="11" style="fill:${tone('critical')}"/><text x="${(x - 14).toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle" font-size="12px" font-weight="800" fill="#fff" font-family="Inter, system-ui, sans-serif">${n}</text></g>`;
  }
  /** a storey's walls in exactly its slab's colours, seamless; they sink into the slab (st-drop<k>) inside a clip of their own shape */
  function walls(k: number): string {
    const s = slab[k]; if (!s || k === ROOF) return '';
    const z0 = Z[k] + T - 0.04, z1 = Z[k] + H, front = pts([0, D, z0], [W, D, z0], [W, D, z1], [0, D, z1]), side = pts([W, 0, z0], [W, D, z0], [W, D, z1], [W, 0, z1]);
    const edges = ([[[0, D, z0], [0, D, z1]], [[W, D, z0], [W, D, z1]], [[W, 0, z0], [W, 0, z1]]] as [number, number, number][][]).map(([p, q]) => `<polyline points="${pts(p, q)}" fill="none" stroke="${s.ink}" stroke-width=".8"/>`).join('');
    const id = `${esc(m.id)}-wc${k}`;
    return `<g class="st-f${k} st-wall" data-wall="${esc(floors[k])}"><clipPath id="${id}"><polygon points="${front}"/><polygon points="${side}"/></clipPath><g clip-path="url(#${id})"><g class="st-drop${k}"><polygon points="${front}" fill="${s.lft}"/><polygon points="${side}" fill="${s.rgt}"/>${edges}</g></g></g>`;
  }
  /** the dark shell of a floor's place, shown while it is out toward the viewer (the floor under it never shows) */
  function slot(k: number): string {
    const u = depth[k]; if (u === undefined) return '';
    const z0 = Z[k], z1 = Z[k] + (k < ROOF ? H : T);
    return `<g class="st-slot st-slot${k}"><polygon points="${pts([0, 0, z0], [W, 0, z0], [W, u, z0], [0, u, z0])}" fill="#3b3e47"/><polygon points="${pts([W, 0, z0], [W, u, z0], [W, u, z1], [W, 0, z1])}" fill="#2d3038" stroke="#4a4c55" stroke-width=".8"/></g>`;
  }
  function marking(): string {
    const [x0, y0, x1, y1] = geo.band, len = Math.max(1, m.marking.length), size = Math.min((y1 - y0) * 0.8, (x1 - x0) / (len * 0.66));
    const [tx, ty] = iso(x0, y1 - (y1 - y0 - size) / 2, Z[ROOF] + T);
    return `<g class="st-f${ROOF} st-marking"><text transform="matrix(${C.toFixed(4)} 0.5 ${(-C).toFixed(4)} 0.5 ${tx.toFixed(1)} ${ty.toFixed(1)})" font-size="${(size * S).toFixed(1)}px" font-weight="800" letter-spacing="2" fill="${slab[ROOF]?.top ? inkOn(slab[ROOF].top!, MARKING_INKS) : MARKING_INKS[0]}" font-family="Inter, system-ui, -apple-system, Helvetica, Arial, sans-serif">${esc(m.marking)}</text></g>`;
  }
  const roofList = bucket.get(ROOF) ?? [];
  roofList.splice(2, 0, marking());   // after the roof's plate and its (empty) lettering
  let blocks = (bucket.get(-1) ?? []).join('');
  for (let k = 0; k < N; k++) blocks += slot(k) + (bucket.get(k) ?? []).join('') + (o.walls ? walls(k) : '') + (late.get(k) ?? []).sort((p, q) => p.depth - q.depth).map(x => x.text).join('');
  let out = svg.slice(0, b0) + blocks + svg.slice(b1);

  // ---- the labels and glyphs: each floor's tagged st-lab<k> (a pose shows them as its floor opens; the roof's always), inside
  //      a group of its own tagged st-f<k> (its move): one animated class to an element, or the later animation is all that plays ----
  const l0 = out.indexOf('<g class="g-labels">') + '<g class="g-labels">'.length, l1 = out.indexOf('<g class="g-marks">') - 4;
  const keep = groupsOf(out.slice(l0, l1)).map(g => { const k = floorOf(g.id); return k >= 0 ? `<g class="st-f${k}">${g.text.replace(/^<g data-item=/, `<g class="st-lab${k}" data-item=`)}</g>` : g.text; });
  let glyphs = '';
  for (const [id, a] of Object.entries(geo.avatars)) {
    if (!a.glyph || geo.agents) continue;
    const c = iso(a.at[0] + 0.75, a.at[1] - 0.55, a.at[2] + 1.6);
    glyphs += `<g class="st-f${a.floor}"><g class="st-lab${a.floor} st-glyph" data-glyph="${esc(id)}"><circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="9" style="fill:${tone(a.tone)}" stroke="#fff" stroke-width="2"/>${glyph(a.glyph, c[0], c[1])}</g></g>`;
  }
  out = out.slice(0, l0) + keep.join('') + glyphs + out.slice(l1);
  // (0.46.0) the links, over the building and under the names, at the pose drawn
  if (o.links !== false && m.links?.length) out = out.replace('<g class="g-labels">', `${linkLayerSvg(m, geo, o.pose || closedPose(geo))}<g class="g-labels">`);

  // ---- the pose (closed unless said), and room in the frame for the mode's furthest ----
  // (0.46.0, and the links' looks: quiet, marching where ants)
  const css = (o.pose !== false ? poseCss(geo, o.pose ?? closedPose(geo), mode) : '') + (o.links !== false && m.links?.length ? LINK_CSS : '');
  if (css) out = out.replace(/(<svg[^>]*>)/, `$1<style>${css}</style>`);
  const [l, d, r, u] = reach(geo, mode);
  return out.replace(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/, (_, x, y, w, h) => `viewBox="${(+x - l).toFixed(0)} ${(+y - u).toFixed(0)} ${(+w + l + r).toFixed(0)} ${(+h + d + u).toFixed(0)}"`);
}

function glyph(g: string, x: number, y: number): string {
  const p = (d: string) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  switch (g) {
    case 'play': return `<path d="M-2.5 -4 L 4 0 L-2.5 4 Z" fill="#fff" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    case 'ask': return p('M0 -4.5 V1') + `<circle cx="${x.toFixed(1)}" cy="${(y + 4).toFixed(1)}" r="1.3" fill="#fff"/>`;
    case 'stop': return `<rect x="${(x - 3.5).toFixed(1)}" y="${(y - 3.5).toFixed(1)}" width="7" height="7" fill="#fff"/>`;
    case 'check': return p('M-4 0 L-1 3 L 4 -3');
    case 'cross': return p('M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5');
    case 'pause': return p('M-2 -4 V4 M2 -4 V4');
    default: return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" fill="#fff"/>`;
  }
}
/** (0.41.0) an sRGB colour (#rrggbb, rgb(), hsl()) as [r, g, b] from 0 to 1; undefined for anything else */
/** (0.49.0) a colour lighter (k > 0) or darker (k < 0) */
function shadeHex(c: string, k: number): string {
  const v = rgbOf(c); if (!v) return c;
  return '#' + v.map(x => x * 255).map(x => Math.round(Math.max(0, Math.min(255, k > 0 ? x + (255 - x) * k : x * (1 + k)))).toString(16).padStart(2, '0')).join('');   // (rgbOf gives 0 to 1)
}
export function rgbOf(c: string): [number, number, number] | undefined {
  const h = /^#([0-9a-f]{6})$/i.exec(c.trim());
  if (h) { const n = parseInt(h[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
  const r = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c.trim());
  if (r) return [Number(r[1]) / 255, Number(r[2]) / 255, Number(r[3]) / 255];
  const l = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(c.trim());
  if (!l) return undefined;
  const H = Number(l[1]) / 360, S = Number(l[2]) / 100, L = Number(l[3]) / 100, q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
  const f = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(H + 1 / 3), f(H), f(H - 1 / 3)];
}
/** (0.41.0) WCAG 2 contrast of two colours (1 to 21); 1 when either can't be read */
export function contrastOf(a: string, b: string): number {
  const lum = (c: string) => { const v = rgbOf(c); return v ? v.map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0) : undefined; };
  const x = lum(a), y = lum(b);
  return x === undefined || y === undefined ? 1 : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** a floor's name on its slab's face: near black or white, whichever stands out more (at least 4.5:1 on any face) */
const LETTER_INKS = ['#16171b', '#ffffff'];
/** the roof's marking: a painted look, dark on a light roof and light on a dark one; whichever stands out more */
const MARKING_INKS = ['#4a4740', '#e6e1d6'];
/** of the inks, the one with the most contrast on `bg` */
function inkOn(bg: string, inks: string[]): string {
  return inks.reduce((best, c) => (contrastOf(c, bg) > contrastOf(best, bg) ? c : best));
}
