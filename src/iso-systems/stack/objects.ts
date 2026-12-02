// (0.42.0) The object model over stack/1: every thing on a group's drawing is an object with a kind, an id and a status.
// Ids are the host's, from its workspace files' keys (`engine`, `engine/kit`); the stack model's own ids are the same with
// `/` written `--` (a model id takes no `/`). Statuses are a workspace state's items (state, activity, drift), and the
// engine draws each the same way everywhere (its look). See docs/STACK.md, "Objects and statuses".
//
// The files themselves are read by the host (or by this repository's own space reader, which is not part of the engine): what
// this module takes is what was read, as plain facts (SpaceFacts, GroupFacts).

import type { Floor, Member, Resource, StackModel, Tone, Glyph, StackLink, LinkLook } from './model.ts';

/** the kinds of object on a group's drawing */
export const KINDS = ['group', 'workspace', 'manager', 'worker', 'service', 'schedule', 'room', 'link'] as const;
export type Kind = (typeof KINDS)[number];

/** one object: its id (the host's: `space/key`), its kind, the id it has in the stack model, the floor it is on, its name */
export interface StackObject { id: string; kind: Kind; modelId: string; floor?: string; name: string }

/** what a workspace file says, as read: its key and title, its agents (by key, with their role), its services, schedules
 *  and rooms. (The host reads the file; the engine takes the facts.) */
export interface SpaceFacts {
  key: string;
  title?: string;
  agents: { name: string; role?: string }[];
  services?: { name: string; port?: number }[];
  schedules?: { name: string; every?: string }[];
  rooms?: string[];
}
/** what a group's record says: its key and title, its own manager, its member workspaces (bottom up), its own schedules */
export interface GroupFacts {
  group: string;
  title?: string;
  manager?: { key: string; name?: string };
  members: string[];
  schedules?: { key: string; name?: string; every?: string; /** (0.46.0) the object it prompts (its id) */ prompts?: string }[];
  /** (0.46.0) the group's relationships, by object ids: who directs whom, and each service's owner */
  relations?: { directs?: Record<string, string[]>; owners?: Record<string, string> };
}

/** a model id for an object id: `/` written `--` */
export const modelIdOf = (id: string) => id.replace(/\//g, '--');

/** The objects a workspace file gives: the workspace, its manager and workers (by `role: manager`), services, schedules,
 *  rooms; ids `key` and `key/name`. */
export function objectsFromSpace(s: SpaceFacts): StackObject[] {
  const out: StackObject[] = [{ id: s.key, kind: 'workspace', modelId: modelIdOf(s.key), name: s.title ?? s.key }];
  const add = (name: string, kind: Kind) => out.push({ id: `${s.key}/${name}`, kind, modelId: modelIdOf(`${s.key}/${name}`), floor: s.key, name });
  for (const a of s.agents) add(a.name, a.role === 'manager' ? 'manager' : 'worker');
  for (const v of s.services ?? []) add(v.name, 'service');
  for (const x of s.schedules ?? []) add(x.name, 'schedule');
  for (const r of s.rooms ?? []) add(r, 'room');
  return out;
}

// ---- statuses: a workspace state's items, and the looks they give ----

/** a status: the fields of a workspace state's item the drawing uses, all optional (a partial status changes only what it
 *  says). `screen` and `link` are the drawing's own: what an agent's screen shows of its conversation, and its chat light */
export interface ItemStatus {
  state?: string;
  activity?: 'working' | 'idle' | 'waiting' | 'unknown';
  drift?: { kind: string; text: string } | null;
  screen?: 'quiet' | 'new' | 'asked' | 'attached';
  /** (0.46.0) a link's: it marches (what is happening along it now) */
  ants?: boolean;
  link?: 'connected' | 'connecting' | 'disconnected';
}
/** (group-state-1) a group's live state: every object's status, keyed by its id. A flat map, not the members' workspace
 *  states nested: a step of a show, el.set() and a recording all name objects by id, and a flat map merges a partial one by
 *  key. A host turns its workspace states into one by prefixing each item's key with its workspace's (docs/STACK.md) */
export interface GroupState { version: 1; group: string; items: Record<string, ItemStatus> }

/** the looks a status can have, in the order of urgency (most first) */
export const LOOKS = ['down', 'drift', 'needs-you', 'working', 'starting', 'idle', 'asleep', 'stopped', 'unknown'] as const;
export type Look = (typeof LOOKS)[number];
/** each look as the stack model's state words take it: its tone and glyph (for rings, the badge's count, the mark), and its eyes
 *  (an agent's) */
export const LOOK_STATES: Record<Look, { tone: Tone; glyph: Glyph; eyes: Look }> = {
  down: { tone: 'critical', glyph: 'cross', eyes: 'down' },
  drift: { tone: 'critical', glyph: 'cross', eyes: 'drift' },
  'needs-you': { tone: 'warning', glyph: 'ask', eyes: 'needs-you' },
  working: { tone: 'working', glyph: 'play', eyes: 'working' },
  starting: { tone: 'idle', glyph: 'dot', eyes: 'starting' },
  idle: { tone: 'idle', glyph: 'dot', eyes: 'idle' },
  asleep: { tone: 'done', glyph: 'pause', eyes: 'asleep' },
  stopped: { tone: 'off', glyph: 'stop', eyes: 'stopped' },
  unknown: { tone: 'idle', glyph: 'dot', eyes: 'unknown' },
};

/** A status's look (an agent's, a service's or a schedule's, by its state words). Nothing known is `unknown`, never healthy. */
export function lookOf(s: ItemStatus | undefined): Look {
  if (!s) return 'unknown';
  if (s.drift) return 'drift';
  const st = s.state;
  if (st === undefined || st === 'unknown') return 'unknown';
  if (st === 'missing' || st === 'unhealthy') return 'down';
  if (st === 'asleep' || st === 'hibernated') return 'asleep';
  if (st === 'ended' || st === 'stopped' || st === 'gone') return 'stopped';
  if (st === 'starting') return 'starting';
  if (s.activity === 'waiting') return 'needs-you';
  if (s.activity === 'working' || st === 'sending') return 'working';
  return 'idle';
}
/** a look as a status that gives it, for a kind (what a control panel or a show's shorthand sends) */
export function statusFor(look: Look, kind: Kind): ItemStatus {
  const svc = kind === 'service', sch = kind === 'schedule';
  switch (look) {
    case 'working': return sch ? { state: 'sending' } : { state: svc ? 'healthy' : 'running', activity: 'working' };
    case 'idle': return sch ? { state: 'waiting' } : svc ? { state: 'healthy' } : { state: 'running', activity: 'idle' };
    case 'needs-you': return { state: svc ? 'healthy' : 'running', activity: 'waiting' };
    case 'starting': return { state: 'starting' };
    case 'asleep': return { state: svc ? 'stopped' : 'asleep' };
    case 'stopped': return { state: svc ? 'stopped' : 'ended' };
    case 'down': return { state: svc ? 'unhealthy' : 'missing' };
    case 'drift': return { drift: { kind: 'differs', text: '' } };
    default: return { state: 'unknown' };
  }
}
const URGENT: readonly Look[] = LOOKS;
/** the most urgent of some looks */
export const rollUp = (looks: Iterable<Look>): Look | undefined => { const s = new Set(looks); return URGENT.find(l => s.has(l)); };

// ---- a group's stack from its files ----

export interface StackFromSpacesOptions {
  /** the few words the engine draws that aren't names (stack/1's words: required, the engine has none of its own) */
  words: StackModel['words'];
  /** what each member wears (an agent's shape, colour and mark: the host's choice), by its object */
  wear?(o: StackObject): Member['agent'] | undefined;
  /** the core beside the stack (its name, as drawn); none: no core label */
  core?: StackModel['core'];
  /** draw the members as agents (0.42.0), with these options; none: as before (avatars, rings and glyphs) */
  agents?: StackModel['agents'];
  /** (0.46.0) the relationships drawn as links (true: in LINK_LOOKS' looks; or the looks by kind, over those): a group's manager's
   *  seat to each floor's manager, a manager to its workers, `directs`, a schedule to what it prompts, a service to its owner */
  links?: true | Record<string, LinkLook>;
}
/** (0.46.0) how stackFromSpaces' kinds of link look by default */
export const LINK_LOOKS: Record<'seat' | 'manages' | 'directs' | 'prompts' | 'owns', LinkLook> = {
  seat: { ink: '#7a7f8c', dash: 'dotted' }, manages: { ink: '#3d6fd6' }, directs: { ink: '#8a4fd8', dash: 'dashed' }, prompts: { ink: '#c77d00', dash: 'dashed' }, owns: { ink: '#1f8a6b' },
};

/** (0.42.0) A group's stack/1 model, and every object on it, from what its files say: a floor per member workspace (bottom up,
 *  lettered with its key), its manager and workers on it (by `role: manager`), its services; the group's own manager on the
 *  roof with its schedules. Every status starts `unknown`: statuses are live state (applyStatuses). */
export function stackFromSpaces(group: GroupFacts, spaces: SpaceFacts[], o: StackFromSpacesOptions): { model: StackModel; objects: StackObject[] } {
  const objects: StackObject[] = [{ id: group.group, kind: 'group', modelId: modelIdOf(group.group), name: group.title ?? group.group }];
  const member = (ob: StackObject, role: 'manager' | 'member'): Member => {
    const w = o.wear?.(ob);
    return { id: ob.modelId, name: ob.name, role, state: 'unknown', ...(w ? { agent: w } : {}) };
  };
  const floors: Floor[] = group.members.map(key => {
    const s = spaces.find(x => x.key === key);
    if (!s) throw new Error(`stackFromSpaces: the group names "${key}", and no workspace's facts have that key`);
    const own = objectsFromSpace(s);
    objects.push(...own);
    const mgr = own.find(x => x.kind === 'manager');
    const resources: Resource[] = own.filter(x => x.kind === 'service').map(x => {
      const port = s.services?.find(v => v.name === x.name)?.port;
      return { id: x.modelId, kind: 'service', label: x.name, ...(port !== undefined ? { sub: `:${port}` } : {}), state: 'unknown' };
    });
    return {
      id: modelIdOf(s.key), label: s.key,
      manager: mgr ? member(mgr, 'manager') : null,
      members: own.filter(x => x.kind === 'worker').map(x => member(x, 'member')),
      ...(resources.length ? { resources } : {}),
    };
  });
  const roofMembers: Member[] = [], roofRes: Resource[] = [];
  if (group.manager) {
    const ob: StackObject = { id: `${group.group}/${group.manager.key}`, kind: 'manager', modelId: modelIdOf(`${group.group}/${group.manager.key}`), name: group.manager.name ?? group.manager.key };
    objects.push(ob); roofMembers.push(member(ob, 'manager'));
  }
  for (const x of group.schedules ?? []) {
    const ob: StackObject = { id: `${group.group}/${x.key}`, kind: 'schedule', modelId: modelIdOf(`${group.group}/${x.key}`), name: x.name ?? x.key };
    objects.push(ob); roofRes.push({ id: ob.modelId, kind: 'schedule', label: ob.name, ...(x.every ? { sub: x.every } : {}), state: 'unknown' });
  }
  const model: StackModel = {
    version: 1, id: modelIdOf(group.group), marking: group.title ?? group.group,
    floors,
    roof: { members: roofMembers, resources: roofRes },
    states: Object.fromEntries(LOOKS.map(l => [l, LOOK_STATES[l]])),
    words: o.words,
    ...(o.core ? { core: o.core } : {}),
    ...(o.agents ? { agents: o.agents } : {}),
  };
  // (0.46.0) the relationships, between objects on the stack, once each
  if (o.links) {
    const links: StackLink[] = [], have = new Set(objects.map(x => x.id)), seen = new Set<string>();
    const add = (from: string | undefined, to: string | undefined, kind: keyof typeof LINK_LOOKS) => {
      if (!from || !to || from === to || !have.has(from) || !have.has(to) || seen.has(`${from}>${to}`)) return;
      seen.add(`${from}>${to}`);
      links.push({ from: modelIdOf(from), to: modelIdOf(to), kind });
      objects.push({ id: `${from}>${to}`, kind: 'link', modelId: modelIdOf(`${from}>${to}`), name: `${kind}: ${from} → ${to}` });
    };
    const gm = group.manager ? `${group.group}/${group.manager.key}` : undefined;
    for (const key of group.members) {
      const mgr = objects.find(x => x.floor === key && x.kind === 'manager');
      add(gm, mgr?.id, 'seat');
      for (const w of objects.filter(x => x.floor === key && x.kind === 'worker')) add(mgr?.id, w.id, 'manages');
    }
    for (const [from, tos] of Object.entries(group.relations?.directs ?? {})) for (const to of tos) add(from, to, 'directs');
    for (const x of group.schedules ?? []) add(`${group.group}/${x.key}`, x.prompts, 'prompts');
    for (const [svc, owner] of Object.entries(group.relations?.owners ?? {})) add(svc, owner, 'owns');
    if (links.length) { model.links = links; model.linkKinds = { ...LINK_LOOKS, ...(o.links === true ? {} : o.links) }; }
  }
  return { model, objects };
}

/** (0.42.0) The model with a group state's statuses on it: each member's, service's and schedule's state word is its look (the
 *  model's states must have the looks: stackFromSpaces' do); an agent's screen and chat light; each floor's problems badge
 *  counts what needs a person or is down. A partial state changes only what it names; the model given is not changed. */
export function applyStatuses(model: StackModel, objects: StackObject[], items: Record<string, ItemStatus>): StackModel {
  const m = structuredClone(model) as StackModel;
  const byModel = new Map(objects.map(x => [x.modelId, x]));
  const status = (modelId: string) => { const ob = byModel.get(modelId); return ob ? items[ob.id] : undefined; };
  const put = (x: { id: string; state?: string } & Partial<Pick<Member, 'screen' | 'link'>>, member: boolean) => {
    const s = status(x.id); if (!s) return;
    x.state = lookOf(s);
    if (member && s.screen) x.screen = s.screen;
    if (member && s.link) x.link = s.link;
  };
  for (const f of m.floors) {
    for (const x of [f.manager, ...(f.members ?? [])]) if (x) put(x, true);
    for (const r of f.resources ?? []) put(r, false);
    const fid = byModel.get(f.id)?.id;
    const looks = objects.filter(x => x.floor !== undefined && x.floor === fid && x.kind !== 'workspace' && x.kind !== 'room').map(x => lookOf(items[x.id]));
    const n = looks.filter(l => l === 'needs-you' || l === 'down' || l === 'drift').length;
    if (n) f.problems = n; else delete f.problems;
  }
  for (const x of m.roof?.members ?? []) put(x, true);
  // (0.46.0) a link marches as its status says
  for (const l of m.links ?? []) { const s = status(`${l.from}>${l.to}`); if (s?.ants !== undefined) l.ants = s.ants; }
  for (const r of m.roof?.resources ?? []) put(r, false);
  return m;
}
