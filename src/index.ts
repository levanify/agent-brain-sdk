/** Embed a brain in your own server: open a database, make or open a brain for someone, and use Brain. With Effect, use `agent-brain-sdk/effect`. */
export type * from './types.js';
export { MAX_SOURCE_CHARS, RANK, SCOPE, TRUST, trustName } from './types.js';
export { VERSION } from './version.js';
export {
  BatchInput, BrainInput, ClaimStatus, Decision, EveryInput, FeedInput, Filter, LookInput, PolicyInput, Role, RuleInput, SearchInput, SourceKind, SourceMetadata, Switches, TermInput, type Checker,
  BrainError, openDb, type Db, createBrain, listBrains, openBrain, systemCaller, type Caller, type Who, Brain, type Models, type TendResult,
  embedderFrom, organiserFrom, type Embedder, type Organiser, readFileAs, type ReadFile, filesFrom, type FileStore, localOcr,
  createApp, type App, type HttpOptions, mcpServer, startWorker,
  analysisWorkspace, AnalysisTemplate, searchLinked, searchVariants, type Observation, type ReviewOptions,
  researchWorkspace, planFromInventory, coverage, CoveragePlan, type ResearchHeader, type RelationshipEvent, type RelationshipQuery,
} from './promises.js';
export { docParser, type DocParser } from '@agent-doc-parser/client';
export { skillFile } from './core/skills.js';
export { projectOf } from './server/http.js';
