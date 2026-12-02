// (0.36.0) stack/1: a stack of floors as a plain model a host builds, which the engine draws. Generic: the engine has no
// vocabulary of its own here. Every word drawn comes from the model (`words`, names, labels), and the host's state words are
// mapped by the host to the engine's tones (`states`). See docs/stack/README.md.

/** the engine's tones: how a state looks. A host maps its own state words to these. */
export const TONES = ['critical', 'warning', 'working', 'good', 'idle', 'off', 'done'] as const;
export type Tone = (typeof TONES)[number];
/** a small sign beside a ring, so a state never reads by colour alone */
export const GLYPHS = ['play', 'ask', 'stop', 'check', 'cross', 'pause', 'dot'] as const;
export type Glyph = (typeof GLYPHS)[number];
/** the order of urgency, most first (rankTone, pickInitialOpen) */
export const URGENCY: readonly Tone[] = ['critical', 'warning', 'working', 'idle', 'good', 'done', 'off'];

export type ResourceKind = 'repo' | 'worktrees' | 'service' | 'schedule' | 'file' | 'store';
export interface Resource {
  id: string;
  kind: ResourceKind;
  /** its name, as drawn */
  label: string;
  /** a second line, as drawn (a port, a schedule's interval) */
  sub?: string;
  /** a state word (the model's `states` maps it to a tone) */
  state?: string;
}
/** (0.40.1) what a member wears: the orb (the sphere with eyes), or the session box. None said: the session box, so the
 *  orb is only ever a host's choice (the host knows which program a member runs; the engine names none) */
export const AVATARS = ['orb', 'session'] as const;
export type Avatar = (typeof AVATARS)[number];
/** the asset a member's avatar is drawn with */
export const avatarAsset = (avatar: Avatar | undefined): Avatar => (avatar === 'orb' ? 'orb' : 'session');
/** (0.42.0) an agent's body: one of these shapes (the host's choice; the engine names no program) */
export const AGENT_SHAPES = ['sphere', 'cone', 'dome', 'geodesic'] as const;
export type AgentShape = (typeof AGENT_SHAPES)[number];
/** (0.42.0) the eyes an agent can have: the one thing that says its state */
export const EYES = ['down', 'drift', 'needs-you', 'working', 'starting', 'idle', 'asleep', 'stopped', 'unknown'] as const;
export type Eyes = (typeof EYES)[number];
/** (0.42.0) what an agent's screen shows of its conversation (blank unless it needs to say something), and its chat light */
export const SCREENS = ['quiet', 'new', 'asked', 'attached'] as const;
export const LINKS = ['connected', 'connecting', 'disconnected'] as const;
/** (0.42.0) how the members are drawn as agents: options for every agent of the stack */
export interface AgentsOptions {
  /** which way they face: away, at their screens (the default), turned 30° toward them, or toward the viewer. An agent that
   *  needs a person, or is down, turns to the viewer by itself */
  facing?: 'away' | 'turned' | 'toward';
  /** where an agent's mark is drawn: on the floor under it (the default), on its screen, both, or none */
  mark?: 'floor' | 'screen' | 'both' | 'none';
  /** the headset: band, cups and boom (normal, the default), the boom alone with an earpiece (boom), or none (off) */
  headset?: 'normal' | 'boom' | 'off';
  /** the band's size, 0.2 to 1 (default 1) */
  band?: number;
  /** working shown on the screen as scrolling lines (the default), or by the eyes alone */
  working?: 'screen' | 'eyes';
  /** the body's size (default 1.25) and how high it floats over its plinth, grid units (default 1.25) */
  size?: number;
  float?: number;
  /** (0.49.0) a thin rim round a lead's platform, a darker shade of its colour (default off) */
  leadRim?: boolean;
  /** (0.49.0) a lead's screen: curved round its front-right (the default), curved round its front, or flat in front of it */
  leadScreen?: 'curved-right' | 'curved-front' | 'front';
}
export interface Member {
  id: string;
  name: string;
  /** (0.40.1) what it wears: orb, or session (the default) */
  avatar?: Avatar;
  /** a second line under the name, as drawn (its vendor, its role) */
  sub?: string;
  role: 'manager' | 'member';
  /** a state word: the model's `states` maps it to a tone and a glyph */
  state: string;
  /** the name of a mark the host has registered (objects.registerMarks), worn on the member's badge */
  mark?: string;
  /** words on the member's plinth (how it is isolated, as the host says it) */
  plinth?: string;
  /** kept after its run ends; restarting after it stopped */
  kept?: boolean;
  restarting?: boolean;
  resources?: Resource[];
  /** (0.42.0) drawn as an agent (the model's `agents`): its body's shape and colour, and the mark it shows (a name the host
   *  registered with registerAgentMarks). None said: a sphere in a neutral grey, with the engine's plain mark */
  agent?: { shape?: AgentShape; colour?: string; mark?: string };
  /** (0.42.0) an agent's screen (default quiet: blank; asked when its state is needs-you) and its chat light (default
   *  connected; disconnected when its eyes are stopped or down) */
  screen?: (typeof SCREENS)[number];
  link?: (typeof LINKS)[number];
}
export interface Floor {
  id: string;
  /** the floor's name, lettered along its slab's front edge */
  label: string;
  /** how the floor is drawn: 'base' (the floor the stack stands on: resources only), 'floor', 'remote' (dashed: elsewhere) */
  kind?: 'base' | 'floor' | 'remote';
  /** a state word for the floor as a whole (down, unreachable …, as the host says it) */
  state?: string;
  /** the floor's manager; null: the desk is empty (the floor answers to the stack's own manager), drawn with words.emptyDesk */
  manager?: Member | null;
  members?: Member[];
  /** what belongs to the floor, not to one member (a base floor's services and schedules) */
  resources?: Resource[];
  /** a count of problems, shown as a badge on the slab's edge */
  problems?: number;
}
/** (0.46.0) a relationship between two things on the stack (members, resources, floors, by their ids): drawn as a line between
 *  them in its kind's look, moved with their floors. `ants`: it marches (what a step talks about) */
export interface StackLink { from: string; to: string; kind: string; ants?: boolean }
/** (0.46.0) how a kind of link looks: a tone's colour or an ink (#rrggbb), and its dash */
export const LINK_DASHES = ['solid', 'dashed', 'dotted'] as const;
export interface LinkLook { tone?: Tone; ink?: string; dash?: (typeof LINK_DASHES)[number] }
/** a link's id: its two ends, `from>to` */
export const linkIdOf = (l: Pick<StackLink, 'from' | 'to'>) => `${l.from}>${l.to}`;

export interface StackModel {
  version: 1;
  id: string;
  /** painted flat on the roof, like a helipad marking */
  marking: string;
  /** bottom up */
  floors: Floor[];
  /** who stands on the roof (the stack's own manager, its owner) */
  roof?: { members?: Member[]; resources?: Resource[] };
  /** the core beside the stack: its name, as drawn */
  core?: { label: string; sub?: string };
  /** the host's state words → the engine's tones and glyphs (and, for agents, their eyes: none said, the tone's). Required:
   *  the engine has no words of its own */
  states: Record<string, { tone: Tone; glyph?: Glyph; eyes?: Eyes }>;
  /** (0.42.0) draw the members as agents (a body with eyes, a headset, a screen behind, a mark), not as avatars with rings */
  agents?: AgentsOptions;
  /** the few words the engine draws that aren't in the model's names. Required */
  words: { emptyDesk: string; emptyDeskSub?: string; roles?: { member?: string; manager?: string; groupManager?: string } };
  /** (0.46.0) relationships between things on the stack, drawn as lines between them */
  links?: StackLink[];
  /** (0.46.0) the host's link kinds → how each looks (a kind not named: a quiet grey line). The engine has no kinds of its own */
  linkKinds?: Record<string, LinkLook>;
}

export interface StackProblem { path: string; message: string }
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const ID = /^[A-Za-z][\w-]*$/;

/** Every fault in a model, by its path ('' when it is well formed). */
export function checkStack(m: unknown): StackProblem[] {
  const out: StackProblem[] = [];
  const bad = (path: string, message: string) => out.push({ path, message });
  if (!isObj(m)) return [{ path: '', message: 'a stack model is an object' }];
  if (m.version !== 1) bad('/version', 'version: 1');
  if (typeof m.id !== 'string' || !ID.test(m.id)) bad('/id', 'an id: letters, digits, - and _, starting with a letter');
  if (typeof m.marking !== 'string') bad('/marking', 'the roof\'s marking: a string');
  if (!isObj(m.words) || typeof m.words.emptyDesk !== 'string') bad('/words/emptyDesk', 'the words for an empty desk: the engine has none of its own');
  if (isObj(m.words) && m.words.roles !== undefined) { const r = m.words.roles; if (!isObj(r)) bad('/words/roles', 'the role words: { member, manager, groupManager }'); else for (const [k, w] of Object.entries(r)) if (!['member', 'manager', 'groupManager'].includes(k) || typeof w !== 'string') bad(`/words/roles/${k}`, 'member, manager or groupManager: a word'); }
  const states = isObj(m.states) ? m.states : (bad('/states', 'the host\'s state words → tones: the engine has none of its own'), {});
  for (const [w, s] of Object.entries(states)) {
    if (!isObj(s) || !TONES.includes(s.tone as Tone)) bad(`/states/${w}/tone`, `one of ${TONES.join(', ')}`);
    else if (s.glyph !== undefined && !GLYPHS.includes(s.glyph as Glyph)) bad(`/states/${w}/glyph`, `one of ${GLYPHS.join(', ')}`);
    else if (s.eyes !== undefined && !EYES.includes(s.eyes as Eyes)) bad(`/states/${w}/eyes`, `one of ${EYES.join(', ')}`);
  }
  if (m.agents !== undefined) {
    const a = m.agents;
    const one = (k: string, ok: readonly string[]) => { if (isObj(a) && a[k] !== undefined && !ok.includes(a[k] as string)) bad(`/agents/${k}`, `one of ${ok.join(', ')}`); };
    const num = (k: string, lo: number, hi: number) => { if (isObj(a) && a[k] !== undefined && (typeof a[k] !== 'number' || !((a[k] as number) >= lo && (a[k] as number) <= hi))) bad(`/agents/${k}`, `a number from ${lo} to ${hi}`); };
    if (!isObj(a)) bad('/agents', 'the agents\' options: an object');
    one('facing', ['away', 'turned', 'toward']); one('mark', ['floor', 'screen', 'both', 'none']); one('headset', ['normal', 'boom', 'off']); one('working', ['screen', 'eyes']);
    num('band', 0.2, 1); num('size', 0.25, 3); num('float', 0, 6); one('leadScreen', ['curved-right', 'curved-front', 'front']);
    if (isObj(a) && a.leadRim !== undefined && typeof a.leadRim !== 'boolean') bad('/agents/leadRim', 'true or false');
  }
  const ids = new Set<string>();
  const id = (v: unknown, path: string) => { if (typeof v !== 'string' || !ID.test(v)) bad(path, 'an id: letters, digits, - and _, starting with a letter'); else if (ids.has(v)) bad(path, `"${v}" is used twice`); else ids.add(v); };
  const word = (s: unknown, path: string) => { if (s !== undefined && (typeof s !== 'string' || !Object.hasOwn(states, s))) bad(path, `a state word the model's states has (${Object.keys(states).join(', ') || 'none'})`); };
  const resource = (r: unknown, p: string) => {
    if (!isObj(r)) return bad(p, 'a resource is an object');
    id(r.id, `${p}/id`);
    if (!['repo', 'worktrees', 'service', 'schedule', 'file', 'store'].includes(r.kind as string)) bad(`${p}/kind`, 'repo, worktrees, service, schedule, file or store');
    if (typeof r.label !== 'string') bad(`${p}/label`, 'its name, as drawn');
    word(r.state, `${p}/state`);
  };
  const member = (x: unknown, p: string) => {
    if (!isObj(x)) return bad(p, 'a member is an object');
    id(x.id, `${p}/id`);
    if (typeof x.name !== 'string') bad(`${p}/name`, 'its name, as drawn');
    if (x.role !== 'manager' && x.role !== 'member') bad(`${p}/role`, 'manager or member');
    if (x.avatar !== undefined && !(AVATARS as readonly unknown[]).includes(x.avatar)) bad(`${p}/avatar`, `what it wears: ${AVATARS.join(' or ')}`);
    if (x.state === undefined) bad(`${p}/state`, 'a state word'); else word(x.state, `${p}/state`);
    if (x.agent !== undefined) {
      if (!isObj(x.agent)) bad(`${p}/agent`, 'an agent\'s body: an object');
      else {
        if (x.agent.shape !== undefined && !(AGENT_SHAPES as readonly unknown[]).includes(x.agent.shape)) bad(`${p}/agent/shape`, `one of ${AGENT_SHAPES.join(', ')}`);
        if (x.agent.colour !== undefined && (typeof x.agent.colour !== 'string' || !/^#[0-9a-f]{6}$/i.test(x.agent.colour))) bad(`${p}/agent/colour`, 'a colour, #rrggbb');
        if (x.agent.mark !== undefined && (typeof x.agent.mark !== 'string' || !ID.test(x.agent.mark))) bad(`${p}/agent/mark`, 'a mark\'s name: letters, digits, - and _, starting with a letter');
      }
    }
    if (x.screen !== undefined && !(SCREENS as readonly unknown[]).includes(x.screen)) bad(`${p}/screen`, `one of ${SCREENS.join(', ')}`);
    if (x.link !== undefined && !(LINKS as readonly unknown[]).includes(x.link)) bad(`${p}/link`, `one of ${LINKS.join(', ')}`);
    (Array.isArray(x.resources) ? x.resources : []).forEach((r, i) => resource(r, `${p}/resources/${i}`));
  };
  if (!Array.isArray(m.floors) || !m.floors.length) bad('/floors', 'one floor or more, bottom up');
  (Array.isArray(m.floors) ? m.floors : []).forEach((f, i) => {
    const p = `/floors/${i}`;
    if (!isObj(f)) return bad(p, 'a floor is an object');
    id(f.id, `${p}/id`);
    if (typeof f.label !== 'string') bad(`${p}/label`, 'its name, lettered on its slab');
    if (f.kind !== undefined && !['base', 'floor', 'remote'].includes(f.kind as string)) bad(`${p}/kind`, 'base, floor or remote');
    word(f.state, `${p}/state`);
    if (f.manager !== undefined && f.manager !== null) member(f.manager, `${p}/manager`);
    (Array.isArray(f.members) ? f.members : []).forEach((x, j) => member(x, `${p}/members/${j}`));
    (Array.isArray(f.resources) ? f.resources : []).forEach((r, j) => resource(r, `${p}/resources/${j}`));
  });
  if (isObj(m.roof)) {
    (Array.isArray(m.roof.members) ? m.roof.members : []).forEach((x, j) => member(x, `/roof/members/${j}`));
    (Array.isArray(m.roof.resources) ? m.roof.resources : []).forEach((r, j) => resource(r, `/roof/resources/${j}`));
  }
  // (0.46.0) links: between two different things the model has, once each way
  if (m.linkKinds !== undefined) {
    if (!isObj(m.linkKinds)) bad('/linkKinds', 'the host\'s link kinds → looks: an object');
    else for (const [k, v] of Object.entries(m.linkKinds)) {
      if (!isObj(v)) { bad(`/linkKinds/${k}`, 'a look: { tone?, ink?, dash? }'); continue; }
      if (v.tone !== undefined && !TONES.includes(v.tone as Tone)) bad(`/linkKinds/${k}/tone`, `one of ${TONES.join(', ')}`);
      if (v.ink !== undefined && (typeof v.ink !== 'string' || !/^#[0-9a-f]{6}$/i.test(v.ink))) bad(`/linkKinds/${k}/ink`, 'a colour, #rrggbb');
      if (v.dash !== undefined && !(LINK_DASHES as readonly unknown[]).includes(v.dash)) bad(`/linkKinds/${k}/dash`, `one of ${LINK_DASHES.join(', ')}`);
    }
  }
  if (m.links !== undefined) {
    if (!Array.isArray(m.links)) bad('/links', 'a list of links: { from, to, kind }');
    else {
      const seen = new Set<string>();
      m.links.forEach((l, i) => {
        const p = `/links/${i}`;
        if (!isObj(l)) return bad(p, 'a link is an object: { from, to, kind }');
        for (const end of ['from', 'to'] as const) if (typeof l[end] !== 'string' || !ids.has(l[end] as string)) bad(`${p}/${end}`, 'the id of a member, a resource or a floor on the stack');
        if (l.from === l.to) bad(`${p}/to`, 'another thing than from');
        if (typeof l.kind !== 'string' || !l.kind) bad(`${p}/kind`, 'its kind: a word (linkKinds says how it looks)');
        if (l.ants !== undefined && typeof l.ants !== 'boolean') bad(`${p}/ants`, 'true or false');
        const k = `${l.from}>${l.to}`; if (seen.has(k)) bad(p, `"${k}" is linked twice`); seen.add(k);
      });
    }
  }
  return out;
}

/** (0.42.0) the eyes a tone gives, where a state word doesn't say */
export const TONE_EYES: Record<Tone, Eyes> = { critical: 'down', warning: 'needs-you', working: 'working', good: 'idle', idle: 'idle', off: 'stopped', done: 'asleep' };
/** (0.42.0) The eyes of a state word: its own (states[word].eyes), else its tone's. */
export const eyesOf = (m: Pick<StackModel, 'states'>, word?: string): Eyes => (word !== undefined && Object.hasOwn(m.states, word) ? m.states[word].eyes ?? TONE_EYES[m.states[word].tone] : 'unknown');

/** The tone of a state word ('idle' for none). */
export const toneOf = (m: Pick<StackModel, 'states'>, word?: string): Tone => (word !== undefined && Object.hasOwn(m.states, word) ? m.states[word].tone : 'idle');

/** The most urgent tone among tones (URGENCY), or undefined for none. */
export function rankTone(tones: Iterable<Tone>): Tone | undefined {
  let best: Tone | undefined;
  for (const t of tones) if (best === undefined || URGENCY.indexOf(t) < URGENCY.indexOf(best)) best = t;
  return best;
}
/** A floor's most urgent tone: its own state's and its members' and resources'. */
export function floorTone(m: StackModel, f: Floor): Tone | undefined {
  const words = [f.state, f.manager?.state, ...(f.members ?? []).map(x => x.state), ...(f.resources ?? []).map(r => r.state),
    ...[f.manager ?? undefined, ...(f.members ?? [])].flatMap(x => x?.resources?.map(r => r.state) ?? [])];
  return rankTone(words.filter((w): w is string => w !== undefined).map(w => toneOf(m, w)));
}
/** The floor to open first: the most urgent (critical before warning …); ties to the lowest floor. A host may pass its own
 *  ranked ids instead (mount's initialOpen). Undefined when nothing is more urgent than 'working'. */
export function pickInitialOpen(m: StackModel, upTo: Tone = 'warning'): string | undefined {
  let best: { id: string; rank: number } | undefined;
  for (const f of m.floors) {
    const t = floorTone(m, f); if (!t) continue;
    const r = URGENCY.indexOf(t);
    if (r <= URGENCY.indexOf(upTo) && (!best || r < best.rank)) best = { id: f.id, rank: r };
  }
  return best?.id;
}
/** The whole stack's most urgent tone (the mark's one dot). */
export const stackTone = (m: StackModel): Tone | undefined => rankTone([...m.floors.map(f => floorTone(m, f)), ...(m.roof?.members ?? []).map(x => toneOf(m, x.state))].filter((t): t is Tone => !!t));
