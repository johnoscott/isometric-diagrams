// (0.47.0) The studio split, for the tests of a show's buildings: town's builder and painter leave for a floor of their own
// (team, between town and switch), builder its manager; `as` says what each became.
import { readFileSync } from 'node:fs';
import { stackFromSpaces, type GroupFacts, type SpaceFacts } from '../../../src/iso-systems/stack/index.ts';

const FACTS = JSON.parse(readFileSync(new URL('./studio.facts.json', import.meta.url), 'utf8')) as { group: GroupFacts; spaces: SpaceFacts[] };
export function studioSplit(links = false) {
  const opts = { words: { emptyDesk: 'desk · empty' }, agents: {}, ...(links ? { links: true as const } : {}) };
  const base = stackFromSpaces(FACTS.group, FACTS.spaces, opts);
  const team = ['builder', 'painter'];
  const spaces = FACTS.spaces.map(s => (s.key === 'town' ? { ...s, agents: s.agents.filter(a => !team.includes(a.name)) } : s));
  spaces.splice(2, 0, { key: 'team', title: 'team', agents: [{ name: 'builder', role: 'manager' }, { name: 'painter', role: 'worker' }] });
  const split = stackFromSpaces({ ...FACTS.group, members: ['engine', 'town', 'team', 'switch'] }, spaces, opts);
  return { base, split, as: { 'town/builder': 'team/builder', 'town/painter': 'team/painter' } };
}
