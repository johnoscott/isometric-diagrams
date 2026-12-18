// Bundles the player to one minified script string, to inline into pages. Node only (uses esbuild, a dev dependency).

import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const cached = new Map<string, string>();
/** `also`: modules (absolute paths) the player loads before it starts: a pack's, that registers what its drawings need (0.50.0:
 *  the holder's poser, for a page with a holder in it). Without, the player as it always was. */
export function playerScript(o: { also?: string[] } = {}): string {
  const key = (o.also ?? []).join('\n');
  if (cached.has(key)) return cached.get(key)!;
  const player = fileURLToPath(new URL('./player.ts', import.meta.url)), also = o.also ?? [];
  const r = buildSync({
    // (with a pack's modules: the player's own text, with them as its first imports)
    ...(also.length ? { stdin: { contents: also.map(f => `import ${JSON.stringify(f)};`).join('\n') + '\n' + readFileSync(player, 'utf8'), resolveDir: dirname(player), sourcefile: player, loader: 'ts' as const } } : { entryPoints: [player] }),
    bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none',
  });
  cached.set(key, r.outputFiles[0].text);
  return cached.get(key)!;
}
