// (0.50.0) Loading this module registers the holder (holder.ts) in this bundle: its poser, how a self-contained drawing's parts are
// painted, and its marks. The command, the package, renderSvg and Remotion load it; <isometric-diagram> loads the holder on its
// own (src/player/isometric-holder.ts) the first time a drawing has one; a bundle that loads neither draws a holder as a block.

import { installHolder } from './holder.ts';
import { registerPoser } from '../iso-objects/poses.ts';
import { registerMarks } from '../iso-objects/assets.ts';
import { resolveSvg } from '../iso-objects/resolve.ts';
import { paintMono } from '../iso-objects/mono-paint.ts';

installHolder({ registerPoser, registerMarks, resolveSvg, paintMono });
