// (0.49.0) Two workspaces become a group, for the tests of a block in a show: engine and town, each a building of its own (a
// block, block/1, its floor with its manager and workers), and the same two floors stacked under a roof with the group's manager.
import { studioSplit } from './split.ts';
import type { BlockModel } from '../../../src/iso-systems/stack/block.ts';
import type { StackModel } from '../../../src/iso-systems/stack/model.ts';

export function twoBecomeOne() {
  const base = studioSplit(true).base, m = base.model as StackModel;
  const floors = m.floors.filter(f => f.id === 'engine' || f.id === 'town');
  // the group: those two floors, the roof and its manager
  const group: StackModel = { ...structuredClone(m), floors: structuredClone(floors), links: (m.links ?? []).filter(l => [l.from, l.to].every(e => !e.startsWith('switch'))) };
  // apart: each its own building on one block, its floor the same (ids kept), no roof of the group
  const apart: BlockModel = {
    version: 1, id: 'apart', marking: 'two workspaces', states: m.states, words: m.words, ...(m.agents ? { agents: m.agents } : {}),
    buildings: floors.map(f => ({ id: `${f.id}-ws`, label: f.label, stack: { marking: f.label, floors: [structuredClone(f)] } })),
  };
  return { group, apart, objects: base.objects };
}
