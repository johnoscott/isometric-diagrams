// <isometric-diagram> (docs/design/MOTION.md, 6.2): a drawing's text in a page, drawn and played, as Mermaid does it. An app on the
// layers: the compiler (the systems pack), the Timeline, the player. One script, nothing fetched, nothing stored, no style element.
// (0.45.0) But for a stack: its part (isometric-stack.ts) is imported the first time one is drawn, a second file beside this one
// in the package, from the same place (a CSP of script-src 'self' takes it).
//
//   <script type="module" src="isometric-diagram.js"></script>
//   <isometric-diagram controls autoplay="visible" loop>
//     <script type="text/yaml"> isodiag: 1 … </script>          (or the text itself, with & and < escaped)
//   </isometric-diagram>
//
// Two drawings, before and after (compare): two scripts of text in it, in that order. See src/iso-viewer/compare.ts.
//
// A host's own marks (registerMarks) are registered with this script's copy of the engine: each bundle has its own. The elements on the
// page are drawn again with them. Enlarged (expand()), the player itself is in a modal dialog of the element's own, and back after:
// it is the same player, so nothing about it changes but its size.

import { compile, type Compiled, type CompiledScene } from '../iso-systems/compile.ts';
import { registerPoser } from '../iso-objects/poses.ts';
import { resolveSvg } from '../iso-objects/resolve.ts';
import { paintMono } from '../iso-objects/mono-paint.ts';
import { iso } from '../iso-core/kernel.ts';
import { bindAnts } from '../iso-objects/bind-ants.ts';
import { bindMotion, motionOfSteps, type BeatInfo, type Timeline } from '../iso-objects/timeline.ts';
import type { MotionDoc } from '../iso-objects/motion-doc.ts';
import { registerMarks as register } from '../iso-objects/assets.ts';
import { h } from '../iso-viewer/dom.ts';
import { compareScenes } from '../iso-objects/diff-compare.ts';
import { COMPARE_CSS, mountCompare, type ComparePlayer } from '../iso-viewer/compare.ts';
import { mountPlayer, playersMoved, PLAY_CSS, type Player } from '../iso-viewer/play.ts';
import type { Transport } from '../iso-viewer/transport.ts';
import type { Played } from '../iso-viewer/play.ts';
import type { StackShown } from './stack-live.ts';
import type { ShowPaint, ShowBuilding } from './stack-show.ts';
import type { ShowDoc } from '../iso-systems/stack/show.ts';
import { parse as parseYaml } from 'yaml';
import type { ItemStatus, StackObject } from '../iso-systems/stack/objects.ts';
import { agentMarksOf, type AgentMark } from '../iso-systems/stack/agent-marks.ts';
import { splitStyles } from '../iso-viewer/picture.ts';
import type { StackModel } from '../iso-systems/stack/model.ts';
import type { StackMode } from '../iso-systems/stack/pose.ts';
import THEME from '../../themes/default.yaml';

const HOST_CSS = ':host{display:block}:host([hidden]){display:none}.iso-play-problem{margin:0;padding:10px 12px;border:1px solid #c9463d;border-radius:8px;color:#c9463d;font:13px/1.5 system-ui,sans-serif;white-space:pre-wrap}'
  + '.iso-frame{position:relative}'
  // (0.40.0) a stack in a box with a height of its own (the host's height): no taller than it, fitted both ways (the svg's own
  // meet); in a box of its own height the percentages are nothing, and it is the width's, as before
  + '.iso-boxed{height:100%}.iso-boxed>.iso-play{height:100%;display:flex;flex-direction:column}.iso-boxed>.iso-play>*{flex:none}'
  + '.iso-boxed>.iso-play>.iso-play-stage{flex:0 1 auto;min-height:0}.iso-boxed>.iso-play>.iso-play-stage svg{max-height:100%}'
  + '.iso-enlarge{position:absolute;top:10px;right:10px;box-sizing:border-box;width:36px;height:36px;display:grid;place-items:center;padding:0;border:1px solid #000;border-radius:10px;background:#fff;color:#000;box-shadow:0 2px 0 #000;cursor:pointer;opacity:0}'
  + '.iso-enlarge[hidden]{display:none}:host(:hover) .iso-enlarge,.iso-enlarge:focus-visible{opacity:1}@media (hover:none){.iso-enlarge{opacity:1}}@media print{.iso-enlarge{display:none}}'
  + '.iso-enlarge:focus-visible,.iso-full-close:focus-visible{outline:2px solid #2a64d6;outline-offset:2px}'
  + '.iso-full{position:fixed;inset:0;box-sizing:border-box;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:72px 16px 16px;background:rgba(12,12,14,.95);overflow:hidden;overscroll-behavior:contain}'
  + '.iso-full[open]{display:flex}.iso-full::backdrop{background:none}'
  + '.iso-full-close{position:absolute;top:16px;right:16px;width:44px;height:44px;padding:0;border:1px solid #000;border-radius:50%;background:#fff;color:#000;font:20px/1 system-ui,sans-serif;cursor:pointer}'
  + ':host([expand="off"]) .iso-zoom,.iso-full .iso-zoom{right:10px}'
  + '.iso-full>.iso-play{flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:auto}.iso-full>.iso-play>*{flex:none}'
  + '.iso-full>.iso-play>.iso-play-stage{flex:1 1 0;min-height:45%;position:relative}.iso-full>.iso-play>.iso-play-stage svg{position:absolute;inset:0;width:100%;height:100%}';
let sheet: CSSStyleSheet | undefined;

// (0.45.0) the stack's part (isometric-stack.ts: the live stack, shows, the agent drawing, statuses), loaded the first time any
// element draws a stack: a page of text or pictures never fetches it. Its motion CSS is a sheet of its own, adopted once loaded
type StackPart = typeof import('./isometric-stack.ts');
let S: StackPart | undefined, loading: Promise<StackPart> | undefined, stackSheet: CSSStyleSheet | undefined;
/** the host's agent marks (registerAgentMarks), kept here: given to the stack's part when it loads, and as they come after */
const agentMarks: Record<string, { light: string; dark?: string }> = {};
const loadStack = (): Promise<StackPart> => (loading ??= import('./isometric-stack.ts').then(m => {
  m.provide({ compile, iso });   // (the package's isometric-stack.js draws with this script's engine)
  m.registerAgentMarks(agentMarks);
  stackSheet = new CSSStyleSheet(); stackSheet.replaceSync(m.STACK_CSS); S = m; return m;
}, e => { loading = undefined; throw e; }));
// (0.50.0) the holder's part (isometric-holder.ts: its poser and marks), loaded the first time a drawing has a holder in it; it
// registers with this script's engine
let holderLoading: Promise<void> | undefined, holderHere = false;
const loadHolder = (): Promise<void> => (holderLoading ??= import('./isometric-holder.ts').then(m => {
  m.provide({ registerPoser, registerMarks: register, resolveSvg, paintMono }); holderHere = true;
}, e => { holderLoading = undefined; throw e; }));
/** whether a drawing's text has a holder in it */
const holds = (t: string) => /\bkind\s*:\s*["']?holder\b/.test(t);
/** the element's sheets: the player's, and while it shows a stack, the stack's */
const sheets = (stack: boolean): CSSStyleSheet[] => (stack && stackSheet ? [sheet!, stackSheet] : [sheet!]);

/** a page with no DOM (a server that imports this) has no elements: the class is there, and does nothing */
const Base = (typeof HTMLElement === 'function' ? HTMLElement : class {}) as typeof HTMLElement;

export class IsometricDiagram extends Base {
  static readonly observedAttributes = ['ambient', 'autoplay', 'compare', 'controls', 'expand', 'label', 'loop', 'mode', 'open', 'opening', 'rate', 'reduced-motion', 'scene', 'story', 'treatment', 'zoom'];
  #source: string | undefined;
  #stack: StackModel | undefined;
  /** (0.42.0) what the stack shows now (drawn, then changed in place), its objects, the statuses set so far, the turns */
  #shown: StackShown | undefined;
  #objects: StackObject[] | undefined;
  readonly #statuses = new Map<string, ItemStatus>();
  /** (0.45.0) statuses set before the stack's part had loaded: applied, in order, once it has */
  #pending: Record<string, ItemStatus | string>[] = [];
  #agentsHeard = false;
  /** (0.43.0) a show over the stack, and its paint */
  #show: ShowDoc | undefined;
  #showPaint: ShowPaint | undefined;
  readonly #painted = new WeakSet<Element>();
  #picture: Picture | undefined;
  /** the picture's own stylesheet, adopted beside the player's */
  #own: CSSStyleSheet | undefined;
  /** what the player shows: a drawing's text, a stack, or a host's picture */
  #kind: 'source' | 'stack' | 'picture' | undefined;
  #theme: string | undefined;
  #motion: MotionDoc | undefined;
  #player: Player | undefined;
  /** the same, where it compares two */
  #compare: ComparePlayer | undefined;
  #before: string | undefined;
  #as: Record<string, string> | undefined;
  #ghosts = true;
  #shadow: ShadowRoot | undefined;
  #due = false;
  #steps = false;
  #media: MediaQueryList | undefined;
  /** what it is drawn in, the button over it, and the dialog it is in while it is enlarged */
  #frame: HTMLElement | undefined;
  #enlarge: HTMLButtonElement | undefined;
  #full: HTMLDialogElement | undefined;
  #back: HTMLElement | undefined;
  #still = false;
  static readonly #live = new Set<IsometricDiagram>();
  /** every one on the page, drawn again (its place in its motion kept) */
  static redraw(marks = false): void { for (const el of IsometricDiagram.#live) { if (marks) el.#remarked = true; el.#later(); } }
  /** (0.45.0) marks changed since it was drawn: a stack is drawn anew, not changed in place */
  #remarked = false;

  /** the drawing's text: the property when set, else what is written in the element */
  get source(): string {
    if (this.#source !== undefined) return this.#source;
    const all = this.#scripts();
    // (compared, the second is the drawing and the first what it was)
    return dedent((this.hasAttribute('compare') ? all[1]?.textContent : all[0]?.textContent ?? this.textContent) ?? '');
  }
  set source(v: string) { this.#source = v; this.#later(); }
  #scripts(): HTMLElement[] { return [...this.querySelectorAll<HTMLElement>('script[type="text/yaml"],script[type="application/yaml"]')]; }
  /** (compare) the text of the drawing before: the property when set, else the first script in the element */
  get sourceBefore(): string { return this.#before ?? dedent(this.#scripts()[0]?.textContent ?? ''); }
  set sourceBefore(v: string) { this.#before = v; this.#later(); }
  /** (compare) ids renamed: the old one to the new */
  get as(): Record<string, string> | undefined { return this.#as; }
  set as(v: Record<string, string> | undefined) { this.#as = v; this.#later(); }
  /** (compare) whether what was removed stays as a ghost (default: it does) */
  get ghosts(): boolean { return this.#ghosts; }
  set ghosts(v: boolean) { this.#ghosts = v; this.#later(); }
  /** (0.40.0) a stack/1 model, drawn as renderStackSvg draws it (its lettering, badges, avatars, theme), in the opening the
   *  attributes ask for: `opening` one, drawers or all (default one), `open` (no value: the whole opening; a floor's id: that
   *  floor, in one). Set, it is drawn instead of the text; undefined, the text again */
  get stack(): StackModel | undefined { return this.#stack; }
  set stack(v: StackModel | undefined) { this.#stack = v; this.#statuses.clear(); this.#pending = []; if (v) this.#picture = undefined; this.#later(); }
  /** (0.42.0) the objects on the stack (stackFromSpaces gives them): el.set() then names objects by their ids (`engine/kit`)
   *  and counts each floor's problems. Without them el.set() names the model's own ids (`engine--kit` or `engine/kit`) */
  get objects(): StackObject[] | undefined { return this.#objects; }
  set objects(v: StackObject[] | undefined) { this.#objects = v; }
  /** (0.42.0) Statuses, live: { id: status } where a status is a workspace state's item (state, activity, drift; and an agent's
   *  screen and chat light), partial (what it doesn't say stays), or a state word of the model's own. What changes is swapped
   *  in place, crossfading (at once under reduced motion); nothing else moves. */
  set(statuses: Record<string, ItemStatus | string>): void {
    if (!this.#stack) throw new Error('set(): there is no stack (el.stack) to set statuses on');
    // (0.45.0) before the stack's part has loaded, kept and applied once it has; a fault then is said as any other
    if (!S) { this.#pending.push(statuses); this.#later(); return; }
    this.#stack = S.statusesOn(this.#stack, this.#objects, this.#statuses, statuses);
    this.#later();
  }
  /** (0.43.0) a show over the stack (show/1: states, views, a timeline or stories; YAML or JSON text, or the object): played
   *  with the transport (`controls`, `autoplay`, `loop`), the `story` attribute choosing a story, `#step=N` with `links` */
  /** (0.47.0) the buildings a show switches to (a step's `building:`), by name: { model, objects, as } (as: what each of el.stack's
   *  objects became in it, object ids old → new). The floors and members found in both move from one to the other; statuses and
   *  the selection carry across by `as` */
  get buildings(): Record<string, ShowBuilding> { return this.#buildings; }
  set buildings(v: Record<string, ShowBuilding> | undefined) { this.#buildings = v ?? {}; this.#end(); this.#later(); }
  #buildings: Record<string, ShowBuilding> = {};
  /** (0.47.0) what is selected: an object's id (or the model's, without objects), marked in the drawing; set by a click (select),
   *  or by the host; undefined: nothing. A show that moves to another building carries it there (by `as`) */
  get selected(): string | undefined { return this.#selected; }
  set selected(v: string | undefined) { this.#selected = v; this.#mark(); }
  #selected: string | undefined;
  /** the objects shown now (a show's building's, else el.objects) */
  #nowObjects(): StackObject[] | undefined { return this.#showPaint?.objects ?? this.#objects; }
  /** the selection marked in the drawing: its agent, its floor's plate, or its link */
  #mark() {
    const root = this.#shadow?.querySelector('.iso-play-stage svg'), s = this.#shown; if (!root || !s || this.#kind !== 'stack') return;
    for (const e of Array.from(root.querySelectorAll('.st-selected'))) e.classList.remove('st-selected');
    if (this.#selected === undefined) return;
    const mid = this.#nowObjects()?.find(o => o.id === this.#selected)?.modelId ?? this.#selected.replace(/\//g, '--'), q = CSS.escape(mid);
    root.querySelector(`.g-blocks > .st-agent[data-agent="${q}"], [data-item="${q}"][data-part="block"], .st-link[data-link="${q}"]`)?.classList.add('st-selected');
  }
  get show(): ShowDoc | undefined { return this.#show; }
  set show(v: ShowDoc | string | undefined) { this.#show = typeof v === 'string' ? parseYaml(v) as ShowDoc : v; this.#end(); this.#later(); }
  /** (0.43.0) a show's step (from 1) or a time ('6s', '800ms') */
  seek(to: number | string): void {
    const tr = this.#player?.transport; if (!tr) return;
    if (typeof to === 'number') { const b = tr.timeline.beats[Math.max(0, Math.min(tr.timeline.beats.length - 1, to - 1))]; if (b) tr.seek(b.start); }
    else { const ms = S ? S.msOf(to, NaN) : NaN; if (!Number.isNaN(ms)) tr.seek(ms); }
  }
  /** (0.41.0) a host's own SVG picture and its CSS (a space's: renderParts from space-render.js), shown with the element's fit,
   *  zoom, pan and Enlarge. Its style elements and style attributes are taken out and put on as CSSOM, so a page that takes no
   *  inline style shows it. Set, it is shown instead of a stack or the text (the last set of stack and picture wins) */
  get picture(): Picture | undefined { return this.#picture; }
  set picture(v: Picture | undefined) { this.#picture = v; if (v) this.#stack = undefined; this.#later(); }
  /** the theme's text (default: the engine's) */
  get theme(): string { return this.#theme ?? THEME; }
  set theme(v: string | undefined) { this.#theme = v; this.#later(); }
  /** the motion (default: the scene's own in the file, or its steps) */
  get motion(): MotionDoc | undefined { return this.#motion; }
  set motion(v: MotionDoc | undefined) { this.#motion = v; this.#later(); }
  /** once drawn: play, pause, seek, beats, the ambient switch */
  get transport(): Transport | undefined { return this.#player?.transport; }

  connectedCallback() {
    IsometricDiagram.#live.add(this);
    this.#shadow ??= this.attachShadow({ mode: 'open' });
    sheet ??= (() => { const s = new CSSStyleSheet(); s.replaceSync(PLAY_CSS + COMPARE_CSS + HOST_CSS); return s; })();
    this.#shadow.adoptedStyleSheets = sheets(this.#kind === 'stack');
    if (!this.#agentsHeard) { this.#agentsHeard = true; this.#hearAgents(this.#shadow); }
    this.#media = matchMedia('(prefers-color-scheme: dark)');
    this.#media.addEventListener('change', this.#later);
    // (while the page is still being read, what is in the element may not all be there yet)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', this.#later, { once: true }); else this.#later();
  }
  disconnectedCallback() {
    IsometricDiagram.#live.delete(this);
    this.#restore(false);
    this.#media?.removeEventListener('change', this.#later);
    document.removeEventListener('DOMContentLoaded', this.#later);
    this.#end();
  }
  #end() { this.#player?.dispose(); this.#player = undefined; this.#compare = undefined; }
  attributeChangedCallback(name: string, was: string | null, now: string | null) {
    const tr = this.#player?.transport;
    if (was === now) return;
    if (name === 'expand') { if (!this.#may()) this.collapse(); this.#corner(); return; }
    if (!tr) { this.#later(); return; }
    // what the transport takes as it plays; the rest is drawn again
    if ((name === 'loop' || name === 'ambient') && this.#compare) return;
    if (name === 'loop') tr.loop = now !== null;
    else if (name === 'rate') tr.rate = rateOf(now);
    else if (name === 'ambient') tr.ambient = now === null ? tr.timeline.ambient === 'on' : now !== 'off';
    else { if (name !== 'mode' && name !== 'scene' && name !== 'treatment' && name !== 'open' && name !== 'opening') this.#end(); this.#later(); }
  }
  /** once, after everything set together */
  readonly #later = () => {
    if (this.#due || !this.isConnected) return;
    this.#due = true;
    queueMicrotask(() => { this.#due = false; if (this.isConnected) this.#draw(); });
  };

  #draw() {
    const root = this.#shadow!, mode = this.#mode();
    if (!this.#stack && !this.#picture && this.#source === undefined) this.#bundle();
    if (this.#stack) { if (S) this.#drawStack(mode); else this.#loadStack(); return; }
    if (this.#picture) { this.#drawPicture(); return; }
    if (this.#kind === 'stack' || this.#kind === 'picture') this.#end();
    this.#adopt('');
    this.#kind = 'source';
    // (a holder's part first, the first time a drawing has one)
    if (!holderHere && (holds(this.source) || (this.hasAttribute('compare') && holds(this.sourceBefore)))) {
      loadHolder().then(() => this.#later(), e => this.#problem(new Error(`the holder's part did not load (isometric-holder.js, beside isometric-diagram.js): ${(e as Error).message}`)));
      return;
    }
    if (this.hasAttribute('compare')) { this.#drawCompare(mode); return; }
    let drawn: { c: Compiled; s: CompiledScene; tl?: Timeline; steps: boolean };
    try { drawn = read(this.source, this.theme, mode, this.getAttribute('scene'), this.#motion, this.getAttribute('treatment')); } catch (e) {
      this.#problem(e as Error);
      return;
    }
    // (the drawing's own steps have marks of their own, which another document hasn't)
    if (this.#player && this.#steps !== drawn.steps) this.#end();
    this.#steps = drawn.steps;
    if (this.#player) { this.#player.set(drawn.s, drawn.tl, mode); return; }
    // (while it is enlarged, what is mounted anew goes there)
    if (!this.#full?.open) { this.#frame = h('div', { class: 'iso-frame' }); root.replaceChildren(this.#frame); this.#enlarge = undefined; }
    const at = this.getAttribute('autoplay'), link = linkOf(this.hasAttribute('links') ? location.hash : '', drawn.tl);
    this.#still = !!link?.still;
    this.#name = this.getAttribute('label') ?? drawn.s.raw.title ?? drawn.c.doc?.title ?? 'Diagram';
    this.#player = mountPlayer(this.#full?.open ? this.#full : this.#frame!, {
      scene: drawn.s, timeline: drawn.tl, mode, steps: drawn.steps, label: this.#name,
      zoom: this.getAttribute('zoom') !== 'off', controls: this.hasAttribute('controls'), loop: this.hasAttribute('loop'), rate: rateOf(this.getAttribute('rate')),
      autoplay: link ? false : at === 'visible' ? 'visible' : at !== null,
      ...(this.getAttribute('ambient') === null ? {} : { ambient: this.getAttribute('ambient') === 'off' ? 'off' as const : 'on' as const }),
      reducedMotion: this.getAttribute('reduced-motion') === 'respect' ? 'respect' : 'ignore',
    });
    const tr = this.#player.transport, tell = (type: string, detail?: unknown) => this.dispatchEvent(new CustomEvent(type, { detail }));
    tr.on('beat', (beat: BeatInfo, how) => tell('beat', { beat, how }));
    for (const k of ['play', 'pause', 'end', 'loop'] as const) tr.on(k, () => tell(k));
    if (link) { if (link.still) this.#player.freeze(link.at); else tr.seek(link.at); }
    this.#corner();
    tell('isometric-ready');
  }

  /** (0.49.0) a show inline: the element's script holds a show bundle, { stack, objects?, buildings?, show } (YAML or JSON), not a
   *  drawing; taken as if the host had set el.stack, el.objects, el.buildings and el.show. A page that only inlines what it shows
   *  (a blog's diagram block) plays a show with no script of its own */
  #bundleText: string | undefined;
  #bundle() {
    const t = dedent(this.#scripts()[0]?.textContent ?? ''); if (t === this.#bundleText) return;
    this.#bundleText = t;
    if (!/^show\s*:/m.test(t) || !/^stack\s*:/m.test(t)) return;
    let b: { stack?: StackModel; objects?: StackObject[]; buildings?: Record<string, ShowBuilding>; show?: ShowDoc | string } | undefined;
    try { b = parseYaml(t) as typeof b; } catch { return; }
    if (!b || typeof b !== 'object' || !b.stack || !b.show) return;
    this.#objects = b.objects; this.#buildings = b.buildings ?? {};
    this.#show = typeof b.show === 'string' ? parseYaml(b.show) as ShowDoc : b.show;
    this.#stack = b.stack; this.#statuses.clear(); this.#pending = [];
  }
  /** (0.45.0) the stack's part, loaded; then the statuses set meanwhile, and the stack drawn */
  #loadStack() {
    loadStack().then(() => {
      const sets = this.#pending; this.#pending = [];
      try { for (const x of sets) if (this.#stack) this.#stack = S!.statusesOn(this.#stack, this.#objects, this.#statuses, x); } catch (e) { this.#problem(e as Error); return; }
      this.#later();
    }, e => { if (this.#stack) this.#problem(new Error(`the stack's part did not load (isometric-stack.js, beside isometric-diagram.js): ${(e as Error).message}`)); });
  }
  /** (0.40.0) a stack, painted, in the player: nothing plays; the player's fit, zoom, pan and expand */
  #drawStack(mode: 'light' | 'dark') {
    // (0.42.0) the same stack, the same opening, mode and theme, its shape unchanged: changed in place (a new open moves the
    // floors there; new statuses swap what they change); anything else is drawn anew
    const s = this.#shown, root = this.#shadow?.querySelector('.iso-play-stage svg'), remarked = this.#remarked;
    this.#remarked = false;
    // (0.43.0) a new opening, the same model: its drawing swapped in place, the floors moved from where they were
    if (!remarked && !this.#show && this.#player && this.#kind === 'stack' && s && root && s.mode === mode && s.theme === this.theme && s.opening !== (this.getAttribute('opening') ?? 'one') && S!.shapeKey(s.model) === S!.shapeKey(this.#stack!) && OPENINGS.includes(this.getAttribute('opening') as StackMode ?? 'one')) {
      try { S!.reopen(root, s, this.#stack!, (this.getAttribute('opening') ?? 'one') as StackMode, openOf(this.getAttribute('open'))); } catch (e) { this.#problem(e as Error); }
      return;
    }
    if (!remarked && !this.#show && this.#player && this.#kind === 'stack' && s && root && s.mode === mode && s.theme === this.theme && s.opening === (this.getAttribute('opening') ?? 'one') && S!.shapeKey(s.model) === S!.shapeKey(this.#stack!)) {
      try {
        const open = openOf(this.getAttribute('open'));
        if (s.model !== this.#stack) S!.patchStatuses(root, s, this.#stack!);
        if (s.open !== open) S!.repose(root, s, open);
        this.#mark();
        return;
      } catch (e) { this.#problem(e as Error); return; }
    }
    let played: Played;
    try { played = this.#stackPlayed(mode); } catch (e) { this.#problem(e as Error); return; }
    if (this.#kind !== 'stack' || this.hasAttribute('compare')) this.#end();
    this.#kind = 'stack';
    this.#adopt('', true);
    if (this.#player) { this.#showPaint?.reset(); this.#player.set(played, undefined, mode); return; }
    if (!this.#full?.open) { this.#frame = h('div', { class: 'iso-frame' }); this.#shadow!.replaceChildren(this.#frame); this.#enlarge = undefined; }
    this.#still = false;
    this.#frame!.classList.add('iso-boxed');
    this.#name = this.getAttribute('label') ?? this.#stack!.marking ?? 'Stack';
    // (0.43.0) a show: its plan as the player's timeline, its paint over the stack's
    let tl: ReturnType<StackPart['showTimeline']> | undefined;
    // (0.49.0) a show with a block among its buildings: the block part loaded first (once), then drawn
    if (this.#show && !S!.blockReady() && Object.values(this.#buildings).some(b => 'block' in b && b.block)) {
      S!.loadBlock().then(() => { this.#end(); this.#later(); }, e => this.#problem(new Error(`the block part did not load (isometric-block.js, beside isometric-stack.js): ${(e as Error).message}`)));
      this.#end(); return;
    }
    if (this.#show) {
      try {
        const names = Object.keys(this.#buildings), all = [...(this.#objects ?? []), ...Object.values(this.#buildings).flatMap(b => b.objects ?? [])];
        const plan = S!.showPlan(this.#show, this.getAttribute('story') ?? undefined, this.#objects ? all : undefined, names);
        tl = S!.showTimeline(plan);
        const story = this.getAttribute('story');
        this.#showPaint = new S!.ShowPaint(plan, this.#stack!, this.#objects, () => this.#shown, i => this.dispatchEvent(new CustomEvent('step', { detail: { index: i, step: i + 1, ...(story ? { story } : {}) } })), this.#buildings, (_to, carry) => this.#carry(carry));
      } catch (e) { this.#problem(e as Error); return; }
    } else this.#showPaint = undefined;
    const link = tl && this.hasAttribute('links') ? linkOf(location.hash, tl) : undefined, at = this.getAttribute('autoplay');
    this.#player = mountPlayer(this.#full?.open ? this.#full : this.#frame!, {
      scene: played, mode, label: this.#name, zoom: this.getAttribute('zoom') !== 'off',
      ...(tl ? { timeline: tl, controls: this.hasAttribute('controls'), loop: this.hasAttribute('loop'), autoplay: link ? false : at === 'visible' ? 'visible' as const : at !== null } : { controls: false, autoplay: false }),
    });
    if (tl) { const tr = this.#player.transport, tell = (type: string, detail?: unknown) => this.dispatchEvent(new CustomEvent(type, { detail })); for (const k of ['play', 'pause', 'end', 'loop'] as const) tr.on(k, () => tell(k)); tr.on('play', () => this.#showPaint?.reset()); if (link) tr.seek(link.at); }
    this.#corner();
    this.dispatchEvent(new CustomEvent('isometric-ready'));
  }
  /** a stack as the player shows it: renderStackSvg's picture, at its own view; nothing plays. (No style element and no style
   *  attributes: the element's page may take no inline style; its styles go on as CSSOM.) Its paint puts on the pose shown now */
  #stackPlayed(mode: 'light' | 'dark'): Played {
    const m = this.#stack!, opening = this.getAttribute('opening'), how = (opening ?? 'one') as StackMode;
    if (!OPENINGS.includes(how)) throw new Error(`no opening "${opening}" (there is ${OPENINGS.join(', ')})`);
    const { svg, shown } = S!.stackPicture(m, this.theme, mode, how, openOf(this.getAttribute('open')));
    const vb = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg);
    if (!vb) throw new Error('the stack has no view');
    this.#shown = shown;
    return { id: `stack:${m.id}`, rendered: { svg, viewBox: vb.slice(1).map(Number) } as unknown as Played['rendered'], paint: (root, t) => {
      if (!this.#shown) return;
      // (a show paints its own pose and camera; the stack's styles go on once a picture)
      if (!this.#showPaint || !this.#painted.has(root)) { S!.paintShown(root, this.#shown); this.#painted.add(root); }
      this.#showPaint?.paint(root, t ?? 0, !!this.#player?.transport.playing);
      // (0.45.0) its words readable at the scale it is shown at, now and on every resize, zoom or camera move
      S!.keepLabelsReadable(root);
      this.#mark();
    } };
  }
  /** (0.49.0) an agent turned toward the viewer (true) or back to its own facing: the hover turn, for a host that walks the
   *  agents (a card's next and previous). id: an object's id or the model's */
  turnAgent(id: string, toward: boolean): void { this.#turn(this.#modelIdOf(id), toward); }
  #turn(mid: string, toward: boolean) { const r = this.#shadow?.querySelector('.iso-play-stage svg'); if (r && this.#shown && this.#kind === 'stack' && !r.hasAttribute('data-block')) S!.turnAgent(r, this.#shown, mid, toward); }
  #modelIdOf(id: string): string { return this.#nowObjects()?.find(o => o.id === id)?.modelId ?? id.replace(/\//g, '--'); }
  /** (0.49.0) where an agent is on the page now: its box (client px), and its screen's top corner (the end further right) with
   *  the screen's plane as a unit vector across the page (the corner a host's UI can come out of); undefined if it isn't drawn.
   *  id: an object's id or the model's */
  agentBox(id: string): { id: string; modelId: string; rect: { x: number; y: number; width: number; height: number }; screen?: { corner: [number, number]; plane: [number, number] }; eyes?: string; chat?: string } | undefined {
    const mid = this.#modelIdOf(id), g = this.#shadow?.querySelector(`.iso-play-stage svg .g-blocks > .st-agent[data-agent="${CSS.escape(mid)}"]`);
    if (!g || this.#kind !== 'stack') return undefined;
    const r = g.getBoundingClientRect(); if (!r.width) return undefined;
    const ob = this.#nowObjects()?.find(o => o.modelId === mid), sc = g.querySelector('[data-part="screen"]')?.getBoundingClientRect();
    // (the screen stands along the plinth's back edge, in the plane along x: its top edge falls tan 30° of its width to the right)
    const screen = sc && sc.width > 0 ? { corner: [sc.right, sc.top + sc.width * Math.tan(Math.PI / 6)] as [number, number], plane: [Math.cos(Math.PI / 6), 0.5] as [number, number] } : undefined;
    // (and what it shows now: its eyes, the state, and its screen's conversation, so a host's card says what the drawing says)
    return { id: ob?.id ?? mid, modelId: mid, rect: { x: r.x, y: r.y, width: r.width, height: r.height }, ...(screen ? { screen } : {}), eyes: g.getAttribute('data-eyes') ?? undefined, chat: g.getAttribute('data-screen') ?? undefined };
  }
  /** (0.49.0) the hand: while a host listens for `select`, what selects shows it (a CSS state, :state(pickable)) */
  #picks = 0;
  #internals: ElementInternals | undefined;
  override addEventListener(type: string, l: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, l as EventListenerOrEventListenerObject, o);
    if (type === 'select' && l) { this.#picks++; this.#pickable(true); }
  }
  override removeEventListener(type: string, l: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, l as EventListenerOrEventListenerObject, o);
    if (type === 'select' && l) { this.#picks = Math.max(0, this.#picks - 1); if (!this.#picks) this.#pickable(false); }
  }
  #pickable(on: boolean) {
    try { this.#internals ??= this.attachInternals(); const st = this.#internals.states as unknown as Set<string>; if (on) st.add('pickable'); else st.delete('pickable'); } catch { /* (an engine without custom states: the arrow stays) */ }
  }
  /** (0.42.0) an agent turns toward the viewer while pointed at or focused, and back half a second after */
  #hearAgents(root: ShadowRoot) {
    const back = new Map<string, ReturnType<typeof setTimeout>>();
    let over: string | undefined;
    const idOf = (e: Event) => ((e.composedPath()[0] as Element).closest?.('.st-agent[data-agent]')?.getAttribute('data-agent')) ?? undefined;
    const svg = () => root.querySelector('.iso-play-stage svg');
    const turn = (id: string, toward: boolean) => this.#turn(id, toward);
    // (0.49.0) agententer / agentleave: a host's own UI over the agents (a card, a tooltip) knows where the agent is
    const tell = (type: 'agententer' | 'agentleave', id: string, via: 'pointer' | 'focus') => { const box = this.agentBox(id); if (box) this.dispatchEvent(new CustomEvent(type, { detail: { ...box, via } })); };
    const enter = (id: string, via: 'pointer' | 'focus') => { clearTimeout(back.get(id)); turn(id, true); tell('agententer', id, via); };
    const leave = (id: string, via: 'pointer' | 'focus') => { clearTimeout(back.get(id)); back.set(id, setTimeout(() => turn(id, false), 500)); tell('agentleave', id, via); };
    root.addEventListener('pointerover', e => { const id = idOf(e); if (id === over) return; if (over) leave(over, 'pointer'); over = id; if (id) enter(id, 'pointer'); });
    this.addEventListener('pointerleave', () => { if (over) leave(over, 'pointer'); over = undefined; });
    root.addEventListener('focusin', e => { const id = idOf(e); if (id) enter(id, 'focus'); });
    root.addEventListener('focusout', e => { const id = idOf(e); if (id) leave(id, 'focus'); });
    // (0.44.0) clicks and keys: an agent selects; a floor selects and opens or closes; a click pauses a playing show
    // (what was pressed is read at the press: an agent pointed at turns, and its parts are drawn anew under the pointer, so
    //  the browser's own click, which wants the same element pressed and let go, may never come)
    let down: { x: number; y: number; what: ReturnType<IsometricDiagram['what']> } | undefined;
    root.addEventListener('pointerdown', e => {
      const p = e as PointerEvent, t = p.composedPath()[0] as Element;
      down = this.#kind === 'stack' && this.#shown && p.button === 0 && t.closest?.('.iso-play-stage svg') ? { x: p.clientX, y: p.clientY, what: this.what(t) } : undefined;
    });
    root.addEventListener('pointerup', e => {
      const p = e as PointerEvent, d = down; down = undefined;
      if (!d || Math.hypot(p.clientX - d.x, p.clientY - d.y) > 6) return;   // (a drag: the reader's pan)
      if (this.#showPaint && this.#player?.transport.playing) this.#player.transport.pause();
      this.#act(d.what);
    });
    root.addEventListener('keydown', e => {
      const k = e as KeyboardEvent, t = k.composedPath()[0] as Element;
      if (this.#kind !== 'stack' || !this.#shown || !t.closest?.('.iso-play-stage svg')) return;
      if (k.key === 'Escape') { if (this.#shown.open !== undefined) { this.#openFloor(undefined); k.preventDefault(); } return; }
      if ((k.key === 'Enter' || k.key === ' ') && (t.hasAttribute('data-floor') || t.closest('[data-agent]'))) { this.#act(this.what(t)); k.preventDefault(); }
    });
  }
  /** (0.44.0) what a press or a key is on: an agent (or its plinth: a member), or a floor */
  private what(t: Element): { member: string } | { floor: number } | { link: string } | undefined {
    const s = this.#shown; if (!s) return undefined;
    // (0.46.0) a link (its wide line)
    const ln = t.closest('.st-link[data-link]')?.getAttribute('data-link'); if (ln) return { link: ln };
    const geo = s.geo, ROOF = geo.floors.length - 1;
    const ag = t.closest('[data-agent]')?.getAttribute('data-agent') ?? t.closest('[data-ring],[data-glyph],[data-item]')?.getAttribute('data-item')?.replace(/-(plinth|badge)$/, '');
    if (ag && Object.hasOwn(geo.avatars, ag)) return { member: ag };
    const k = Number(t.closest('[data-floor]')?.getAttribute('data-floor') ?? /\bst-f(\d+)\b/.exec(t.closest('[class*="st-f"]')?.getAttribute('class') ?? '')?.[1] ?? NaN);
    return Number.isInteger(k) && k < ROOF ? { floor: k } : undefined;
  }
  /** (0.44.0) what it does: a member, selected; a floor, selected and opened or closed */
  #act(w: { member: string } | { floor: number } | { link: string } | undefined) {
    const s = this.#shown; if (!s || !w) return;
    const tell = (modelId: string, kind: string) => { const ob = this.#nowObjects()?.find(o => o.modelId === modelId); this.#selected = ob?.id ?? modelId; this.#mark(); this.dispatchEvent(new CustomEvent('select', { detail: { id: ob?.id ?? modelId, modelId, kind: ob?.kind ?? kind } })); };
    if ('link' in w) { tell(w.link, 'link'); return; }
    if ('member' in w) { const x = S!.membersOf(s.model).get(w.member); tell(w.member, x?.role === 'manager' ? 'manager' : 'worker'); return; }
    const id = s.geo.floors[w.floor];
    tell(id, 'workspace');
    this.#openFloor(s.opening === 'one' ? (s.open === id ? undefined : id) : s.open === undefined ? true : undefined);
  }
  /** (0.47.0) a show moved to another building: the selection as it is named there (select again, carried: true); or, not in it,
   *  nothing selected (select with id undefined) */
  #carry(rename: (id: string) => string | undefined) {
    const was = this.#selected; if (was === undefined) return;
    const now = rename(was); this.#selected = now; this.#mark();
    if (now === was) return;
    const ob = now !== undefined ? this.#nowObjects()?.find(o => o.id === now) : undefined;
    this.dispatchEvent(new CustomEvent('select', { detail: now === undefined ? { id: undefined, carried: true } : { id: now, modelId: ob?.modelId ?? now.replace(/\//g, '--'), kind: ob?.kind, carried: true } }));
  }
  /** (0.44.0) a floor out (one), the whole opening (all, drawers) or closed: the open attribute (a show's own stack moved in place) */
  #openFloor(open: string | true | undefined) {
    const s = this.#shown; if (!s) return;
    if (this.#showPaint) { const root = this.#shadow?.querySelector('.iso-play-stage svg'); if (root) S!.repose(root, s, open); return; }
    if (open === undefined) this.removeAttribute('open'); else this.setAttribute('open', open === true ? '' : open);
  }
  /** (0.41.0) a host's picture: nothing plays, no controls; its CSS adopted, its style attributes as CSSOM */
  #drawPicture() {
    const p = this.#picture!;
    let played: Played;
    try {
      if (typeof p.svg !== 'string') throw new Error('a picture is { svg, css? }: its SVG as text');
      const split = splitStyles(p.svg, p.css ?? ''), vb = /<svg\b[^>]*?\sviewBox="\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([\d.eE]+)[\s,]+([\d.eE]+)\s*"/.exec(split.svg);
      if (!vb) throw new Error('the picture has no viewBox: its <svg> needs one');
      this.#adopt(split.css);
      played = { id: `picture:${vb.slice(1).join(' ')}`, rendered: { svg: split.svg, viewBox: vb.slice(1).map(Number) } as unknown as Played['rendered'], paint: root => split.style(root) };
    } catch (e) { this.#problem(e as Error); return; }
    if (this.#kind !== 'picture' || this.hasAttribute('compare')) this.#end();
    this.#kind = 'picture';
    const mode = this.#mode();
    if (this.#player) { this.#player.set(played, undefined, mode); return; }
    if (!this.#full?.open) { this.#frame = h('div', { class: 'iso-frame iso-boxed' }); this.#shadow!.replaceChildren(this.#frame); this.#enlarge = undefined; }
    this.#still = false;
    this.#name = this.getAttribute('label') ?? p.label ?? /<svg\b[^>]*?\saria-label="([^"]*)"/.exec(p.svg)?.[1] ?? 'Picture';
    this.#player = mountPlayer(this.#full?.open ? this.#full : this.#frame!, {
      scene: played, mode, label: this.#name, zoom: this.getAttribute('zoom') !== 'off', controls: false, autoplay: false,
    });
    this.#corner();
    this.dispatchEvent(new CustomEvent('isometric-ready'));
  }
  /** the picture's CSS, adopted beside the player's (none: the player's alone) */
  #adopt(css: string, stack = false) {
    if (!this.#shadow) return;
    if (css) { this.#own ??= new CSSStyleSheet(); this.#own.replaceSync(css); }
    this.#shadow.adoptedStyleSheets = css ? [...sheets(stack), this.#own!] : sheets(stack);
  }

  /** a fault, in words in its place */
  #problem(e: Error) {
    this.#restore(true);
    this.#end();
    const p = document.createElement('p');
    p.className = 'iso-play-problem'; p.setAttribute('role', 'alert'); p.textContent = e.message;
    this.#shadow!.replaceChildren(p);
    this.dispatchEvent(new CustomEvent('isometric-error', { detail: e.message }));
  }
  /** two drawings, before and after: neither's own motion, steps or ants play */
  #drawCompare(mode: 'light' | 'dark') {
    const root = this.#shadow!, part = (which: string, text: string) => { try { return compiled(text, this.theme, mode, this.getAttribute('scene'), this.getAttribute('treatment')); } catch (e) { throw new Error(`${which}: ${(e as Error).message}`); } };
    let c: ReturnType<typeof compareScenes>, title: string;
    try {
      const a = part('before', this.sourceBefore), b = part('after', this.source);
      c = compareScenes(a.s, b.s, { ...(this.#as ? { as: this.#as } : {}), ...(this.#ghosts ? {} : { ghosts: false }) });
      const bad = c.diff.diags.find(d => d.severity === 'error');
      if (bad) throw new Error(bad.message);
      title = b.s.raw.title ?? b.c.doc?.title ?? 'Diagram';
    } catch (e) { this.#problem(e as Error); return; }
    if (this.#compare) { this.#compare.compare(c, mode); return; }
    if (!this.#full?.open) { this.#frame = h('div', { class: 'iso-frame' }); root.replaceChildren(this.#frame); this.#enlarge = undefined; }
    const at = this.getAttribute('autoplay');
    this.#still = this.hasAttribute('links') && /[#&]still\b/.test(location.hash);
    this.#name = this.getAttribute('label') ?? title;
    this.#compare = mountCompare(this.#full?.open ? this.#full : this.#frame!, {
      comparison: c, mode, label: this.#name, zoom: this.getAttribute('zoom') !== 'off', controls: this.hasAttribute('controls'), rate: rateOf(this.getAttribute('rate')),
      autoplay: this.#still ? false : at === 'visible' ? 'visible' : at !== null, reducedMotion: this.getAttribute('reduced-motion') === 'respect' ? 'respect' : 'ignore',
    });
    this.#player = this.#compare;
    const tr = this.#player.transport, tell = (type: string) => this.dispatchEvent(new CustomEvent(type));
    for (const k of ['play', 'pause', 'end'] as const) tr.on(k, () => tell(k));
    if (this.#still) this.#player.freeze(tr.duration);
    this.#corner();
    tell('isometric-ready');
  }

  // ---- enlarged ----
  #name = 'Diagram';
  #may(): boolean { return this.getAttribute('expand') !== 'off' && !this.#still && typeof HTMLDialogElement === 'function'; }
  /** the button over the drawing's corner */
  #corner() {
    if (!this.#frame) return;
    if (!this.#enlarge) {
      this.#enlarge = h('button', { type: 'button', class: 'iso-enlarge', on: { click: (() => this.expand()) as EventListener } });
      const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
      for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
      path.setAttribute('d', 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7');
      svg.append(path); this.#enlarge.append(svg);
      this.#frame.append(this.#enlarge);
    }
    this.#enlarge.hidden = !this.#may() || !this.#player;
    this.#enlarge.setAttribute('aria-label', `Enlarge: ${this.#name}`); this.#enlarge.title = 'Enlarge';
    this.#full?.setAttribute('aria-label', this.#name);
  }
  /** whether it is enlarged */
  get expanded(): boolean { return !!this.#full?.open; }
  /** nearly all of the window, until Esc, the ✕ or collapse(); whether it is */
  expand(): boolean {
    if (this.expanded) return true;
    const root = this.#player?.root, frame = this.#frame;
    if (!root || !frame || !this.isConnected || !this.#may()) return false;
    let was = document.activeElement as HTMLElement | null;
    while (was?.shadowRoot?.activeElement) was = was.shadowRoot.activeElement as HTMLElement;
    this.#back = was ?? undefined;
    if (!this.#full) {
      const close = h('button', { type: 'button', class: 'iso-full-close', 'aria-label': 'Close', title: 'Close', on: { click: (() => this.collapse()) as EventListener } }, '✕');
      const full = this.#full = document.createElement('dialog');
      full.className = 'iso-full'; full.append(close);
      // Esc: at once, as collapse() is ('close' comes a moment after, and whatever way it closed)
      full.addEventListener('cancel', e => { e.preventDefault(); this.collapse(); });
      full.addEventListener('close', () => { if (full === this.#full && !full.open && this.#player && full.contains(this.#player.root)) this.#restore(true); });
    }
    this.#full.setAttribute('aria-label', this.#name);
    this.#shadow!.append(this.#full);
    // its place on the page is kept
    frame.style.height = `${frame.getBoundingClientRect().height}px`;
    this.#full.append(root);
    this.#full.showModal();
    if (root.tabIndex >= 0) root.focus();
    playersMoved();
    this.dispatchEvent(new CustomEvent('expand'));
    return true;
  }
  collapse(): void { if (this.expanded) this.#restore(true); }
  /** back where it was on the page. tell: the page is told, and the focus goes back */
  #restore(tell: boolean) {
    const full = this.#full, root = this.#player?.root;
    if (!full || (!full.open && !(root && full.contains(root)))) return;
    if (root && this.#frame) this.#frame.prepend(root);
    if (full.open) full.close();
    full.remove();
    if (this.#frame) this.#frame.style.height = '';
    const back = this.#back;
    this.#back = undefined;
    playersMoved();
    if (!tell) return;
    if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
    this.dispatchEvent(new CustomEvent('collapse'));
  }
  #mode(): 'light' | 'dark' {
    const m = this.getAttribute('mode');
    return m === 'light' || m === 'dark' ? m : this.#media?.matches ? 'dark' : 'light';
  }
}

const rateOf = (v: string | null) => { const n = Number(v ?? 1); return Number.isFinite(n) && n > 0 ? n : 1; };
/** the text without the indentation it has in the page */
function dedent(t: string): string {
  const lines = t.replace(/^[ \t]*\r?\n/, '').replace(/\s+$/, '').split(/\r?\n/);
  const by = Math.min(...lines.filter(l => l.trim()).map(l => /^ */.exec(l)![0].length));
  return Number.isFinite(by) ? lines.map(l => l.slice(by)).join('\n') + '\n' : '';
}
/** (0.41.0) a host's own picture: its SVG (with a viewBox) and its CSS; what a screen reader calls it */
export interface Picture { svg: string; css?: string; label?: string }
const OPENINGS: StackMode[] = ['one', 'drawers', 'all'];
/** the `open` attribute as a stack takes it: none, the whole opening (no value), or a floor's id */
const openOf = (open: string | null): string | true | undefined => (open === null ? undefined : open === '' || open === 'open' ? true : open);
/** a text's scene, self-contained */
function compiled(source: string, theme: string, mode: 'light' | 'dark', scene: string | null, treatment: string | null) {
  if (!source.trim()) throw new Error('no drawing: its text goes in the element, or in its source');
  if (treatment !== null && treatment !== 'mono' && treatment !== 'none') throw new Error(`no treatment "${treatment}" (there is mono, and none)`);
  const c = compile(source, theme, { mode, resolveVars: true, strict: 'throw', ...(treatment ? { treatment } : {}) });
  const s = scene === null ? c.scenes[0] : c.scenes.find(x => x.id === scene);
  if (!s) throw new Error(scene === null ? 'no scene in it' : `no scene "${scene}" (there ${c.scenes.length === 1 ? 'is' : 'are'} ${c.scenes.map(x => x.id).join(', ')})`);
  return { c, s };
}
function read(source: string, theme: string, mode: 'light' | 'dark', scene: string | null, motion: MotionDoc | undefined, treatment: string | null) {
  const { c, s } = compiled(source, theme, mode, scene, treatment);
  const doc = motion ?? s.motion ?? (s.steps.steps.length ? motionOfSteps(s) : undefined);
  // (with nothing to play, the file's own ants march all the same)
  const tl = doc ? bindMotion(s, doc, { kinds: c.theme!.kinds }) : bindAnts(s, { kinds: c.theme!.kinds });
  if (tl && !tl.ok) throw new Error(tl.diags.map(d => `${d.path}: ${d.message}${d.hint ? ` (${d.hint})` : ''}`).join('\n'));
  return { c, s, tl, steps: !motion && !s.motion };
}
/** #step=N (from 1), #t= (how far into it, 0 to 1), #still (one picture, no controls) */
function linkOf(hash: string, tl: Timeline | undefined): { at: number; still: boolean } | undefined {
  const step = Number(/[#&]step=(\d+)/.exec(hash)?.[1] ?? 0), still = /[#&]still\b/.test(hash), t = /[#&]t=([\d.]+)/.exec(hash)?.[1];
  if (!tl || (!step && !still && t === undefined)) return undefined;
  const b = tl.beats[Math.min(tl.beats.length, Math.max(1, step)) - 1], f = Math.max(0, Math.min(1, t === undefined ? (still ? 0.6 : 0) : Number(t) || 0));
  const from = b?.start ?? 0, to = b?.end ?? tl.duration;
  return { at: from + Math.max(0, Math.min(to - from - (to < tl.duration ? 1 : 0), (to - from) * f)), still };
}

if (typeof customElements !== 'undefined' && !customElements.get('isometric-diagram')) customElements.define('isometric-diagram', IsometricDiagram);
/** A host's icons and screen faces, by the names its drawings use, and their styles: for every <isometric-diagram>, now and from now on. The
 *  engine has no one's marks of its own. Called again, the names it has before are replaced */
export function registerMarks(marks: Parameters<typeof register>[0]): void { register(marks); IsometricDiagram.redraw(true); }
/** (0.45.0) A host's agent marks (a stack member's agent.mark), by name, for every <isometric-diagram>, now and from now on: SVG
 *  markup for the inside of a 24 × 24 box (not a whole <svg>), or { light, dark } where dark mode needs other inks. Throws for a
 *  mark not in that form, registering none. A stack already drawn is drawn again with them. Works before the stack's part has
 *  loaded: the marks are kept here and given to it */
export function registerAgentMarks(marks: Record<string, AgentMark>): void {
  const ok = agentMarksOf(marks);
  Object.assign(agentMarks, ok);
  S?.registerAgentMarks(ok);
  IsometricDiagram.redraw(true);
}
export { mountPlayer, PLAY_CSS } from '../iso-viewer/play.ts';
export type { Player, PlayerOptions } from '../iso-viewer/play.ts';
