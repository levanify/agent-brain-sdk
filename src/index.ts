/** Embed a brain in your own server: open a database, make or open a brain for someone, and use Brain. */
export * from './types.js';
export { VERSION } from './version.js';
export { openDb, type Db } from './core/db.js';
export { createBrain, listBrains, openBrain, systemCaller, type Caller, type Member, type Who } from './core/access.js';
export { Brain, type Models, type Opened, type TendResult } from './core/brain.js';
export type { Overview } from './core/overview.js';
export { embedderFrom, organiserFrom, type Embedder, type Organiser } from './core/models.js';
export { readFileAs, type ReadFile } from './core/read.js';
export { filesFrom, type FileStore } from './core/files.js';
export { localOcr } from './core/ocr.js';
export { docParser, type DocParser } from '@agent-doc-parser/client';
export { skillFile } from './core/skills.js';
export { createApp, projectOf, type HttpOptions } from './server/http.js';
export { mcpServer } from './server/mcp.js';
export { startWorker } from './server/worker.js';
export { analysisWorkspace, AnalysisTemplate, searchLinked, searchVariants, type Observation, type ReviewOptions } from './analysis.js';
export { researchWorkspace, planFromInventory, coverage, CoveragePlan, type ResearchHeader, type RelationshipEvent, type RelationshipQuery } from './research.js';
