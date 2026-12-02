// (0.43.0) A show over a stack (src/iso-systems/stack/show.ts): show/1's checks; a plan (every step's time, every change's
// moment, the shorthand resolved); what the stack shows at any moment (statuses merged, the opening, the view); a view's frame
// from the geometry at a pose. In Node; the element's playing is in isometric-diagram.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { stackFromSpaces, stackDocument, closedPose, openPose, checkShow, showPlan, showAt, viewBoxOf, msOf, type ShowDoc, type SpaceFacts, type GroupFacts } from '../src/iso-systems/stack/index.ts';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const FACTS = JSON.parse(read('test/fixtures/stack/studio.facts.json')) as { group: GroupFacts; spaces: SpaceFacts[] };
const SHOW = parse(read('test/fixtures/stack/studio.show.yaml')) as ShowDoc;
const { model, objects } = stackFromSpaces(FACTS.group, FACTS.spaces, { words: { emptyDesk: 'desk · empty' }, agents: {} });

test('show/1\'s checks: the studio\'s stories are good; each fault said where it is, an unknown id among them', () => {
  assert.deepEqual(checkShow(SHOW, objects), []);
  const bad = structuredClone(SHOW) as unknown as Record<string, any>;
  bad.show = 2; bad.views.kit.fit = 'engine/nobody'; bad.stories.tour.timeline[0].state = 'nowhere'; bad.stories.tour.timeline[1].opening = 'sideways'; bad.stories.tour.timeline[2].hold = 'soon';
  const p = checkShow(bad, objects).map(x => x.path);
  for (const want of ['/show', '/views/kit/fit', '/stories/tour/timeline/0/state', '/stories/tour/timeline/1/opening', '/stories/tour/timeline/2/hold']) assert.ok(p.includes(want), `${want} in ${p.join(', ')}`);
  assert.deepEqual(checkShow({ show: 1 }).map(x => x.path), ['']);
  assert.equal(msOf('3s', 0), 3000); assert.equal(msOf('800ms', 0), 800); assert.equal(msOf(250, 0), 250); assert.ok(Number.isNaN(msOf('soon', 0)));
});

test('a plan: each step holds 3 s; a then comes a second after; a look\'s name for an object becomes its status', () => {
  const plan = showPlan(SHOW, 'tour', objects);
  assert.equal(plan.title, 'The tour');
  assert.deepEqual(plan.beats.map(b => [b.start, b.end, b.say?.title]), [[0, 3000, 'The studio group'], [3000, 6000, 'Every floor open'], [6000, 9000, 'The engine'], [9000, 12000, 'Back to work']]);
  assert.equal(plan.duration, 12000);
  assert.deepEqual(plan.acts.map(a => a.at), [0, 3000, 6000, 7000, 9000]);
  assert.deepEqual(plan.acts[0].set?.['engine/kit'], { state: 'running', activity: 'working' });
  assert.deepEqual(plan.acts[3].set?.['engine/kit'], { state: 'running', activity: 'waiting' });
  assert.throws(() => showPlan(SHOW, 'nowhere', objects), /no story "nowhere"/);
});

test('at any moment: the statuses set so far (partial on partial), the opening, what is open, the view and when it came', () => {
  const plan = showPlan(SHOW, 'tour', objects);
  const a = showAt(plan, 7500);
  assert.equal(a.step, 2); assert.equal(a.opening, 'one'); assert.equal(a.open, 'engine'); assert.equal(a.view, 'kit'); assert.equal(a.viewSince, 7000); assert.equal(a.prevView, 'engine');
  assert.deepEqual(a.set['engine/kit'], { state: 'running', activity: 'waiting' });
  const b = showAt(plan, 9500);
  assert.equal(b.opening, 'all'); assert.equal(b.open, true); assert.equal(b.view, null);
  assert.deepEqual(b.set['engine/kit'], { state: 'running', activity: 'working', screen: 'attached' });
  const inc = showPlan(SHOW, 'incident', objects), c = showAt(inc, 9100);
  assert.equal((c.set['engine/web'] as { drift?: unknown }).drift, undefined, 'a drift set to null is gone');
  assert.equal((c.set['engine/lead'] as { screen?: string }).screen, 'quiet');
});

test('a view\'s frame from the geometry at a pose: a floor, a member\'s station, the whole drawing; fitted to the aspect; zoomed', () => {
  // (0.49.2) the whole drawing: its own frame where the stack as posed fits in it (closed, as drawn); opened all, the staircase
  // reaches out of the closed frame, and the frame takes it in whole (own, and every floor where the pose puts it)
  const geo = stackDocument(model).geo, own = viewBoxOf(null, geo, model, closedPose(geo), [0, 0, 1, 1], 1.6);
  assert.deepEqual(viewBoxOf(null, geo, model, closedPose(geo), own, 1.6), own, 'closed: its own frame');
  const all = viewBoxOf(null, geo, model, openPose(geo, 'all'), own, 1.6);
  assert.ok(all[0] <= own[0] && all[1] <= own[1] && all[0] + all[2] >= own[0] + own[2] && all[1] + all[3] >= own[1] + own[3] && all[2] > own[2], 'opened all: own, and more');
  assert.ok(Math.abs(all[2] / all[3] - 1.6) < 1e-9, 'fitted to the aspect');
  const floor = viewBoxOf({ fit: 'engine' }, geo, model, openPose(geo, 'one', 0), own, 1.6, objects);
  const kit = viewBoxOf({ fit: 'engine/kit' }, geo, model, openPose(geo, 'one', 0), own, 1.6, objects);
  assert.ok(Math.abs(floor[2] / floor[3] - 1.6) < 1e-9 && Math.abs(kit[2] / kit[3] - 1.6) < 1e-9, 'fitted to the aspect');
  assert.ok(kit[2] < floor[2] && floor[2] < own[2], 'a station closer than its floor, closer than the whole');
  // the floor's frame follows its pose: out, it is lower and further left than in
  const shut = viewBoxOf({ fit: 'engine' }, geo, model, closedPose(geo), own, 1.6, objects);
  assert.ok(floor[0] < shut[0] && floor[1] > shut[1]);
  const z = viewBoxOf({ fit: 'engine/kit', zoom: 2 }, geo, model, closedPose(geo), own, 1.6, objects), k1 = viewBoxOf({ fit: 'engine/kit' }, geo, model, closedPose(geo), own, 1.6, objects);
  assert.ok(Math.abs(z[2] - k1[2] / 2) < 1e-6);
});

// ---------- (0.47.0) a step that changes the building: show/1's `building`, carried through the plan; ids carried across ----------
import { studioSplit } from './fixtures/stack/split.ts';
test('a step\'s building (0.47.0): checked against the buildings given; carried in the plan and at every moment after; a state names one too', async () => {
  const { base, split } = studioSplit();
  const doc: ShowDoc = { show: 1, states: { apart: { building: 'split', open: true } }, timeline: [{ say: 'one', opening: 'all', open: true }, { state: 'apart', set: { 'team/builder': 'needs-you' } }, { building: 'nowhere' as string }] };
  const all = [...base.objects, ...split.objects];
  assert.deepEqual(checkShow(doc, all, ['split']).map(p => p.path), ['/timeline/2/building']);
  assert.deepEqual(checkShow({ ...doc, timeline: doc.timeline!.slice(0, 2) }, all, ['split']), []);
  assert.deepEqual(checkShow({ ...doc, timeline: doc.timeline!.slice(0, 2) }, base.objects, ['split']).map(p => p.path), ['/timeline/1/set/team/builder'], 'an id only in a building: checked against the objects given');
  const plan = showPlan({ ...doc, timeline: doc.timeline!.slice(0, 2) }, undefined, all, ['split']);
  assert.equal(showAt(plan, 100).building, undefined); assert.equal(showAt(plan, 3100).building, 'split'); assert.equal(showAt(plan, 5900).building, 'split');
  // the paint's names across: an id of el.stack's as it is in the building, a link's by each end; one not there: none
  const { ShowPaint } = await import('../src/player/stack-show.ts');
  const { split: sp, base: b, as } = studioSplit(true);
  const paint = new ShowPaint(plan, b.model, b.objects, () => undefined, () => {}, { split: { model: sp.model, objects: sp.objects, as } });
  const there = paint.rename(undefined, 'split'), back = paint.rename('split', undefined);
  assert.deepEqual(['town/builder', 'town/mayor', 'engine/kit', 'town/mayor>town/builder', 'town/builder>town/painter', 'town'].map(there), ['team/builder', 'town/mayor', 'engine/kit', undefined, 'team/builder>team/painter', 'town']);
  // (back: team is gone; builder managed painter only in the split: no such link before)
  assert.deepEqual(['team/builder', 'team/painter', 'team', 'team/builder>team/painter', 'town/mayor>town/mayor'].map(back), ['town/builder', 'town/painter', undefined, undefined, undefined]);
});
