// (0.45.0) The engine the stack's part draws with. Bundled with the element (from source, or in a host's bundle) the stack's modules
// import the compiler as any module does, and provide() is nothing. In the package's isometric-stack.js the compiler is the
// element's own, given when the element loads it (scripts/build-iso.ts's stackIso puts a module in this one's place, the
// compiler's and the kernel's): one engine in a page, so one set of a host's marks.
import type { compile } from '../iso-systems/compile.ts';
import type { iso } from '../iso-core/kernel.ts';

export interface StackEngine { compile: typeof compile; iso: typeof iso }
/** the element's engine, given to the stack's part on loading it */
export function provide(_engine: StackEngine): void { /* bundled together: the same engine already */ }
