// (0.42.0) The object model over stack/1, and members drawn as agents (src/iso-systems/stack/objects.ts, agent.ts): a group's
// stack and its objects from its files' facts; statuses and their looks; a group state on the model; agents drawn (no rings, no
// glyphs, each its eyes, screen, headset and mark); the painting order back to front (closed, one floor out, mid-slide, every
// floor out) and an export's second copies; the model's checks. In Node; the element's live use is in isometric-diagram.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  stackFromSpaces, objectsFromSpace, applyStatuses, lookOf, statusFor, rollUp, LOOKS, KINDS, checkStack, renderStackSvg, renderStackAnimatedSvg,
  stackDocument, agentsAfter, openPose, closedPose, registerAgentMarks, agentParts, eyesOf, type StackModel, type SpaceFacts, type GroupFacts, type Look,
} from '../src/iso-systems/stack/index.ts';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const THEME = read('themes/default.yaml');
const FACTS = JSON.parse(read('test/fixtures/stack/studio.facts.json')) as { group: GroupFacts; spaces: SpaceFacts[] };
const WORDS = { emptyDesk: 'desk · empty' };
const studio = (agents = true) => stackFromSpaces(FACTS.group, FACTS.spaces, { words: WORDS, ...(agents ? { agents: {} } : {}), wear: o => ({ shape: (['sphere', 'cone', 'dome', 'geodesic'] as const)[o.name.length % 4] }) });

test('a group\'s stack and its objects from its files: a floor per workspace, its manager and workers, its services; the group\'s manager and schedule on the roof', () => {
  const { model, objects } = studio();
  assert.deepEqual(checkStack(model), []);
  assert.deepEqual(model.floors.map(f => f.label), ['engine', 'town', 'switch']);
  assert.equal(model.floors[0].manager?.name, 'lead');
  assert.deepEqual(model.floors[0].members?.map(x => x.name), ['kit', 'docs', 'tests']);
  assert.deepEqual(model.floors[0].resources?.map(r => [r.label, r.sub]), [['web', ':8180']]);
  assert.deepEqual(model.roof?.members?.map(x => x.name), ['gm']);
  assert.deepEqual(model.roof?.resources?.map(r => [r.kind, r.label, r.sub]), [['schedule', 'nightly', 'daily 02:00']]);
  // ids are the files' keys; the model's the same with / written --
  const by = new Map(objects.map(o => [o.id, o]));
  for (const [id, kind, modelId] of [['studio', 'group', 'studio'], ['engine', 'workspace', 'engine'], ['engine/lead', 'manager', 'engine--lead'], ['engine/kit', 'worker', 'engine--kit'], ['town/api', 'service', 'town--api'], ['switch/switch', 'room', 'switch--switch'], ['studio/gm', 'manager', 'studio--gm'], ['studio/nightly', 'schedule', 'studio--nightly']] as const)
    assert.deepEqual([by.get(id)?.kind, by.get(id)?.modelId], [kind, modelId], id);
  for (const o of objects) assert.ok((KINDS as readonly string[]).includes(o.kind));
  // a workspace's own objects, alone
  assert.deepEqual(objectsFromSpace(FACTS.spaces[1]).map(o => o.id), ['town', 'town/mayor', 'town/builder', 'town/painter', 'town/api', 'town/town']);
  // the agent's wear is the host's (here a shape by its name's length); every status starts unknown
  assert.equal(model.floors[1].members?.[0].agent?.shape, 'geodesic');   // (builder: 7 letters)
  assert.ok([...model.floors.flatMap(f => [f.manager!, ...f.members!])].every(x => x.state === 'unknown'));
  assert.throws(() => stackFromSpaces({ ...FACTS.group, members: ['engine', 'nowhere'] }, FACTS.spaces, { words: WORDS }), /nowhere/);
});

test('statuses: a workspace state\'s items give one look each, by kind; a look gives a status back; the most urgent rolls up', () => {
  assert.equal(lookOf(undefined), 'unknown');
  assert.equal(lookOf({ state: 'running', activity: 'working' }), 'working');
  assert.equal(lookOf({ state: 'running', activity: 'waiting' }), 'needs-you');
  assert.equal(lookOf({ state: 'missing' }), 'down');
  assert.equal(lookOf({ state: 'running', drift: { kind: 'differs', text: 'port' } }), 'drift');
  for (const kind of ['worker', 'manager', 'service', 'schedule'] as const) for (const l of LOOKS) {
    if (kind === 'schedule' && (l === 'needs-you')) continue;
    if ((kind === 'service' || kind === 'schedule') && l === 'asleep') continue;   // (a stopped service is stopped)
    assert.equal(lookOf(statusFor(l, kind)), l, `${kind} ${l}`);
  }
  assert.equal(rollUp(['idle', 'working', 'needs-you'] as Look[]), 'needs-you');
  assert.equal(rollUp([]), undefined);
});

test('a group state on the model: each object\'s state word is its look, an agent\'s screen and chat light, a floor\'s problems counted', () => {
  const { model, objects } = studio();
  const m = applyStatuses(model, objects, {
    'engine/kit': { state: 'running', activity: 'waiting' }, 'engine/web': { state: 'healthy', drift: { kind: 'differs', text: 'port' } },
    'town/painter': { state: 'running', activity: 'idle', screen: 'new', link: 'connecting' }, 'studio/gm': { state: 'running', activity: 'working' },
  });
  assert.deepEqual(checkStack(m), []);
  assert.equal(m.floors[0].members?.[0].state, 'needs-you');
  assert.equal(m.floors[0].resources?.[0].state, 'drift');
  assert.equal(m.floors[0].problems, 2);
  assert.equal(m.floors[1].problems, undefined);
  assert.deepEqual([m.floors[1].members?.[1].state, m.floors[1].members?.[1].screen, m.floors[1].members?.[1].link], ['idle', 'new', 'connecting']);
  assert.equal(m.roof?.members?.[0].state, 'working');
  assert.equal(model.floors[0].members?.[0].state, 'unknown', 'the model given is not changed');
  assert.equal(eyesOf(m, 'needs-you'), 'needs-you');
});

test('members drawn as agents: no rings, no glyphs; each its eyes, screen, headset and mark; names kept; the engine names no program', () => {
  const { model, objects } = studio();
  const m = applyStatuses(model, objects, { 'engine/kit': statusFor('needs-you', 'worker'), 'engine/docs': statusFor('working', 'worker'), 'town/mayor': statusFor('down', 'manager') });
  const svg = renderStackSvg(m, { theme: THEME, opening: 'one', open: 'town' });
  const ids = [...svg.matchAll(/data-agent="([^"]+)"/g)].map(x => x[1]);
  assert.equal(ids.length, 10, 'one agent a member'); assert.equal(new Set(ids).size, 10);
  assert.ok(!/data-ring=|data-glyph=/.test(svg), 'no rings, no glyphs: the eyes say it');
  assert.match(svg, /data-agent="engine--kit"[^>]*data-eyes="needs-you"[^>]*data-screen="asked"/);
  assert.match(svg, /data-agent="engine--docs"[^>]*data-eyes="working"/);
  assert.match(svg, /data-agent="town--mayor"[^>]*data-eyes="down"[^>]*data-link="disconnected"/);
  assert.match(svg, /class="st-scroll"/, 'working shows on its screen');
  // the names, over the agents
  for (const n of ['kit', 'mayor', 'gm']) assert.match(svg, new RegExp(`>${n}<`));
  // the engine's plain mark unless the host registers one; then the host's
  assert.match(svg, /data-part="floor-mark"/);
  registerAgentMarks({ house: { light: '<rect x="4" y="4" width="16" height="16" fill="#123456" id="sq"/>', dark: '<rect x="4" y="4" width="16" height="16" fill="#abcdef"/>' } });
  const worn = structuredClone(m) as StackModel; worn.floors[0].members![0].agent = { shape: 'geodesic', colour: '#d7e2f2', mark: 'house' };
  const a = renderStackSvg(worn, { theme: THEME }), b = renderStackSvg(worn, { theme: THEME, mode: 'dark' });
  assert.match(a, /fill="#123456"/); assert.match(b, /fill="#abcdef"/);
  assert.match(a, /id="sq-[^"]+"/, 'a mark\'s ids made unique for its use');
  // (0.45.0) a mark is the inside of a 24 × 24 box: a whole <svg> (any viewBox), a script, a bad name or no markup is refused,
  // saying why, and none of the marks given is registered
  const refused = (marks: Record<string, unknown>) => { try { registerAgentMarks(marks as never); return ''; } catch (e) { return (e as Error).message; } };
  assert.match(refused({ big: '<svg viewBox="0 0 48 48"><rect width="48" height="48"/></svg>' }), /"big" \(light\) is a whole <svg>: give what goes inside it, drawn in a 24 × 24 box/);
  assert.match(refused({ ok2: '<circle r="3"/>', twice: { light: '<rect/>', dark: '<svg><rect/></svg>' } }), /"twice" \(dark\) is a whole <svg>/);
  assert.match(refused({ x: '<g onload="alert(1)"/>' }), /a script, an event handler or foreign content/);
  assert.match(refused({ '9bad': '<rect/>' }), /not a mark's name/);
  assert.match(refused({ empty: ' ' }), /"empty" \(light\) is empty/);
  assert.match(refused({ odd: { dark: '<rect/>' } }), /is markup, or \{ light: markup, dark\?: markup \}/);
  const unworn = structuredClone(worn) as StackModel; unworn.floors[0].members![0].agent = { shape: 'sphere', mark: 'ok2' };
  assert.ok(!renderStackSvg(unworn, { theme: THEME }).includes('<circle r="3"/>'), 'one refused: none of them registered');
  // stack/1 drawn as before when it asks for no agents
  const old = renderStackSvg(applyStatuses(studio(false).model, objects, {}), { theme: THEME });
  assert.ok(!/data-agent=/.test(old) && /data-ring=/.test(old));
  // (that nothing in the drawing code names a program or its maker is the public scan's to say: public-scan.test.ts)
});

test('the agent\'s options: facing (needs-you and down turn to the viewer), the mark\'s place, the headset, working on the screen or not, size and float', () => {
  const look = { shape: 'sphere' as const, eyes: 'idle' as const, screen: 'quiet' as const, link: 'connected' as const };
  const face = (s: string) => /data-feat="face"/.test(s);
  assert.ok(!face(agentParts(look, {}, 'light', 'a').agent), 'away: no face shows');
  assert.ok(face(agentParts(look, { facing: 'toward' }, 'light', 'a').agent));
  assert.ok(face(agentParts({ ...look, eyes: 'needs-you' }, {}, 'light', 'a').agent), 'needs a person: it turns to the viewer');
  assert.ok(face(agentParts({ ...look, eyes: 'down' }, {}, 'light', 'a').agent));
  assert.ok(!/floor-mark/.test(agentParts(look, { mark: 'screen' }, 'light', 'a').floor));
  assert.ok(!/data-part="headset"><\/g>$/.test(agentParts(look, {}, 'light', 'a').agent) && /data-part="light"/.test(agentParts(look, { facing: 'toward' }, 'light', 'a').agent));
  assert.ok(!/data-part="light"/.test(agentParts(look, { headset: 'off', facing: 'toward' }, 'light', 'a').agent));
  assert.ok(!/st-scroll/.test(agentParts({ ...look, eyes: 'working' }, { working: 'eyes' }, 'light', 'a').screen));
  assert.match(agentParts(look, { size: 2, float: 2 }, 'light', 'a').agent, /scale\(2\)/);
  assert.deepEqual(checkStack({ ...studio().model, agents: { facing: 'sideways', size: 9 } as never }).map(p => p.path), ['/agents/facing', '/agents/size']);
  const bad = studio().model; bad.floors[0].members![0].agent = { shape: 'cube' as never, colour: 'red' }; bad.floors[0].members![1].screen = 'loud' as never;
  assert.deepEqual(checkStack(bad).map(p => p.path), ['/floors/0/members/0/agent/shape', '/floors/0/members/0/agent/colour', '/floors/0/members/1/screen']);
});

test('the painting order, back to front by the station\'s ground: closed, its own floor; one floor out, after the floors it stands in front of; mid-slide, only those it has passed; every floor out', () => {
  const { model } = studio(), geo = stackDocument(model).geo, ROOF = geo.floors.length - 1;
  const floorOf = (id: string) => geo.avatars[id].floor;
  // closed: every agent with its own floor
  for (const [id, j] of Object.entries(agentsAfter(geo, closedPose(geo)))) assert.equal(j, floorOf(id), id);
  // town out: its agents stand in front of switch's front face and the roof's: painted after both. Nobody else moves
  const town = agentsAfter(geo, openPose(geo, 'one', 1));
  for (const id of ['town--mayor', 'town--builder', 'town--painter']) assert.equal(town[id], ROOF, id);
  for (const id of ['engine--kit', 'switch--router', 'studio--gm']) assert.equal(town[id], floorOf(id), id);
  // mid-slide: a quarter of the way the front row has passed the face above, the manager's slot (further back) has not
  const p = closedPose(geo); p[1] = { u: openPose(geo, 'one', 1)[1].u * 0.25, open: 0.25 };
  const mid = agentsAfter(geo, p);
  assert.equal(mid['town--builder'], ROOF); assert.equal(mid['town--mayor'], 1, 'the manager\'s slot, further back, not yet');
  // every floor out (a staircase): each floor's agents stand in front of every floor above it
  const all = agentsAfter(geo, openPose(geo, 'all'));
  assert.equal(all['engine--kit'], ROOF); assert.equal(all['switch--router'], ROOF); assert.equal(all['studio--gm'], ROOF);
  // and the drawing is in that order: town's agents after switch's walls
  const whole = renderStackSvg(model, { theme: THEME, opening: 'one', open: 'town' }), svg = whole.slice(whole.indexOf('<g class="g-blocks">'), whole.indexOf('<g class="g-labels">'));
  assert.ok(svg.indexOf('data-agent="town--mayor"') > svg.lastIndexOf('class="st-f2'), 'town\'s agents painted after switch');
  assert.ok(svg.indexOf('data-agent="engine--kit"') < svg.indexOf('class="st-f1'), 'engine\'s with engine');
});

test('an export that can\'t reorder: each agent that comes in front of a higher floor painted twice, the keyframes showing one or the other', () => {
  const { model } = studio();
  const one = renderStackAnimatedSvg(model, { theme: THEME, opening: 'one' }).svg;
  const late = [...one.matchAll(/data-late="([^"]+)"/g)].map(m => m[1]);
  assert.equal(late.length, 9, 'every agent below the roof can come in front as its floor slides out');
  assert.match(one, /@keyframes st-agl\d+-o\{/); assert.match(one, /@keyframes st-ag\d+-o\{/);
  // (one animated class an element: the copies' opacity is on an inner group, the floor's move on the outer)
  assert.ok(!/class="st-f\d st-agent st-ag\d/.test(one));
  // at rest (closed, reduced motion) the copies are hidden
  assert.match(one, /\.st-agl\d+\{opacity:0\}/);
  const all = renderStackAnimatedSvg(model, { theme: THEME, opening: 'all' }).svg;
  assert.match(all, /\.st-agl\d+\{opacity:1\}/, 'all at rest is open: the copies show');
});

test('stack/1\'s JSON Schema takes the agents\' fields and refuses what checkStack refuses', async () => {
  const { Ajv2020, AJV_OPTIONS } = await import('../src/iso-core/compile-schema.ts');
  const valid = new Ajv2020(AJV_OPTIONS).compile(JSON.parse(read('src/iso-systems/stack/stack-1.schema.json')));
  const { model, objects } = studio();
  const m = applyStatuses(model, objects, { 'town/painter': { screen: 'new', link: 'connecting' } });
  m.agents = { facing: 'turned', mark: 'both', headset: 'boom', band: 0.5, working: 'eyes', size: 1, float: 2 };
  m.floors[0].members![0].agent = { shape: 'dome', colour: '#e2ab8e', mark: 'house' };
  m.states['needs-you'] = { ...m.states['needs-you'], eyes: 'needs-you' };
  assert.ok(valid(m), JSON.stringify(valid.errors));
  for (const bad of [{ ...m, agents: { facing: 'sideways' } }, { ...m, agents: { size: 9 } }]) assert.equal(valid(bad), false);
  const b = structuredClone(m); b.floors[0].members![0].agent = { shape: 'cube' } as never; assert.equal(valid(b), false);
  const c = structuredClone(m); c.floors[0].members![0].screen = 'loud' as never; assert.equal(valid(c), false);
});
