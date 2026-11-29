// The stacks page: a neutral stack/1 model (and, 0.38.0, a block of stacks), live (mountStack): its three openings, and buttons that change the model the way
// a host's state stream would (update animates only the difference). What the stack asks of its host is logged below it.
import { mountBlock, mountStack, pickInitialOpen, renderBlockAnimatedSvg, renderStackAnimatedSvg, type BlockModel, type StackModel, type StackMode } from '../src/iso-systems/stack/index.ts';
import THEME from '../themes/default.yaml';
import MODEL from '../test/fixtures/stack/neutral.stack.json' with { type: 'json' };
import BLOCK from '../test/fixtures/stack/neutral.block.json' with { type: 'json' };

const fresh = () => JSON.parse(JSON.stringify(MODEL)) as StackModel;
let model = fresh(), joined = 0;
const host = document.querySelector<HTMLElement>('[data-stacks] .stack')!, log = document.querySelector<HTMLElement>('[data-stacks] .log')!;
const say = (s: string) => { const li = document.createElement('li'); li.textContent = s; log.prepend(li); while (log.children.length > 6) log.lastElementChild!.remove(); };
const stack = mountStack(host, model, {
  theme: THEME as unknown as string, initialOpen: pickInitialOpen(model),
  onOpen: id => say(`open(${id}): the host would open this floor`), onSelect: id => say(`select(${id})`),
});
const mode = (m: StackMode) => { stack.setMode(m); for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m)); };
const change = (what: string, f: (m: StackModel) => void) => { f(model); stack.update(model); say(what); };
const actions: Record<string, () => void> = {
  'needs-you': () => change('a helper needs you', m => { const h = m.floors[2].members!.find(x => x.state !== 'Needs you'); if (h) h.state = 'Needs you'; }),
  'goes-down': () => change('a floor goes down', m => { const f = m.floors.find(x => x.state !== 'Down' && x.kind !== 'base' && x.members?.length); if (f) { f.state = 'Down'; for (const x of f.members ?? []) x.state = 'Stopped'; } }),
  joins: () => change('a helper joins', m => { m.floors[2].members!.push({ id: `h-new${++joined}`, name: `helper ${joined}`, role: 'member', state: 'Working', resources: [{ id: `r-new${joined}`, kind: 'repo', label: `repo ${joined}` }] }); }),
  reset: () => { model = fresh(); joined = 0; stack.update(model); say('reset'); },
};
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) b.addEventListener('click', () => mode(b.dataset.mode as StackMode));
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-act]')) b.addEventListener('click', () => actions[b.dataset.act!]());
// the same stack, exported: one SVG that plays by itself, in the opening chosen
const out = document.querySelector<HTMLImageElement>('[data-stacks-export] img.export')!;
const exportAs = (m: StackMode) => { out.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(renderStackAnimatedSvg(model, { theme: THEME as unknown as string, opening: m }).svg))); };
document.querySelector<HTMLSelectElement>('[data-stacks-export] select.export-mode')!.addEventListener('change', e => exportAs((e.target as HTMLSelectElement).value as StackMode));
exportAs('all');

// (0.38.0) the block: several stacks on one plate, the street in front, the kiosk across it; one building open at a time
const blockHost = document.querySelector<HTMLElement>('[data-block] .stack')!, blockLog = document.querySelector<HTMLElement>('[data-block] .log')!;
const blockSay = (s: string) => { const li = document.createElement('li'); li.textContent = s; blockLog.prepend(li); while (blockLog.children.length > 6) blockLog.lastElementChild!.remove(); };
const block = mountBlock(blockHost, JSON.parse(JSON.stringify(BLOCK)) as BlockModel, {
  theme: THEME as unknown as string, initialOpen: { building: 'ours', floor: 'diagrams' },
  onOpen: (b, f) => blockSay(`open(${b}, ${f}): the host would open this floor`), onSelect: id => blockSay(`select(${id})`),
});
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-block-mode]')) b.addEventListener('click', () => {
  block.setMode(b.dataset.blockMode as StackMode);
  for (const x of document.querySelectorAll<HTMLButtonElement>('[data-block-mode]')) x.setAttribute('aria-pressed', String(x === b));
});

// (0.39.0) the block exported: its buildings opening in turn, as one SVG that plays by itself
const blockOut = document.querySelector<HTMLImageElement>('[data-block] img.export')!;
const exportBlock = (m: StackMode) => { blockOut.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(renderBlockAnimatedSvg(BLOCK as unknown as BlockModel, { theme: THEME as unknown as string, opening: m }).svg))); };
document.querySelector<HTMLSelectElement>('[data-block] select.export-mode')!.addEventListener('change', e => exportBlock((e.target as HTMLSelectElement).value as StackMode));
exportBlock('all');
