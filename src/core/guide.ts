/**
 * One packaged skill for native skills, resources, prompts and tools-only clients.
 * Only this fixed path of the SDK is read. No brain content enters the instructions.
 */
import { textFile } from '@agent-kit/product/effect/node';

export const guideName = 'brain-research';
export const guidePath = `${guideName}/SKILL.md`;
export const guideUri = `skill://${guidePath}`;
/** Read when the program starts. */
export const guide = textFile(new URL(`../../plugin/skills/${guidePath}`, import.meta.url));
