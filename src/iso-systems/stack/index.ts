// (0.36.0, 0.37.0) stack/1: a stack of floors from a plain model a host builds (docs/STACK.md).
export { TONES, GLYPHS, URGENCY, AVATARS, avatarAsset, checkStack, toneOf, rankTone, floorTone, pickInitialOpen, stackTone } from './model.ts';
export type { Avatar, Tone, Glyph, ResourceKind, Resource, Member, Floor, StackModel, StackProblem } from './model.ts';
export { renderStackSvg, renderStackAnimatedSvg, stackMarkSvg, stackDocument, StackModelError } from './render.ts';
export type { StackSvgOptions, StackMarkOptions, StackAnimationOptions } from './render.ts';
export { STACK_MODES, closedPose, openPose, clearance, openGap } from './pose.ts';
export type { StackMode, Pose } from './pose.ts';
export { TONE_COLOURS } from './paint.ts';
export { mountStack, stackCssom } from './mount.ts';
export type { MountStackOptions, MountedStack } from './mount.ts';
// (0.38.0) block/1: several stacks on one block
export { checkBlock, blockDrawing, renderBlockSvg, renderBlockAnimatedSvg, buildingStack } from './block.ts';
export type { BlockModel, Building, StackBuilding, AwayBuilding, BlockOptions, BlockGeometry, BlockAnimationOptions } from './block.ts';
export { mountBlock } from './block-mount.ts';
export type { MountBlockOptions, MountedBlock } from './block-mount.ts';
