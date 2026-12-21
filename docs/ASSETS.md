# Assets

Every picture shows the asset in the light theme on the left and the dark theme on the right. They are made by
`node --experimental-strip-types scripts/asset-pics.ts`, from the same code that draws diagrams.

An asset is drawn in its node's **box** (`size: [w, d, h]` in grid units; each asset has a default) and coloured by
its **role** (`role:`; each asset has a default). A role gives a hue and saturation; the theme decides the lightness of
each face in light and dark, so every asset shades the same way.

## Node assets

Use with `asset: NAME` on a node. Add decorations to any box-shaped asset with `deco:` (see below).

| Asset | Picture | Default size `[w, d, h]` | Default role | What it is |
|---|---|---|---|---|
| `block` | ![block](img/assets/block.png) | 2.4 × 2.4 × 1.6 | `grey` | A box. Size and colour are free; the base for most things. The default asset. |
| `session` | ![session](img/assets/session.png) | 2.6 × 2.6 × 1.8 | `work` | An agent session: terminal lines on its front (`deco: [terminal: 4]`); a host's registered icon on top with `icon: NAME`. |
| `terminal` | ![terminal](img/assets/terminal.png) | 1.6 × 1.2 × 0.8 | `term` | A small box with terminal lines: a command, a listener, a dashboard. |
| `server` | ![server](img/assets/server.png) | 3 × 2.2 × 0.9 | `doz` | A daemon or service: a low box with two lines. |
| `chat` | ![chat](img/assets/chat.png) | 3.6 × 4.4 × 1.3 | `chat` | A chat server or room: a chat bubble on top. |
| `mailbox` | ![mailbox](img/assets/mailbox.png) | 2.4 × 2.4 × 1.6 | `mail` | A room or inbox: terminal lines and an envelope on top. |
| `file` | ![file](img/assets/file.png) | 1.6 × 1.6 × 0.6 | `file` | A file or document: lines on top. |
| `folder` | ![folder](img/assets/folder.png) | 1.6 × 1.6 × 0.5 | `folder` | A folder: a flat box. Put `file` nodes on it with its own `nodes:`. |
| `key` | ![key](img/assets/key.png) | 1.6 × 1.6 × 0.6 | `key` | A secret or keychain item: a key on top. |
| `socket` | ![socket](img/assets/socket.png) | 1.2 × 1.2 × 0.5 | `socket` | A socket: a round opening on top. |
| `gate` | ![gate](img/assets/gate.png) | 0.3 × 2 × 1.1 | `gate` | A gate or proxy: a narrow upright slab. Name it as a fence's `gate.node` and the fence places it in its wall. |
| `placeholder` | ![placeholder](img/assets/placeholder.png) | 1.2 × 1.0 × 0.45 | `placeholder` | A placeholder value: a small box with lines. |
| `cloud` | ![cloud](img/assets/cloud.png) | 3 × 2.4 × 0.3 | `cloud` | A cloud lying on the floor: the internet, a hosted service. |
| `orb` | ![orb](img/assets/orb.png) | 1.5 × 1.5 × 1.6 | `lead` | An agent as a character: a white sphere with eyes, on a plate coloured by its role. |
| `person` | ![person](img/assets/person.png) | 1.5 × 1.5 × 1.6 | `person` | A human. Its label sits to the right. |
| `screen` | ![screen](img/assets/screen.png) | 1.64 × 0.3 × 1.75 | `term` | An upright screen. `face:` `terminal` (default), `chat`, `desktop`, `tiles` (a grid of terminals), or a face the host registers; `facing:` turns it (degrees). |
| `monitor` | ![monitor](img/assets/monitor.png) | 2.4 × 0.8 × 1.8 | `term` | A block with a screen painted on its front-left face; `face:` as for `screen`. |
| `volume` | ![volume](img/assets/volume.png) | 1.8 × 1.8 × 1.3 | `folder` | Stored data that is kept: a drum with two bands. A volume, a store's history, an archive. |

### Decorations

`deco:` is a list; each item is a word or a one-key map:

| Decoration | Where | Example |
|---|---|---|
| `terminal` or `terminal: N` | N lines (1–8, default 3) on the front-left face | `deco: [terminal: 4]` |
| `icon: NAME` | An icon the host registers (`objects.registerMarks`), laid flat on the top face; none is built in (0.9.0), but the holder brings [its marks](#its-marks) (0.50.0). A name nothing registered draws a dashed placeholder, and the compile warns | `deco: [icon: NAME]` |
| `envelope` | An envelope on top | `deco: [envelope]` |
| `bubble` | A chat bubble on top | `deco: [bubble]` |
| `file-lines` | Two lines of text on top | `deco: [file-lines]` |
| `ghost` | Dashed outline only: stopped, or not built (same as `ghost: true`) | `ghost: true` |

An asset's own decorations are replaced when a node gives `deco:`.

## Region kinds

Use with `kind:` on a region. A region without `size` grows to fit what is in it, plus `padding`.

| Kind | Picture | Height | Label | What it is |
|---|---|---|---|---|
| `slab` | ![slab](img/assets/region-slab.png) | thick base, top at 0.35 | On its front face | A machine: "app host". Padding 1.2. |
| `pad` | ![pad](img/assets/region-pad.png) | 0.2 | On the floor | A small plate for someone's things: a person and their screens. |
| `vm` | ![vm](img/assets/region-vm.png) | 0.45, tinted | On its front face | A sandbox: a raised plate; its contents stand on it. |
| `platform` | ![platform](img/assets/region-platform.png) | 0.7, tinted | On its right face | A server holding parts: rooms, a directory. Routes climb onto it. |
| `fence` | ![fence](img/assets/region-fence.png) | walls 0.8 | On its front wall | A cage: translucent walls, back walls behind its contents and front walls over them. `gate: { side, at, width, height, node }` opens one wall and puts a node in it. |
| `cloud` | ![cloud](img/assets/region-cloud.png) | 0.2 | On the floor | An area of the internet or a hosted service. |
| `zone` | ![zone](img/assets/region-zone.png) | flat | On the floor | A tinted area with a dashed edge: grouping without a surface. |
| `tunnel` | ![tunnel](img/assets/region-tunnel.png) | 0.8, lifted by `z` | Along its side | A translucent tube, such as a Tailscale tunnel. `around: [route ids]` lights it with those routes. |
| `holder` | ![holder](img/assets/region-holder.png) | 1.4, a thick platform | On its front face | (0.50.0) A platform that holds what stands on it between two jaws, and lets it go: [the holder](#the-holder). Padding 1.4. |

## The holder

(0.50.0) A `holder` region holds the node in it (its first, or the one `holds` names) between two jaws. Each jaw lies flush in
a slot in the platform's top, hinged on an axle at the floor along its edge next to what is held, in two halves with a gap;
a half ring centred on the axle turns with it through the gap, its bands counted from its leading end so that it reads as
spinning, and grows at its hidden tail as it clamps. Its **grip** goes from 0 (released: the jaws flat in the floor) to 1
(clamped: up against what is held). A clear frame stands flush on the held thing's front face. What is under the floor
shows only through the slots.

```yaml
regions:
  - id: vice
    kind: holder
    label: HOLDER
    holder: { grip: 0, jaw: serrated }      # every option below is optional
    nodes:
      - { id: box, asset: block, size: [2.6, 2.6, 1.8], label: A box }
steps:
  - { heading: Empty, hide: [box] }
  - { heading: A box arrives, show: [box] }
  - { heading: Clamped, grip: { vice: { to: 1, duration: 1400 } } }
  - { heading: Released, grip: { vice: 0 } }     # the hold lets go first,
  - { heading: The box leaves, hide: [box] }     # and only then can it leave
```

| `holder:` | Default | |
|---|---|---|
| `grip` | 0 | Its grip in the still, 0 to 1. Steps and motions turn it from there. |
| `jaw` | `serrated` | `serrated` (sawtooth ridges), `square` (flat-topped teeth), `studs` (small pyramids), `pads` (a rubber pad on each half), `wedge` (thick at the hinge), `comb` (separate tines, no plate). |
| `action` | `hinge` | `hinge`: each jaw turns up through 90° on its axle, driven by its ring. `rise`: the jaws stand in their slots and rise out of the floor. `rise-close`: they rise a little way out, then slide in, as a bench vice does. `slide`: they stand on the floor and slide in from either side (as far out as the platform has room for). Only `hinge` has the ring and the axle. |
| `ring` | `{ inner: 0.14, outer: 1.2, released: 180, clamped: 220 }` | The half ring's radii (grid units; `outer` defaults to the jaw's height) and how far round it runs, in degrees, released and clamped. |
| `axle` | 0 | The axle's height: 0 is the floor. |
| `frame` | `rows` | The clear pane on the held thing's front: with two rows at its bottom (`rows`), `plain`, or `none`. |
| `holds` | the first node | The node it holds, by id. |

The jaws are as long as the held thing is deep (less 0.35) and up to 1.2 high (two thirds of its height). A step's or a
beat's `grip` turns it: a number, or `{ to, from, duration, easing }`, from where the step before left it
([FORMAT.md](FORMAT.md#steps), [MOTION.md](MOTION.md#a-motion-document)). A sprung comb is `jaw: comb`, `action: rise`, and a grip turned
with `easing: { spring: { damping: 7 } }`: a spring goes past and back. A holder is drawn in parts (its
platform, each jaw with its ring, the frame), so that what it holds is drawn between its jaws; each frame of a motion draws
the parts again, at that moment's grip (`poses` in a state, [MOTION.md](MOTION.md#states)).
[examples/holder/holder.yaml](../examples/holder/holder.yaml) shows every jaw, action and mark.

The holder is drawn by `src/iso-systems/holder.ts`; loading `src/iso-systems/holder-register.ts` registers it, as the command,
the package, Remotion and `renderSvg` do. `<isometric-diagram>` imports it as `isometric-holder.js`, the first time a drawing has
a holder in it. A program that loads neither (the space editor) draws a holder as a plain block.

Limits: the parts are sorted by their boxes, so a holder holds one thing; something else standing on its platform may be drawn
out of order with the jaws. `renderAnimatedSvg` draws a holder as in its still. Claws that hook over the held thing (a study's
sixth motion) are not an action: a hook over its top can't be drawn both behind and in front of it as one part.

### Its marks

Loading the holder registers marks any drawing may use (`deco: [{ icon: NAME }]`, `face: NAME`):

| Name | What it is |
|---|---|
| `jaw-STYLE-a`, `jaw-STYLE-b` | A jaw's teeth on a plain block: `-a` behind what it grips (its gripping side +x), `-b` in front (only what rises over its top shows). Styles: `serrated`, `blocks`, `knurl`, `claws`, `pads`, `grooves`. |
| `vice-screw` | A vice's screw out of the block's +x face, with a cross handle. |
| `frame-rows` | A frame's two rows (a rule, and a bar with a line and a light): an icon on a block's front face, or a screen's `face`. |

## Colour roles

Roles are hue and saturation pairs in the theme (`themes/default.yaml`, `roles:`): `slab`, `pad`, `lead` (blue),
`work` (green), `violet`, `doz` / `grey` / `cursor` (grey), `chat` / `mail` (teal), `file`, `folder`, `key`, `gate`,
`cloud`, `event` (pink), `placeholder`, `term` / `person` (purple), `socket`, `fence`, `sandbox`, `server`, `belt`,
`bot`, `blue`, `green`, `red`. A file adds its own under `roles:`:

```yaml
roles:
  brand: { h: 12, s: 70 }            # hue 0–360, saturation 0–100
  glass: { h: 205, s: 40, tint: 15 } # top face: 15% of the colour mixed into the pad colour
```

## Adding an asset

An asset is a TypeScript object in `src/iso-systems/nodes.ts` (or its own file), added to `NODE_ASSETS`:

```ts
const antenna: NodeAsset = {
  name: 'antenna',
  description: 'A radio mast on a small base.',
  size: [1.2, 1.2, 2.4],          // default box, grid units
  role: 'grey',                   // default colour role
  draw(k, b, n) {                 // k: the kernel, b: the node's box, n: the node from the YAML
    const base = { ...b, z1: b.z0 + 0.3 };
    const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    return k.blockFaces(base) + k.line3([cx, cy, base.z1], [cx, cy, b.z1], 'det');
  },
  // optional: label(b, n, hasSub) to move its label, pulse(b) to place its step pulse
};
```

The kernel (`src/iso-core/kernel.ts`) gives `iso(x, y, z)`, `blockFaces(box)` (the three shaded faces with the reference
classes), `poly`, `line3`, `onFace(box, 'top' | 'left' | 'right', draw)` to paint in a face's own 2D pixel space, and
`floorText` / `faceText`. Use the classes `top`, `lft`, `rgt` for faces and `det` for detail lines, and the theme does
the rest. Then add a row to this file and run `scripts/asset-pics.ts`.
