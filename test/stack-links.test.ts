// (0.46.0) A stack's links (src/iso-systems/stack/links.ts): relationships between things on the stack, from a group's facts
// (stackFromSpaces' links: true), checked, drawn between their ends in the pose (a closed floor's end at its lettering, both ends
// closed: not drawn), marching where `ants`, statuses on them, and the schema. In Node; the element's live use (links that move
// with their floors, el.set, a show's step, a click) is in isometric-diagram.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  stackFromSpaces, checkStack, renderStackSvg, renderStackAnimatedSvg, stackDocument, openPose, closedPose, linkPathsIn, linkPaths, linkLook, poseShift, applyStatuses,
  LINK_LOOKS, linkIdOf, type GroupFacts, type SpaceFacts, type StackModel,
} from '../src/iso-systems/stack/index.ts';
import { iso } from '../src/iso-core/kernel.ts';
import { Ajv2020, AJV_OPTIONS } from '../src/iso-core/compile-schema.ts';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const THEME = read('themes/default.yaml');
const FACTS = JSON.parse(read('test/fixtures/stack/studio.facts.json')) as { group: GroupFacts; spaces: SpaceFacts[] };
const GROUP: GroupFacts = { ...FACTS.group, schedules: [{ key: 'nightly', every: 'daily 02:00', prompts: 'studio/gm' }], relations: { directs: { 'engine/lead': ['town/mayor'] }, owners: { 'engine/web': 'engine/kit' } } };
const studio = (links: boolean = true) => stackFromSpaces(GROUP, FACTS.spaces, { words: { emptyDesk: 'desk · empty' }, agents: {}, ...(links ? { links: true as const } : {}) });

test('a group\'s links from its facts: the seats, each manager\'s workers, directs, a schedule\'s prompt, a service\'s owner; each an object; none unless asked', () => {
  const { model, objects } = studio();
  assert.deepEqual(checkStack(model), []);
  const ids = model.links!.map(l => `${l.kind} ${linkIdOf(l)}`);
  for (const want of ['seat studio--gm>engine--lead', 'seat studio--gm>town--mayor', 'seat studio--gm>switch--operator', 'manages engine--lead>engine--kit', 'manages town--mayor>town--painter',
    'manages switch--operator>switch--router', 'directs engine--lead>town--mayor', 'prompts studio--nightly>studio--gm', 'owns engine--web>engine--kit']) assert.ok(ids.includes(want), want);
  assert.equal(ids.length, 12);
  const link = objects.find(o => o.id === 'studio/gm>engine/lead');
  assert.deepEqual(link && [link.kind, link.modelId], ['link', 'studio--gm>engine--lead']);
  assert.deepEqual(model.linkKinds, LINK_LOOKS);
  // a relationship naming nothing on the stack is left out; without links: true, none at all
  const odd = stackFromSpaces({ ...GROUP, relations: { directs: { 'engine/lead': ['nowhere/x'] } } }, FACTS.spaces, { words: { emptyDesk: '-' }, links: { seat: { tone: 'warning' } } });
  assert.ok(!odd.model.links!.some(l => l.kind === 'directs')); assert.equal(odd.model.linkKinds!.seat.tone, 'warning');
  assert.equal(studio(false).model.links, undefined);
  assert.ok(!studio(false).objects.some(o => o.kind === 'link'));
});

test('checkStack refuses a link to nothing, to itself, twice, of no kind; a look that isn\'t one; stack/1\'s schema takes links and refuses the same shapes', () => {
  const { model } = studio();
  const bad = (f: (m: StackModel) => void) => { const m = structuredClone(model); f(m); return checkStack(m).map(p => p.path); };
  assert.deepEqual(bad(m => { m.links![0].to = 'nowhere'; }), ['/links/0/to']);
  assert.deepEqual(bad(m => { m.links![0].to = m.links![0].from; }), ['/links/0/to']);
  assert.deepEqual(bad(m => { m.links!.push({ ...m.links![0] }); }), ['/links/12']);
  assert.deepEqual(bad(m => { m.links![0].kind = ''; }), ['/links/0/kind']);
  assert.deepEqual(bad(m => { m.linkKinds = { seat: { ink: 'grey' } }; }), ['/linkKinds/seat/ink']);
  assert.deepEqual(bad(m => { m.linkKinds = { seat: { dash: 'wavy' as 'solid' } }; }), ['/linkKinds/seat/dash']);
  const valid = new Ajv2020(AJV_OPTIONS).compile(JSON.parse(read('src/iso-systems/stack/stack-1.schema.json')));
  assert.ok(valid(model), JSON.stringify(valid.errors));
  assert.ok(!valid({ ...model, links: [{ from: 'a', to: 'b' }] }), 'a link has a kind');
  assert.ok(!valid({ ...model, linkKinds: { seat: { ink: 'grey' } } }));
});

test('a link is drawn between its ends in the pose: each end where its thing is, moved with its floor; an end on a closed floor at the floor\'s lettering; both closed, not drawn', () => {
  const { model } = studio(), { geo } = stackDocument(model);
  const ends = (d: string) => { const n = d.match(/-?[\d.]+/g)!.map(Number); return [[n[0], n[1]], [n[4], n[5]]]; };
  const at = (id: string, k: number, pose = closedPose(geo)) => { const q = iso(...geo.anchors[id]), s = poseShift(pose, k); return [+(q[0] + s[0]).toFixed(1), +(q[1] + s[1]).toFixed(1)]; };
  const ENGINE = 0, TOWN = 1, ROOF = geo.floors.length - 1;
  // closed: a seat from the roof to a floor's lettering; a manager to its worker (both on one closed floor): not drawn
  const closed = new Map(linkPathsIn(model, geo, closedPose(geo)).map(x => [x.id, x.d]));
  assert.deepEqual(ends(closed.get('studio--gm>engine--lead')!), [at('studio--gm', ROOF), at('engine', ENGINE)]);
  assert.equal(closed.get('engine--lead>engine--kit'), undefined);
  assert.equal(closed.get('engine--lead>town--mayor'), undefined, 'both ends on closed floors');
  // one floor out: its things where they stand, slid with it; the other end still at its closed floor's lettering
  const one = openPose(geo, 'one', ENGINE), out = new Map(linkPathsIn(model, geo, one).map(x => [x.id, x.d]));
  assert.deepEqual(ends(out.get('engine--lead>engine--kit')!), [at('engine--lead', ENGINE, one), at('engine--kit', ENGINE, one)]);
  assert.deepEqual(ends(out.get('engine--lead>town--mayor')!), [at('engine--lead', ENGINE, one), at('town', TOWN, one)]);
  // every floor out: both ends where they stand
  const all = openPose(geo, 'all'), every = new Map(linkPathsIn(model, geo, all).map(x => [x.id, x.d]));
  assert.deepEqual(ends(every.get('engine--lead>town--mayor')!), [at('engine--lead', ENGINE, all), at('town--mayor', TOWN, all)]);
  // the live form takes the slides as they are now (mid-move): the ends follow them
  const half = linkPaths(model, geo, k => (k === ENGINE ? [-20, 10] : [0, 0]), k => k === ENGINE || k === ROOF).find(x => x.id === 'engine--lead>engine--kit')!;
  const q = iso(...geo.anchors['engine--lead']);
  assert.deepEqual(ends(half.d!)[0], [+(q[0] - 20).toFixed(1), +(q[1] + 10).toFixed(1)]);
});

test('the drawing: the links over the building and under the names, each its kind\'s look, marching where ants; an export that moves its floors leaves them out', () => {
  const { model } = studio();
  model.links!.find(l => l.kind === 'seat')!.ants = true;
  const svg = renderStackSvg(model, { theme: THEME, opening: 'all', open: true });
  assert.ok(svg.indexOf('class="st-links"') > svg.indexOf('class="g-blocks"') && svg.indexOf('class="st-links"') < svg.indexOf('class="g-labels"'));
  assert.equal((svg.match(/class="st-link[ "]/g) ?? []).length, 12);
  assert.equal((svg.match(/class="st-link st-ants"/g) ?? []).length, 1);
  assert.match(svg, /data-link="studio--gm&gt;engine--lead" data-kind="seat"/);
  assert.match(svg, /stroke:var\(--stack-link-seat,#7a7f8c\)/);
  assert.match(svg, /@keyframes st-ants/);
  assert.deepEqual(linkLook(model, 'directs'), { ink: 'var(--stack-link-directs,#8a4fd8)', dash: '9 6' });
  assert.deepEqual(linkLook(model, 'unheard-of'), { ink: 'var(--stack-link-unheard-of,#9aa0ab)', dash: '' });
  assert.ok(!renderStackAnimatedSvg(model, { theme: THEME, opening: 'all' }).svg.includes('st-links'));
  // a stack without links draws as before
  const { model: plain } = studio(false);
  assert.ok(!renderStackSvg(plain, { theme: THEME }).includes('st-link'));
});

test('a link\'s status: ants, by its id (from>to), as a group state gives it', () => {
  const { model, objects } = studio();
  const m = applyStatuses(model, objects, { 'studio/gm>engine/lead': { ants: true } });
  assert.equal(m.links!.find(l => linkIdOf(l) === 'studio--gm>engine--lead')!.ants, true);
  assert.equal(model.links!.find(l => linkIdOf(l) === 'studio--gm>engine--lead')!.ants, undefined, 'the model given is not changed');
  assert.equal(applyStatuses(m, objects, { 'studio/gm>engine/lead': { ants: false } }).links!.find(l => linkIdOf(l) === 'studio--gm>engine--lead')!.ants, false);
});
