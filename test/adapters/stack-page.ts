// The stack page: a stack/1 model (and, 0.38.0, a block of them) mounted live, for test/stack-chrome.test.ts to drive in Chrome.
import { mountStack, mountBlock, type StackModel, type MountStackOptions, type BlockModel, type MountBlockOptions } from '../../src/iso-systems/stack/index.ts';
import THEME from '../../themes/default.yaml';
import MODEL from '../fixtures/stack/neutral.stack.json' with { type: 'json' };
import BLOCK from '../fixtures/stack/neutral.block.json' with { type: 'json' };
(window as unknown as { __stack: unknown }).__stack = {
  model: () => JSON.parse(JSON.stringify(MODEL)) as StackModel,
  mount: (el: Element, m: StackModel, o: Partial<MountStackOptions> = {}) => mountStack(el, m, { theme: THEME as unknown as string, ...o }),
  block: () => JSON.parse(JSON.stringify(BLOCK)) as BlockModel,
  mountBlock: (el: Element, m: BlockModel, o: Partial<MountBlockOptions> = {}) => mountBlock(el, m, { theme: THEME as unknown as string, ...o }),
};
document.title = 'ready';
