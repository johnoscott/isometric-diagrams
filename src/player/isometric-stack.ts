// (0.45.0) The stack's part of <isometric-diagram>: the live stack (stack-live), shows (stack-show, show), the agent drawing and its
// motion CSS, the object model's statuses. The element loads this module the first time a stack is set (a dynamic import: in the
// package a second file beside isometric-diagram.js, isometric-stack.js; a host's bundler splits it the same way), so a page that
// draws only text or a picture never fetches it. Nothing here runs on loading: it is the element's, and no one else's.

import { stackPicture, paintShown, shapeKey, repose, reopen, patchStatuses, turnAgent, keepLabelsReadable } from './stack-live.ts';
import { ShowPaint, showTimeline } from './stack-show.ts';
import { showPlan, msOf } from '../iso-systems/stack/show.ts';
import { AGENT_MOTION_CSS, registerAgentMarks } from '../iso-systems/stack/agent.ts';
import { LINK_CSS } from '../iso-systems/stack/links.ts';
import { applyStatuses, lookOf, modelIdOf, type ItemStatus, type StackObject } from '../iso-systems/stack/objects.ts';
import { membersOf } from '../iso-systems/stack/paint.ts';
import type { StackModel } from '../iso-systems/stack/model.ts';

/** statuses set on a stack (el.set): { id: status } where a status is a workspace state's item, partial, or a state word of the
 *  model's own. `kept` holds what each item was set to before (partial statuses add to it); it is updated. The new model */
export function statusesOn(stack: StackModel, objects: StackObject[] | undefined, kept: Map<string, ItemStatus>, statuses: Record<string, ItemStatus | string>): StackModel {
  const m = structuredClone(stack) as StackModel, members = membersOf(m);
  const things = new Map<string, { state?: string; screen?: unknown; link?: unknown; ants?: boolean; from?: string }>([...members, ...[...m.floors.flatMap(f => f.resources ?? []), ...(m.roof?.resources ?? [])].map(r => [r.id, r] as const), ...m.floors.map(f => [f.id, f] as const), ...(m.links ?? []).map(l => [`${l.from}>${l.to}`, l] as const)]);
  const words: Record<string, ItemStatus> = {};
  for (const [id, v] of Object.entries(statuses)) {
    const ob = objects?.find(o => o.id === id || o.modelId === id), mid = ob?.modelId ?? modelIdOf(id), x = things.get(mid);
    if (!x) throw new Error(`set(): nothing on the stack is "${id}"`);
    // (0.46.0) a link (`from>to`): whether it marches
    if (mid.includes('>')) { if (typeof v === 'string' || typeof v.ants !== 'boolean') throw new Error(`set(): a link takes { ants: true | false } ("${id}")`); x.ants = v.ants; continue; }
    if (typeof v === 'string') { if (!Object.hasOwn(m.states, v)) throw new Error(`set(): the model's states have no "${v}"`); x.state = v; continue; }
    const was = kept.get(mid) ?? {}, now: ItemStatus = { ...was, ...v };
    if (v.drift === null) delete now.drift;
    kept.set(mid, now);
    if (ob) words[ob.id] = now;
    else { if (v.state !== undefined || v.activity !== undefined || v.drift !== undefined) x.state = lookOf(now); if (now.screen && members.has(mid)) x.screen = now.screen; if (now.link && members.has(mid)) x.link = now.link; }
  }
  return Object.keys(words).length && objects ? applyStatuses(m, objects, words) : m;
}

export { provide } from './stack-engine.ts';
/** the stack's own sheet: the agents' motion and (0.46.0) the links' looks */
export const STACK_CSS = AGENT_MOTION_CSS + LINK_CSS
  // (0.47.0) the selection (el.selected): an agent, a floor's plate or a link, outlined in the host's --stack-selected
  + '.st-agent.st-selected [data-part="body"]{filter:drop-shadow(0 0 2px var(--stack-selected,#2a64d6)) drop-shadow(0 0 5px var(--stack-selected,#2a64d6))}'
  + '[data-part="block"].st-selected{filter:drop-shadow(0 0 3px var(--stack-selected,#2a64d6))}.st-link.st-selected .st-link-line{stroke-opacity:1;stroke-width:3.5}'
  // (0.49.0) the hand: a floor's plate always (a click opens it); an agent and a link while the host listens for select
  + '[data-floor]{cursor:pointer}:host(:state(pickable)) .st-agent,:host(:state(pickable)) .st-link{cursor:pointer}';
export { rebuild } from './stack-live.ts';
export { loadBlock, blockReady } from './stack-block.ts';
export { keepLabelsReadable, stackPicture, paintShown, shapeKey, repose, reopen, patchStatuses, turnAgent, ShowPaint, showTimeline, showPlan, msOf, membersOf, registerAgentMarks };
