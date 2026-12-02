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
  avatars: Record<string, { at: [number, number, number]; floor: number; tone: string; glyph?: string; plinth: [number, number, number] }>;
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
type Node = Record<string, unknown>;

export function stackDrawing(m: StackModel, o: LayoutOptions = {}): { doc: Record<string, unknown>; geo: StackGeometry } {
  const T = 1.2, H = o.storey ?? 2.6, D = 8;
  const most = Math.max(1, ...m.floors.map(f => (f.members?.length ?? 0) + (f.kind === 'base' ? (f.resources?.length ?? 0) / 2 : 0)), (m.roof?.members?.length ?? 0) + 1);
  const W = Math.max(22, Math.ceil((most + 1) * SLOT + 1));   // the members' slots and the manager's after them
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
    const t = tone(x.state);
    const res = x.resources ?? [];
    const spots: [number, number][] = [[0.2, 1.95], [1.45, 2.1], [2.45, 0.25], [2.45, 1.4]];
    // (0.42.0) an agent stands on its plinth's middle (AGENT_FOOT), as tall as it floats: its node holds its place and its name
    // over it (paint.ts draws the agent there); no badge (its mark is the agent's)
    const ag = !!m.agents, foot: [number, number] = ag ? AGENT_FOOT : [1.05, 0.95];
    geo.anchors[x.id] = [at[0] + foot[0], at[1] + foot[1], Z[k] + T + 0.35 + (ag ? agentHeight(m.agents) * 0.62 : 1.0)];
    geo.avatars[x.id] = { at: [at[0] + foot[0], at[1] + foot[1], Z[k] + T + 0.35], floor: k, tone: t.tone, ...(t.glyph ? { glyph: t.glyph } : {}), plinth: [at[0], at[1], Z[k] + T + 0.35] };
    return {
      id: mine(k, `${x.id}-plinth`), asset: 'block', role: 'pad', size: [...PLINTH, 0.35], at, ...(ghost ? { ghost: true } : {}),
      nodes: [
        { id: mine(k, x.id), asset: avatarAsset(x.avatar), role: x.role === 'manager' ? 'lead' : 'work', size: [1.3, 1.3, ag ? agentHeight(m.agents) : 1.4], at: ag ? [foot[0] - 0.65, foot[1] - 0.65] : [0.4, 0.3], label: x.name, ...(x.sub ? { sub: x.sub } : {}), 'label-at': { side: 'above' }, ...(ghost ? { ghost: true } : {}) },
        ...(x.mark && !ag ? [{ id: mine(k, `${x.id}-badge`), asset: 'block', role: 'pad', size: [0.8, 0.8, 0.12], at: [1.75, 0.35], deco: [{ icon: x.mark }] }] : []),
        ...res.slice(0, 4).map((r, i) => ({ ...resourceNode(k, r, spots[i], [at[0], at[1], Z[k] + T + 0.35]), ...(ghost ? { ghost: true } : {}) })),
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
    // the manager's slot: in the column after the last member's, clear of it (a back slot in a front slot's column puts their
    // names on top of each other), so it can stand forward of the strip; null: the empty desk, with the model's words
    const mx = Math.min(W - PLINTH[0] - 0.4, -0.2 + SLOT * Math.max(1, f.members?.length ?? 0));
    if (f.manager) kids.push(memberNode(k, f.manager, [mx, clear], ghost));
    else if (f.manager === null) kids.push({ id: mine(k, `${f.id}-desk`), asset: 'block', role: 'slab', ghost: true, size: [2.0, 1.4, 0.7], at: [mx + 0.8, clear + 0.8], label: m.words.emptyDesk, ...(m.words.emptyDeskSub ? { sub: m.words.emptyDeskSub } : {}) });
    // the members: the front row, left to right, a slot each
    (f.members ?? []).forEach((x, i) => kids.push(memberNode(k, x, [0.6 + i * SLOT, D - PLINTH[1] - 0.1], ghost)));
    // what is the floor's own (a base floor's services and schedules): in a row behind the strip, then one in front of it
    (f.resources ?? []).forEach((r, i) => kids.push({ ...resourceNode(k, r, [0.8 + (i % Math.ceil(W / 3.4)) * 3.4, i < W / 3.4 ? clear + 0.2 : 4.6], [0, 0, Z[k] + T]), ...(ghost ? { ghost: true } : {}) }));
    kids.push({ id: mine(k, `${f.id}-door`), asset: 'gate', role: 'lead', size: [0.3, 1.4, 1.0], at: [0.25, 3.0], ...(ghost ? { ghost: true } : {}) });
    return { id: mine(k, f.id), asset: 'block', role: down ? 'grey' : f.kind === 'base' ? 'grey' : k === 1 && m.floors.length > 2 ? 'slab' : 'blue', size: [W, D, T], at: [0, 0], ...(k ? { z: Z[k] } : {}), ...(remote ? { ghost: true } : {}), nodes: kids };
  };
  const roofK = floorIds.length - 1;
  const roofKids: Node[] = (m.roof?.members ?? []).map((x, i) => memberNode(roofK, x, [1.0 + i * (W - PLINTH[0] - 2) / Math.max(1, (m.roof?.members?.length ?? 1) - 1), 0.2]));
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
