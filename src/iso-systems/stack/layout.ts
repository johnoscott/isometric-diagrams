// (0.36.0) stack/1 → an isodiag/1 drawing the engine already draws: each floor a slab (a block node) holding its members,
// each member a plinth holding its avatar, its badge (the host's mark) and its resources; the core a column beside the stack.
// Places are fixed by order (a member's slot is its index), so a member added at the end moves no one. The engine lays out and
// draws; paint.ts adds what it can't draw yet (the lettering, walls, the roof's marking, state rings) and the paint order.

import { avatarAsset, type Floor, type Member, type Resource, type StackModel } from './model.ts';
import { AGENT_FOOT, agentHeight } from './agent.ts';

export interface StackGeometry {
  /** a slab's footprint and thickness, and floor to floor */
  W: number; D: number; T: number; H: number;
  /** each floor's z, bottom up (the roof last) */
  Z: number[];
  /** each floor's id (the roof's is '<id>-roof'), bottom up */
  floors: string[];
  /** every drawn thing's id → its floor's index */
  floorOf: Record<string, number>;
  /** the members' avatars: id → [x, y, z] of the avatar's foot centre, and its floor; (0.42.0) the plinth's corner, for an agent */
  avatars: Record<string, { at: [number, number, number]; floor: number; tone: string; glyph?: string; plinth: [number, number, number]; rank?: 1 | 2; height?: number }>;
  /** (0.42.0) the members are drawn as agents */
  agents: boolean;
  /** (0.46.0) where a link meets each thing, in its floor's frame (closed, unmoved): a member's body, a resource's top, a floor's
   *  front edge (where its lettering is) */
  anchors: Record<string, [number, number, number]>;
  /** the core: [x, y, side] */
  core: [number, number, number];
  /** the roof's marking band, in the roof's own frame: [x0, y0, x1, y1] */
  band: [number, number, number, number];
}
export interface LayoutOptions {
  /** floor to floor, grid units (default 2.6: a 1.2 slab and 1.4 of headroom) */
  storey?: number;
}

const SLOT = 4.4, PLINTH: [number, number] = [3.6, 3.2];
/** (0.49.0) every platform's height (grid units), up from 0.35, so a role word fits its edge; a group manager's is 1.5 times it */
export const PLATFORM = 0.7;
/** (0.49.0) the members in rows facing the lead's side: up to PER_ROW a row, ROW apart, an AISLE clear in front of the lead */
const PER_ROW = 4, ROW = 4.2, AISLE = 2.8, SEATS = [-0.5, 0.5, -1.5, 1.5];   // (the aisle as the rank study's: the nearest worker never hides the lead's platform)
/** (0.49.0) a member's rank: 2 the stack's own manager (on the roof), 1 a floor's manager, 0 a member */
export const rankOf = (m: StackModel, x: Member): 0 | 1 | 2 => (m.roof?.members?.includes(x) ? (x.role === 'manager' ? 2 : 0) : m.floors.some(f => f.manager === x) ? 1 : 0);
type Node = Record<string, unknown>;

export function stackDrawing(m: StackModel, o: LayoutOptions = {}): { doc: Record<string, unknown>; geo: StackGeometry } {
  const T = 1.2, H = o.storey ?? 2.6;
  // (0.49.0) the lead in the middle of the floor's back side, facing its team; the members in rows in front of it, all facing
  // the lead's side (each at its own screen): the floor as deep as its rows need, as wide as its widest row
  const clear0 = H - T + 0.5, rows = Math.max(1, ...m.floors.map(f => Math.ceil((f.members?.length ?? 0) / PER_ROW)));
  // (0.49.2) the manager's place: in front of the back strip by as much as it is tall, so nothing of it (its head, its screen) is
  // under the slab above when its floor is open. On screen a point at height z over a floor shows in front of the slab above's
  // front edge (the strip's, H − T in, at the headroom H − T) when it is at least 2z − (H − T) in from the back: its top is the
  // platform and the agent (or the avatar) over its foot. The members' rows in front of it; the floor as deep as that takes
  const lead0 = Math.max(clear0, 2 * (PLATFORM + (m.agents ? agentHeight(m.agents) : 1.4)) - (H - T) - (m.agents ? AGENT_FOOT[1] : 0.95) + 0.3);
  const row0 = lead0 + PLINTH[1] + AISLE, D = Math.max(8, row0 + (rows - 1) * ROW + PLINTH[1] + 0.3);
  const most = Math.max(1, ...m.floors.map(f => Math.min(PER_ROW, f.members?.length ?? 0) + (f.kind === 'base' ? (f.resources?.length ?? 0) / 2 : 0)), (m.roof?.members?.length ?? 0) + 1);
  const W = Math.max(22, Math.ceil(most * SLOT + 2));
  const floorIds = [...m.floors.map(f => f.id), `${m.id}-roof`];
  const Z = floorIds.map((_, k) => k * H);
  const geo: StackGeometry = { W, D, T, H, Z, floors: floorIds, floorOf: {}, avatars: {}, anchors: {}, agents: !!m.agents, core: [-2.8, 2.0, 2.4], band: [1.0, 3.6, W - 1, D - 0.8] };
  const tone = (w?: string) => (w !== undefined && Object.hasOwn(m.states, w) ? m.states[w] : { tone: 'idle' as const, glyph: undefined });
  const mine = (k: number, id: string) => { geo.floorOf[id] = k; return id; };

  const resourceNode = (k: number, r: Resource, at: [number, number], origin: [number, number, number]): Node => {
    const size: Record<string, [number, number, number]> = { repo: [1.1, 1.1, 0.4], worktrees: [0.9, 0.9, 0.28], service: [1.0, 0.8, 0.6], schedule: [1.1, 0.9, 0.6], file: [0.8, 0.8, 0.25], store: [1.0, 1.0, 0.7] };
    const asset: Record<string, string> = { repo: 'folder', worktrees: 'file', service: 'server', schedule: 'terminal', file: 'file', store: 'volume' };
    const sz = size[r.kind]; geo.anchors[r.id] = [origin[0] + at[0] + sz[0] / 2, origin[1] + at[1] + sz[1] / 2, origin[2] + sz[2]];
    return { id: mine(k, r.id), asset: asset[r.kind], size: size[r.kind], at, ...(r.kind === 'worktrees' ? {} : { label: r.label }), ...(r.sub ? { sub: r.sub } : {}), ...(r.kind === 'worktrees' ? { label: r.label } : {}) };
  };
  /** a member: its plinth, holding its avatar, its badge and its resources (repo front left, worktrees beside it, a service back right) */
  const memberNode = (k: number, x: Member, at: [number, number], ghost = false): Node => {
    const t = tone(x.state), rank = m.agents ? rankOf(m, x) : 0, ph = rank === 2 ? PLATFORM * 1.5 : PLATFORM, top = Z[k] + T + ph;
    const res = x.resources ?? [];
    const spots: [number, number][] = [[0.2, 1.95], [1.45, 2.1], [2.45, 0.25], [2.45, 1.4]];
    // (0.42.0) an agent stands on its plinth's middle (AGENT_FOOT), as tall as it floats: its node holds its place and its name
    // over it (paint.ts draws the agent there); no badge (its mark is the agent's)
    const ag = !!m.agents, foot: [number, number] = ag ? AGENT_FOOT : [1.05, 0.95];
    geo.anchors[x.id] = [at[0] + foot[0], at[1] + foot[1], top + (ag ? agentHeight(m.agents) * 0.62 : 1.0)];
    geo.avatars[x.id] = { at: [at[0] + foot[0], at[1] + foot[1], top], floor: k, tone: t.tone, ...(t.glyph ? { glyph: t.glyph } : {}), plinth: [at[0], at[1], top], ...(rank ? { rank } : {}), height: ph };
    return {
      id: mine(k, `${x.id}-plinth`), asset: 'block', role: 'pad', size: [...PLINTH, ph], at, ...(ghost ? { ghost: true } : {}),
      nodes: [
        { id: mine(k, x.id), asset: avatarAsset(x.avatar), role: x.role === 'manager' ? 'lead' : 'work', size: [1.3, 1.3, ag ? agentHeight(m.agents) : 1.4], at: ag ? [foot[0] - 0.65, foot[1] - 0.65] : [0.4, 0.3], label: x.name, ...(x.sub ? { sub: x.sub } : {}), 'label-at': { side: 'above' }, ...(ghost ? { ghost: true } : {}) },
        ...(x.mark && !ag ? [{ id: mine(k, `${x.id}-badge`), asset: 'block', role: 'pad', size: [0.8, 0.8, 0.12], at: [1.75, 0.35], deco: [{ icon: x.mark }] }] : []),
        ...res.slice(0, 4).map((r, i) => ({ ...resourceNode(k, r, spots[i], [at[0], at[1], top]), ...(ghost ? { ghost: true } : {}) })),
      ],
    };
  };
  const floorNode = (k: number, f: Floor): Node => {
    geo.anchors[f.id] = [2.4, D, Z[k] + T * 0.6];   // (its lettering, on the front edge)
    const t = tone(f.state).tone, down = t === 'off' || t === 'critical' && f.kind === 'remote', remote = f.kind === 'remote';
    const ghost = remote || t === 'off';
    const kids: Node[] = [];
    // (0.39.1) nothing stands in the back strip the floor above overhangs when a floor is out (its headroom, H − T): a floor's
    // things are laid from the front edge back, the members' row at the front, the manager's slot behind it, clear of the strip
    const clear = H - T + 0.5;
    // (0.49.0) the manager's place: the middle of the back side, clear of the strip, facing its team; null: the empty desk there,
    // with the model's words
    const mx = W / 2 - PLINTH[0] / 2;
    if (f.manager) kids.push(memberNode(k, f.manager, [mx, lead0], ghost));
    else if (f.manager === null) kids.push({ id: mine(k, `${f.id}-desk`), asset: 'block', role: 'slab', ghost: true, size: [2.0, 1.4, 0.7], at: [mx + 0.8, lead0 + 0.8], label: m.words.emptyDesk, ...(m.words.emptyDeskSub ? { sub: m.words.emptyDeskSub } : {}) });
    // the members: rows of up to PER_ROW in front of the lead, the aisle clear; each seat fixed by its index, filling a row from
    // the lead's middle outward (left of it, right of it, then the outer two), so a member added at the end moves no one
    (f.members ?? []).forEach((x, i) => { const r = Math.floor(i / PER_ROW), c = SEATS[i % PER_ROW]; kids.push(memberNode(k, x, [W / 2 + c * SLOT - PLINTH[0] / 2, row0 + r * ROW], ghost)); });
    // what is the floor's own (a base floor's services and schedules): in a row behind the strip, then one in front of it
    // ((0.49.0) from the right end of the back strip leftward: the lead has the middle, and the left end is under the lettering
    //  of the floor above when the floors open as drawers)
    const cols = Math.max(1, Math.floor((W / 2 - PLINTH[0] / 2 - 1.2) / 3.4));
    (f.resources ?? []).forEach((r, i) => kids.push({ ...resourceNode(k, r, [W - 2.0 - (i % cols) * 3.4, clear + 0.2 + Math.floor(i / cols) * 1.6], [0, 0, Z[k] + T]), ...(ghost ? { ghost: true } : {}) }));
    kids.push({ id: mine(k, `${f.id}-door`), asset: 'gate', role: 'lead', size: [0.3, 1.4, 1.0], at: [0.25, 3.0], ...(ghost ? { ghost: true } : {}) });
    return { id: mine(k, f.id), asset: 'block', role: down ? 'grey' : f.kind === 'base' ? 'grey' : k === 1 && m.floors.length > 2 ? 'slab' : 'blue', size: [W, D, T], at: [0, 0], ...(k ? { z: Z[k] } : {}), ...(remote ? { ghost: true } : {}), nodes: kids };
  };
  const roofK = floorIds.length - 1;
  // (the stack's own manager in the middle of the roof's back side, as a floor's lead stands on its floor)
  const rm = m.roof?.members ?? [], roofKids: Node[] = rm.map((x, i) => memberNode(roofK, x, [rm.length === 1 ? W / 2 - PLINTH[0] / 2 : 1.0 + i * (W - PLINTH[0] - 2) / Math.max(1, rm.length - 1), 0.2]));
  (m.roof?.resources ?? []).forEach((r, i) => roofKids.push(resourceNode(roofK, r, [W - 2.4 - i * 1.6, 0.4], [0, 0, Z[roofK] + T])));
  roofKids.push({ id: mine(roofK, `${m.id}-roof-door`), asset: 'gate', role: 'lead', size: [0.3, 1.4, 1.0], at: [0.25, 3.0] });
  geo.band = [1.0, PLINTH[1] + 0.8, W - 1, D - 0.6];
  const nodes: Node[] = [
    { id: mine(-1, `${m.id}-core`), asset: 'block', role: 'slab', at: [geo.core[0], geo.core[1]], size: [geo.core[2], geo.core[2], Z[roofK] + T + 3.0], ...(m.core ? { label: m.core.label, ...(m.core.sub ? { sub: m.core.sub } : {}) } : {}) },
    ...m.floors.map((f, k) => floorNode(k, f)),
    { id: mine(roofK, floorIds[roofK]), asset: 'block', role: 'slab', size: [W, D, T], at: [0, 0], z: Z[roofK], nodes: roofKids },
  ];
  return { doc: { isodiag: 1, title: m.marking, scenes: [{ id: m.id, title: m.marking, aria: m.marking, legend: false, nodes }] }, geo };
}
