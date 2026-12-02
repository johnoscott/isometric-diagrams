// (0.49.0) The engine the block part draws with (isometric-block.js): the stack part's own, given when it loads the block part.
// Bundled together (from source, or in a host's bundle) the block's modules import the stack's as any module does, and provide()
// is nothing. In the package's isometric-block.js every stack module it uses is the stack part's, given here (scripts/build-iso.ts's
// blockIso puts a module in their place): one engine in a page, never a second copy of the stack's drawing.
/** the stack part's modules, by their exports' names */
export type BlockEngine = Record<string, unknown>;
export function provide(_engine: BlockEngine): void { /* bundled together: the same modules already */ }
