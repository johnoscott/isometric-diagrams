// (0.36.0, 0.37.0) stack/1: a stack of floors from a plain model a host builds (docs/STACK.md).
export { TONES, GLYPHS, URGENCY, AVATARS, avatarAsset, checkStack, toneOf, rankTone, floorTone, pickInitialOpen, stackTone, AGENT_SHAPES, EYES, SCREENS, LINKS, TONE_EYES, eyesOf, LINK_DASHES, linkIdOf } from './model.ts';
export type { Avatar, Tone, Glyph, ResourceKind, Resource, Member, Floor, StackModel, StackProblem, AgentShape, Eyes, AgentsOptions, StackLink, LinkLook } from './model.ts';
// (0.42.0) the object model: kinds, ids from a group's files, statuses and their looks
export { KINDS, LOOKS, LOOK_STATES, modelIdOf, objectsFromSpace, stackFromSpaces, lookOf, statusFor, rollUp, applyStatuses, LINK_LOOKS } from './objects.ts';
export type { Kind, Look, StackObject, SpaceFacts, GroupFacts, ItemStatus, GroupState, StackFromSpacesOptions } from './objects.ts';
// (0.43.0) shows: states, views and a timeline over a stack
export { checkShow, showPlan, showAt, viewBoxOf, easeView, msOf, CAMERA_MS, THEN_AFTER } from './show.ts';
export type { ShowDoc, ShowState, ShowView, ShowStep, ShowStory, ShowPlan, ShowAct, ShowAt, ShowProblem } from './show.ts';
// (0.42.0) members drawn as agents; their marks are the host's
export { registerAgentMarks, agentParts, agentFacing, agentHeight, AGENT_YAW, AGENT_DEFAULTS, AGENT_MOTION_CSS } from './agent.ts';
export type { AgentLook } from './agent.ts';
export { renderStackSvg, renderStackAnimatedSvg, stackMarkSvg, stackDocument, StackModelError } from './render.ts';
export type { StackSvgOptions, StackMarkOptions, StackAnimationOptions } from './render.ts';
export { STACK_MODES, closedPose, openPose, clearance, openGap } from './pose.ts';
export type { StackMode, Pose } from './pose.ts';
export { TONE_COLOURS, agentsAfter } from './paint.ts';
// (0.46.0) links: relationships drawn between things on the stack
export { linkPaths, linkPathsIn, linkLook, linkLayerSvg, poseShift, LINK_CSS } from './links.ts';
export type { LinkDrawn } from './links.ts';
export { mountStack, stackCssom, sortStackAgents, followAgents } from './mount.ts';
export type { MountStackOptions, MountedStack } from './mount.ts';
// (0.38.0) block/1: several stacks on one block
export { checkBlock, blockDrawing, renderBlockSvg, renderBlockAnimatedSvg, buildingStack } from './block.ts';
export type { BlockModel, Building, StackBuilding, AwayBuilding, BlockOptions, BlockGeometry, BlockAnimationOptions } from './block.ts';
export { mountBlock } from './block-mount.ts';
export type { MountBlockOptions, MountedBlock } from './block-mount.ts';
