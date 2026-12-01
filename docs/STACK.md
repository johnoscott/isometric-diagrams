# Stacks: a building of floors from a plain model (0.36.0)

A **stack** is a building of floors, drawn from a plain model a host builds: a slab for each floor with its name lettered
along the slab's front edge, the floor's members on plinths with their resources, an optional manager's desk (or an empty
one), walls round each storey in the slab's own colours, a core beside the stack, and a marking painted flat on the roof.
The engine has no words of its own here: everything drawn comes from the model, and the host maps its own state words to
the engine's tones.

```js
import { stack } from '@johnoscott/isometric-engine/systems';   // or '@johnoscott/isometric-engine/stack'
const svg = stack.renderStackSvg(model, { theme });             // the stack closed, as one SVG that needs nothing else
const open = stack.renderStackSvg(model, { theme, open: 'diagrams' });   // one floor drawn out toward the viewer
const all = stack.renderStackSvg(model, { theme, opening: 'all', open: true });   // every floor out, a staircase
const anim = stack.renderStackAnimatedSvg(model, { theme, opening: 'all' }).svg;  // (0.37.0) it plays by itself
const mark = stack.stackMarkSvg(model);                          // the sidebar mark: 24 px, one dot, no words
const s = stack.mountStack(el, model, { theme, initialOpen: stack.pickInitialOpen(model) });
s.update(next);      // animates only the difference
s.open('chat'); s.close(); s.setMode('all'); s.dispose();
```

## The model: `stack/1`

The JSON Schema is `src/iso-systems/stack/stack-1.schema.json`; `stack.checkStack(model)` gives every fault with its path,
and the calls above throw `StackModelError` (its `problems`) for a model with faults.

| Key | | |
|---|---|---|
| `version`, `id` | required | `1`; an id (letters, digits, `-`, `_`) |
| `marking` | required | painted flat on the roof, like a helipad marking |
| `floors` | required | bottom up; each `{ id, label, kind?, state?, manager?, members?, resources?, problems? }` |
| `roof` | | `{ members?, resources? }`: who stands on the roof |
| `core` | | `{ label, sub? }`: the column beside the stack, named |
| `states` | required | the host's state words → `{ tone, glyph? }` |
| `words` | required | `{ emptyDesk, emptyDeskSub? }`: the words for an empty desk |

A **floor**: `label` is lettered along its slab's front edge, as given. `kind` is `base` (the floor the stack stands on, with
resources only), `floor` (the default) or `remote` (drawn dashed: it runs elsewhere). Its `state` word may make it `off`
(drawn faint). `manager` is a member behind the members' row, in the column after the last member's; `null` draws the empty
desk with `words.emptyDesk`. `members` stand in the front row, a slot each in order: a member added at the end moves no one.
Nothing stands in the strip along a floor's back edge that the floor above overhangs when it is out (its headroom, 1.4). `problems` is a count, shown as a badge.

A **member**: `{ id, name, sub?, role: 'manager' | 'member', avatar?, state, mark?, plinth?, kept?, restarting?, resources? }`. Its
`state` word is drawn as a ring round its avatar in its tone, and a glyph beside it (the state never reads by colour alone).
`avatar` (0.40.1) is what it wears: `orb`, the sphere with eyes, or `session`, the session box at the same size. None said
is the session box, so the orb is only ever the host's choice: the host knows which program a member runs and gives the
orb only to the one that wears it. `AVATARS` lists them; `avatarAsset(avatar)` gives the asset. In the still, the export that plays,
`stackDocument`, `mountStack`, a block (its kiosk too) and `<isometric-diagram>`'s `el.stack`. `mark` names a mark the host registered (`objects.registerMarks`), worn on the member's badge.

A **resource**: `{ id, kind, label, sub?, state? }`; `kind` is `repo`, `worktrees`, `service`, `schedule`, `file` or `store`.

**Tones**, most urgent first: `critical`, `warning`, `working`, `idle`, `good`, `done`, `off`. **Glyphs**: `play`, `ask`,
`stop`, `check`, `cross`, `pause`, `dot`. Each tone's colour is the host's CSS custom property `--stack-tone-<tone>` where the
SVG is in the page, else the engine's own (`stack.TONE_COLOURS`).

## How it opens (0.37.0)

Three openings, each a set of **poses** (where each floor is, and how open: its walls sunk into its slab, its slot shelled,
its names showing). A still draws one pose, the live stack moves between them, and the export samples them over time: one
definition for all three.

| `opening` | | Reduced motion shows |
|---|---|---|
| `one` (the default) | a floor slides out toward the viewer just as far as clears the floor above (D − (storey − slab), 6.6 grid units by default), its walls sinking and its place closed by a dark shell | the stack closed (or the floor open) |
| `drawers` | every floor above the base slides back, a cascade, each further than the one under it, and up by a station's height (`openGap`, 1.75) | the stack open |
| `all` | every floor below the roof slides out toward the viewer, a staircase, each clear of the one above and down by a station's height (`openGap`) from it; the roof stays on its core | the stack open |

## Drawing

`renderStackSvg(model, { theme, mode?, opening?, walls?, open?, storey? })`: `mode` is the theme's (light or dark). Closed,
each storey is walled in its slab's colours, seamless, and only the roof's names show. `open` is a floor's id (`one`) or
`true` (`drawers`, `all`: the whole opening). `walls: false` leaves the storeys open. `storey` is floor to floor (2.6 by
default: a 1.2 slab and 1.4 of headroom). Every floor's things are tagged by class (`st-f<k>` its move, `st-drop<k>` its
walls, `st-lab<k>` its names and glyphs, `st-slot<k>` its slot shell), and the pose is CSS rules inside the SVG.

The paint order is bottom up, floor by floor (each floor's slot shell, plate, lettering, what stands on it, then its walls),
which is right for the stack closed, slid back, and with floors out in front. (0.39.1) It is back to front in true isometric
depth in every opening: opened every way at once, the floors spread apart by `openGap`, so what stands on a floor is lower
than the slab above it, and nothing stands in the strip the floor above overhangs. The tests check it both ways: by the
drawing's boxes in each opening, and in Chrome (no station under another floor's slab, every floor's name in sight). A
floor's lettering is tagged `data-lettering="<floor id>"`.

`renderStackAnimatedSvg(model, { theme, opening, cycle?, hold?, loop? })`: one SVG that plays by itself (CSS keyframes, no
script): `one`, each floor of `cycle` (default: every floor with a manager or members) out in turn, held, back; `drawers`,
the cascade back from the base up and in from the top; `all`, the staircase out from the top down and in from the bottom up.
It returns `{ svg, duration }`.

`stackMarkSvg(model, { height?, title?, colours? })`: the floors as bands of a small block and one dot in the stack's most
urgent tone (`stackTone`), 24 px high by default, no words. Without a `title` it is `aria-hidden` (the host's row names it).

`stackDocument(model)` gives the engine's own drawing (an isodiag/1 document) and its geometry, for a host that compiles it
itself. It is the drawing before the stack is painted: no floor names, badges or rings, and closed. To show a stack with a
reader's zoom and pan, give the model to `<isometric-diagram>` (0.40.0): `el.stack = model`, with `opening` and `open`
attributes (docs/MOTION.md). `stackCssom(model, options)` is what it uses: `renderStackSvg`'s picture with no style element
and no style attributes, and `style(svgElement)` to put them and the pose on as CSSOM, for a page whose CSP takes no inline style.

## Live

`mountStack(el, model, { theme, opening?, initialOpen?, onOpen?, onSelect?, fade?, move?, … })` draws into an element.

- `initialOpen` (`one`): a floor id, or ids in the host's order (the first that is a floor wins); `pickInitialOpen(model)`
  gives the most urgent floor by tone (critical before warning), or none.
- `update(model)` draws the new model and animates only what differs: what changed crossfades from its old look, what came
  fades in, what went fades out; nothing that stayed is touched, and the pose is kept.
- **Clicks**: a member (its avatar, plinth, badge, ring or glyph) calls `onSelect(memberId)`. A floor opens (`one`: that
  floor; `drawers`, `all`: the whole opening); a click on a floor already open calls `onOpen(floorId)`, for the host to open it.
  Nothing depends on hover.
- **Keys**: the floors are buttons in the tab order, bottom up, named by their lettering; Enter or Space acts as a click,
  Escape closes.
- `open(id?)`, `close()`, `setMode(opening)` (`drawers` and `all` open at once, `one` starts closed), `mode`, `opened`,
  `svg()`, `dispose()`. Under `prefers-reduced-motion` every change is at once.

## A block (0.38.0)

`block/1` puts several stacks on one block: the buildings stand in a row along the back of a plate, a door from each onto
the street in front of them; across the street a kiosk with its members beside it, and notices; a road off the block's end to
the outline of another block. A building is a whole stack (`{ id, label, sub?, stack: { marking, floors, roof? } }`; its
label stands above its core) or away (`{ id, label, sub?, state?, away: true }`, a faint box). `states` and `words` are the
block's, shared by its stacks, and ids are unique across the whole block. The JSON Schema is
`src/iso-systems/stack/block-1.schema.json`; `checkBlock(model)` gives every fault with its path.

```ts
const svg = stack.renderBlockSvg(block, { theme, open: { building: 'ours', floor: 'diagrams' } });
const b = stack.mountBlock(el, block, { theme, onOpen: (building, floor) => …, onSelect: id => … });
b.update(next); b.open('other', 'lanes'); b.setMode('all'); b.close(); b.dispose();
```

- Every building opens in the stack's own ways, with the same poses, scoped to it (`.st-b<i> .st-f<k>`); one building is open
  at a time. The street is as deep as a floor comes out (`one`), so a floor out stands over the street and short of the kiosk.
- In `all` the staircase passes over what is across the street, so its names hide while a building is open (`.st-under`).
- `renderBlockAnimatedSvg(block, { theme, opening, buildings?, hold?, loop? })` (0.39.0): the block as one SVG that plays by
  itself, each stack building (`buildings`, default all, left to right) opening and closing in turn as
  `renderStackAnimatedSvg` opens a stack alone. Reduced motion shows the block closed (`one`) or its first building open.
- Clicks and keys as for a stack: a floor of another building moves the opening there; a second click calls
  `onOpen(buildingId, floorId)`; a member in a building or across the street calls `onSelect(memberId)`. The floors are
  buttons building by building, bottom up, named `<building>: <floor>`.

The docs site's [Stacks page](../stacks.html) shows a neutral model live, its three openings, a host's changes, and a block.
