/**
 * One packaged skill for native skills, resources, prompts and tools-only clients.
 * Only this fixed path of the SDK is read. No brain content enters the instructions.
 */
import { readFile } from 'node:fs/promises';

export const guideName = 'brain-research';
export const guidePath = `${guideName}/SKILL.md`;
export const guideUri = `skill://${guidePath}`;
let file: Promise<string> | undefined;
export const researchGuide = (): Promise<string> => file ??= readFile(new URL(`../../plugin/skills/${guidePath}`, import.meta.url), 'utf8');
