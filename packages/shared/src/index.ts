export * from "./imageGeneration.js";
export * from "./videoMedia.js";
export * from "./episodePlanning.js";
export * from "./modelPricing.js";
export * from "./creditPricing.js";
export * from "./creditCenter.js";
export * from "./deliveryEdit.js";
export * from "./projectCanvas.js";
export * from "./storyboardReferences.js";
export * from "./creatorAgent.js";
export * from "./providerConnection.js";
export * from "./platformSettings.js";
export * from "./evaluation.js";

export type ProjectStatus = "draft" | "planning" | "scripting" | "storyboarding" | "asseting" | "rendering" | "completed";

export type TaskStatus = "pending" | "running" | "succeeded" | "failed" | "canceled" | "refunded";

export type TaskType = "text" | "storyboard" | "character" | "image" | "video" | "tts" | "export";

export type ModelModality = "text" | "image" | "video" | "tts" | "embedding";

export type CreditTransactionType = "recharge" | "freeze" | "consume" | "refund" | "adjust";
export type OrderStatus = "pending" | "paid" | "closed" | "refunded" | "expired";
export type PaymentStatus = "pending" | "succeeded" | "failed";
export type InvoiceStatus = "none" | "requested" | "issued" | "rejected";
export type ExportJobStatus = "pending" | "running" | "succeeded" | "failed";
export type EvaluationStage = "script" | "character" | "storyboard" | "image" | "video";
export type FeedbackUsability = "usable" | "barely_usable" | "unusable";
export type FeedbackHandlingStatus = "open" | "triaged" | "processing" | "resolved" | "ignored" | "converted";
export type FeedbackPriority = "p0" | "p1" | "p2" | "p3";
export type QualityEvaluationMode = "rules" | "hybrid" | "llm";
export type EvaluationRunStatus = "running" | "completed" | "failed" | "needs_review";
export type AnnouncementType = "info" | "guide" | "update" | "warning";
export type HelpArticleCategory = "getting_started" | "workflow" | "billing" | "account" | "troubleshooting" | "community";
export type SegmentProfile = "jimeng_15s" | "doubao_10s";
export type StoryboardBoundaryType = "CONTINUE" | "CUT_MATCH" | "CUT_SCENE";

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type ShowcaseWorkStatus = "draft" | "pending" | "approved" | "rejected";

export interface ShowcaseWork {
  id: string;
  creatorId?: string;
  projectId?: string;
  sourceAssetId?: string;
  title: string;
  description: string;
  category: string;
  creatorName: string;
  coverUrl: string;
  videoUrl: string;
  durationLabel: string;
  status: ShowcaseWorkStatus;
  featured: boolean;
  sortOrder: number;
  reviewNote?: string;
  submittedAt?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShowcaseWorkInput {
  projectId: string;
  sourceAssetId?: string;
  videoUrl?: string;
  title: string;
  description?: string;
  category?: string;
  coverUrl?: string;
  durationLabel?: string;
}

export interface Project {
  id: string;
  name: string;
  type: string;
  intro: string;
  sourceType: string;
  artStyle: string;
  videoRatio: "9:16" | "16:9" | "1:1";
  textProvider?: string;
  textModel?: string;
  imageProvider?: string;
  imageModel?: string;
  imageSize?: string;
  imageQuality?: string;
  videoProvider?: string;
  videoModel?: string;
  status: ProjectStatus;
  episodes: number;
  segmentProfile?: SegmentProfile;
  episodeDurationSeconds?: number;
  sourceCharactersPerEpisode?: number;
  allowExpansion?: boolean;
  activeStoryboardVersion?: number;
  storyboards: number;
  characters: number;
  imageAssets: number;
  videoClips: number;
  creditsSpent: number;
  updatedAt: string;
}

export interface CharacterProfile {
  id: string;
  projectId: string;
  name: string;
  identity: string;
  appearance: string;
  costume: string;
  personality: string;
  prompt: string;
  negativePrompt: string;
  referenceAssetId?: string;
  voiceId?: string;
  seed?: number;
  consistencyLevel: "low" | "medium" | "high";
}

export interface ScriptDraft {
  id: string;
  projectId: string;
  name: string;
  content: string;
  synopsis: string;
  version: number;
  createdAt: string;
}

export interface AssetItem {
  id: string;
  projectId: string;
  type: "role" | "role_derivative" | "role_reference" | "scene" | "prop" | "image" | "video" | "audio" | "subtitle" | "cover";
  name: string;
  description: string;
  prompt: string;
  referenceUrl?: string;
  status: TaskStatus;
  relatedCharacterId?: string;
  isHistorical?: boolean;
  reusedFromAssetId?: string;
  reusedFromUpdatedAt?: string;
}

export interface StoryboardShot {
  id: string;
  projectId: string;
  episodeNo: number;
  sceneNo: number;
  shotNo: number;
  duration: number;
  /** Export-only trim offset; never persisted on the original storyboard. */
  videoTrimStart?: number;
  shotSize: string;
  cameraAngle: string;
  cameraMovement: string;
  characters: string[];
  scene: string;
  pictureDesc: string;
  dialogue: string;
  voiceOver: string;
  environmentSound: string;
  soundEffect: string;
  imagePrompt: string;
  videoPrompt: string;
  referenceAssetIds: string[];
  referenceMode?: "manual";
  status: TaskStatus;
  action?: string;
  orientation?: string;
  spatialRelation?: string;
  emotion?: string;
  segmentProfile?: SegmentProfile;
  sequenceNo?: number;
  startSeconds?: number;
  endSeconds?: number;
  boundaryType?: StoryboardBoundaryType;
  startState?: Record<string, unknown> | string;
  endState?: Record<string, unknown> | string;
  firstFramePrompt?: string;
  lastFramePrompt?: string;
  firstFrameAssetId?: string;
  lastFrameAssetId?: string;
  continuitySourceShotId?: string;
  promptVersion?: string;
}

export interface ProductionEpisode {
  id: string;
  contentProjectId: string;
  productionProjectId?: string;
  episodeNo: number;
  title: string;
  sourceStart: number;
  sourceEnd: number;
  sourceCharacterCount: number;
  targetDurationSeconds: number;
  status: ContentStepStatus;
  activeScriptVersion: number;
  scripts?: EpisodeScriptVersion[];
  createdAt: string;
  updatedAt: string;
}

export interface EpisodeScriptVersion {
  id: string;
  episodeId: string;
  version: number;
  status: ContentStepStatus;
  content: string;
  structuredResult: Record<string, unknown>;
  promptSnapshot: Record<string, unknown>;
  createdAt: string;
}

export interface ProjectWorkflow {
  project: Project;
  script?: ScriptDraft;
  characters: CharacterProfile[];
  assets: AssetItem[];
  storyboards: StoryboardShot[];
  tasks: GenerationTask[];
  qualityReports?: QualityReport[];
  feedbacks?: UserFeedback[];
  deliveryEdits?: import("./deliveryEdit.js").DeliveryEdit[];
  /** Present only on a materialized export workflow. */
  exportEdit?: import("./deliveryEdit.js").DeliveryEditReference;
}

export interface GenerationTask {
  contentProjectId?: string;
  id: string;
  projectId?: string;
  projectName?: string;
  jobId?: string;
  type: TaskType;
  title: string;
  provider: string;
  model: string;
  status: TaskStatus;
  progress: number;
  estimatedCredits: number;
  finalCredits?: number;
  billing?: { mode: string; listCredits: number; payableCredits: number; maximumCredits: number; discountPercent: number; policyVersion: number; usage?: import("./creditPricing.js").BillingUsage; releasedCredits?: number; costStatus?: string };
  errorReason?: string;
  estimatedSeconds?: number;
  refundPolicy?: string;
  retryable?: boolean;
  reviewRequired?: boolean;
  cancelable?: boolean;
  fallbackAvailable?: boolean;
  fallbackHint?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreditAccount {
  userId: string;
  balance: number;
  frozenBalance: number;
  totalRecharge: number;
  totalConsume: number;
}

export interface TaskOperationRow {
  id: string;
  kind: "generation" | "export";
  userId: string;
  projectId?: string;
  contentProjectId?: string;
  projectName?: string;
  title: string;
  type: string;
  status: string;
  provider?: string;
  model?: string;
  frozenCredits: number;
  chargedCredits: number;
  reviewRequired: boolean;
  remoteTaskId?: string;
  sourceFingerprint?: string;
  canQuery: boolean;
  canResolve: boolean;
  attempts: Array<{ id: string; state: string; startedAt: string; submittedAt?: string; finishedAt?: string }>;
  resolutions?: Array<{ id: string; actorId: string; reason: string; releasedCredits: number; createdAt: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface TaskResolutionResult {
  targetId: string;
  affectedTaskIds: string[];
  releasedCredits: number;
}

export interface CreditTransaction {
  id: string;
  type: CreditTransactionType;
  amount: number;
  balanceAfter: number;
  description: string;
  taskId?: string;
  projectId?: string;
  createdAt: string;
}

export interface CheckoutExpectation {
  planName: string;
  amountFen: number;
  credits: number;
  bonusCredits: number;
  discountPercent: number;
  priorityLevel: number;
}

export interface RechargeOrder {
  id: string;
  userId: string;
  planId?: string;
  planName: string;
  channel: "wechat" | "alipay" | "manual" | "mock";
  amountCny: number;
  amountFen?: number;
  kind?: "recharge" | "membership";
  codeUrl?: string;
  expiresAt?: string;
  reconcileError?: string;
  membershipStartsAt?: string;
  membershipEndsAt?: string;
  membershipDiscountPercent?: number;
  membershipPriorityLevel?: number;
  credits: number;
  bonusCredits: number;
  status: OrderStatus;
  paidAt?: string;
  invoiceStatus: InvoiceStatus;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  channel: string;
  providerTradeNo?: string;
  amountCny: number;
  status: PaymentStatus;
  callbackPayload?: string;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  orderId: string;
  title: string;
  taxNo?: string;
  email?: string;
  amountCny: number;
  status: InvoiceStatus;
  issuedAt?: string;
  createdAt: string;
}

export interface ExportJob {
  id: string;
  projectId: string;
  type: "tts" | "subtitle" | "video_export";
  storyboardIds?: string[];
  status: ExportJobStatus;
  /** Missing on older clients/records; treat it as unknown until the API verifies a saved source snapshot. */
  sourceStatus?: "current" | "stale" | "unknown";
  deliveryEdit?: import("./deliveryEdit.js").DeliveryEditReference;
  outputUrl?: string;
  downloadUrl?: string;
  previewUrl?: string;
  manifestUrl?: string;
  subtitleUrl?: string;
  audioUrl?: string;
  outputKind?: "mp4" | "diagnostic_bundle" | "audio" | "subtitle";
  ffmpegReady?: boolean;
  clipCount?: number;
  warnings?: string[];
  errorReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Plan {
  id: string;
  name: string;
  price: number;
  credits: number;
  bonusCredits: number;
  badge?: string;
  features: string[];
  shopUrl?: string;
  enabled?: boolean;
}

export interface MembershipPlan {
  id: string;
  name: string;
  monthlyPrice: number;
  monthlyCredits: number;
  discountPercent: number;
  priorityLevel: number;
  badge?: string;
  features: string[];
  shopUrl?: string;
  enabled: boolean;
}

export interface MembershipTerm {
  planId: string;
  planName: string;
  startsAt: string;
  endsAt: string;
  discountPercent: number;
  priorityLevel: number;
}

export interface MembershipStatus {
  active: MembershipTerm | null;
  paidThrough: string | null;
  autoRenew: false;
  scheduled?: MembershipTerm[];
  scheduledCount?: number;
  lastExpired?: MembershipTerm | null;
}

export interface RedeemCode {
  id: string;
  batchId?: string;
  code: string;
  name: string;
  credits: number;
  maxRedemptions: number;
  usedCount: number;
  enabled: boolean;
  batchEnabled?: boolean;
  startsAt?: string;
  endsAt?: string;
  status?: "active" | "disabled" | "used_up" | "expired" | "scheduled";
  createdAt: string;
  updatedAt?: string;
}

export interface RedeemCodeQuery {
  page?: number;
  pageSize?: number;
  codeId?: string;
  search?: string;
  status?: NonNullable<RedeemCode["status"]> | "all";
  batchId?: string;
  legacy?: boolean;
  distributable?: boolean;
}

export interface RedeemSummary {
  codes: number;
  active: number;
  scheduled: number;
  disabled: number;
  expired: number;
  used_up: number;
  redeemedCredits: number;
  remainingCredits: number;
  redemptions: number;
}

export interface RedeemCodePage {
  items: RedeemCode[];
  total: number;
  page: number;
  pageSize: number;
  summary: RedeemSummary;
}

export interface RedeemBatchRow {
  id: string;
  name: string;
  prefix: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  summary: RedeemSummary;
}

export interface RedeemBatchPage {
  items: RedeemBatchRow[];
  total: number;
  page: number;
  pageSize: number;
  legacyCodes: number;
}

export interface RedeemStatusResult {
  requested: number;
  changed: number;
  unchanged: number;
}

export interface RedeemReceipt {
  found: boolean;
  receipt?: RedeemHistoryPage["items"][number];
}

export interface RedeemBatchInput {
  name: string;
  prefix: string;
  credits: number;
  count: number;
  maxRedemptions?: number;
  enabled?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  requestId: string;
}

export interface RedeemHistoryPage {
  items: {
    id: string;
    name: string;
    maskedCode: string;
    credits: number;
    createdAt: string;
    user?: { id: string; name: string };
  }[];
  total: number;
  page: number;
  pageSize: number;
}

export { normalizeRedeemCode, redeemCodeStatus } from "./redeem.js";

export interface AdminUserRow {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role: string;
  credits: number;
  frozenCredits: number;
  totalRecharge: number;
  totalConsume: number;
  projects: number;
  status: string;
  hasPassword?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  commercial?: {
    membership: "active" | "scheduled" | "expired" | "none";
    planName?: string;
    currentEndsAt?: string;
    paidThrough?: string;
    onlinePaidOrders: number;
    onlinePaidCny: number;
  };
}

export interface ProviderCapability {
  supportsReferenceImage: boolean;
  supportsSeed: boolean;
  supportsImageToImage: boolean;
  supportsImageToVideo: boolean;
  supportsAsyncTask: boolean;
  maxDuration?: number;
  ratios: string[];
}

export interface ModelQuotaStatus {
  model: string;
  submissions: number;
  dailyLimit?: number;
  blockedUntil?: string;
  lastError?: string;
  updatedAt?: string;
  available: boolean;
  coolingDown: boolean;
  reason?: string;
}

export interface ModelProviderRouting {
  mode: "auto" | "manual";
  preferredModel?: string;
  modelPool: string[];
  activeModel?: string;
  quotaStatus: ModelQuotaStatus[];
}

export interface ModelProvider {
  id: string;
  name: string;
  modality: ModelModality;
  enabled: boolean;
  baseUrl?: string;
  iconUrl?: string;
  apiKeyConfigured?: boolean;
  apiKeyPreview?: string;
  models: string[];
  capability: ProviderCapability;
  costHint: string;
  routing?: ModelProviderRouting;
  connection?: import("./providerConnection.js").ProviderConnection;
  connectionSupported?: boolean;
  endpointConfigured?: boolean;
  platformDefault?: boolean;
  updatedAt?: string;
}

export interface ModelPrice {
  id: string;
  providerId?: string;
  providerName: string;
  modality: ModelModality;
  model: string;
  unit: "text_run" | "image" | "image2" | "video_second" | "tts_character" | "export";
  unitCredits: number;
  vendorCostCny: number;
  billing?: import("./creditPricing.js").OfficialCostRule;
  enabled: boolean;
}

export interface PromptTemplate {
  id: string;
  name: string;
  type: "planning" | "script" | "storyboard" | "character" | "image" | "video" | "review";
  version: string;
  enabled: boolean;
  summary: string;
  content?: string;
}

export interface AnalyticsEvent {
  id: string;
  userId?: string;
  sessionId?: string;
  eventName: string;
  entityType?: string;
  entityId?: string;
  projectId?: string;
  taskId?: string;
  sourceChannel?: string;
  campaignCode?: string;
  properties: Record<string, unknown>;
  createdAt: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  type: AnnouncementType;
  enabled: boolean;
  pinned: boolean;
  startsAt?: string;
  endsAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface HelpArticle {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: HelpArticleCategory;
  tags: string[];
  enabled: boolean;
  pinned: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserFeedback {
  id: string;
  userId: string;
  projectId?: string;
  taskId?: string;
  assetId?: string;
  stage: EvaluationStage;
  rating: number;
  usability: FeedbackUsability;
  tags: string[];
  content: string;
  source: string;
  status: FeedbackHandlingStatus;
  priority: FeedbackPriority;
  rootCause?: string;
  assignee?: string;
  resolution?: string;
  convertedDatasetId?: string;
  resolutionAttemptId?: string;
  resolutionReviewId?: string;
  version?: number;
  processedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface QualityReport {
  id: string;
  projectId: string;
  evaluationRunId?: string;
  taskId?: string;
  assetId?: string;
  stage: EvaluationStage;
  evaluatorType: "system" | "ai" | "user" | "admin";
  evidenceScope?: import("./evaluation.js").EvaluationEvidenceScope;
  totalScore: number;
  pass: boolean;
  dimensionScores: Record<string, number>;
  problems: string[];
  suggestions: string[];
  recommendedAction: string;
  promptVersion?: string;
  provider?: string;
  model?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PromptVersion {
  id: string;
  key: string;
  name: string;
  stage: EvaluationStage;
  purpose: "generation" | "evaluation";
  version: string;
  content: string;
  status: "draft" | "active" | "archived";
  owner?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type { ProductionPromptStage, ProductionPromptDefinition, ProductionPromptSummary, ProductionPromptVersion, ProductionPromptDetail, ProductionPromptDraft, ProductionPromptPreview } from "./productionPrompts.js";

export type ContentProjectMode = "same_genre" | "original" | "adaptation";
export type ContentStep = "source" | "analysis" | "strategy" | "outline" | "chapter" | "script" | "entity";
export type ContentStepStatus = "draft" | "running" | "succeeded" | "failed" | "confirmed" | "stale";

export interface StyleProfile {
  key: string;
  name: string;
  category: string;
  summary: string;
  characterRules: string[];
  sceneRules: string[];
  lightingRules: string[];
  cameraRules: string[];
  materialRules: string[];
  negativeRules: string[];
}

export interface ContentProjectSummary {
  id: string;
  title: string;
  mode: ContentProjectMode;
  status: ContentStepStatus;
  activeStep: ContentStep;
  styleProfile: StyleProfile;
  textProvider: string;
  textModel: string;
  updatedAt: string;
  sourceCount: number;
  chapterCount: number;
  scriptCount: number;
  hasEntities: boolean;
  importKey?: string;
  episodes?: ProductionEpisode[];
  brief?: import("./creatorAgent.js").CreatorBrief | null;
  revision?: number;
}

export interface ContentProductionPackage {
  projectId: string;
  productionProjectId?: string;
  brief?: import("./creatorAgent.js").CreatorBrief | null;
  revision?: number;
  episodes?: ProductionEpisode[];
  source?: { id: string; kind: "novel" | "short_story" | "idea" | "script"; title: string; content: string; updatedAt: string };
  analysis?: { id: string; version: number; status: ContentStepStatus; result: Record<string, unknown>; createdAt: string };
  outline?: { id: string; version: number; status: ContentStepStatus; result: Record<string, unknown>; createdAt: string };
  chapters?: Array<{ id: string; chapterNo: number; title: string; status: ContentStepStatus; content: string; updatedAt: string }>;
  script?: { id: string; version: number; status: ContentStepStatus; content: string; createdAt: string };
  entities?: {
    characters: Array<{ id: string; name: string; description: string }>;
    scenes: Array<{ id: string; name: string; description: string }>;
    props: Array<{ id: string; name: string; description: string }>;
  };
}

export interface ExperimentRun {
  id: string;
  name: string;
  stage: EvaluationStage;
  hypothesis: string;
  baselineVersion: string;
  candidateVersion: string;
  experimentType: "model" | "prompt" | "combined";
  datasetId?: string;
  datasetName?: string;
  baselineRunId?: string;
  candidateRunId?: string;
  baselineConfig: Record<string, unknown>;
  candidateConfig: Record<string, unknown>;
  metrics: {
    comparability?: import("./evaluation.js").EvaluationComparability;
    baselineScore: number;
    candidateScore: number;
    scoreDelta: number;
    baselinePassRate: number;
    candidatePassRate: number;
    passRateDelta: number;
    baselineReports: number;
    candidateReports: number;
    stageDeltas: Array<{ stage: EvaluationStage; baseline: number; candidate: number; delta: number }>;
    sampleDeltas: Array<{
      projectId: string;
      projectName?: string;
      stage: EvaluationStage;
      baseline?: number;
      candidate?: number;
      delta?: number;
      channel?: string;
      evidenceChanged?: boolean;
      status: "improved" | "regressed" | "same" | "new" | "missing";
    }>;
  };
  winner: "baseline" | "candidate" | "tie" | "pending";
  trafficRatio: number;
  successMetric: string;
  resultSummary: string;
  status: "draft" | "running" | "completed" | "paused";
  startAt?: string;
  endAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationDataset {
  id: string;
  name: string;
  description: string;
  source: string;
  projectIds: string[];
  stages: EvaluationStage[];
  filters: Record<string, unknown>;
  sampleCount: number;
  protocolVersion?: number;
  owner?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationDatasetInput {
  name: string;
  description?: string;
  source?: string;
  projectIds: string[];
  stages: EvaluationStage[];
  filters?: Record<string, unknown>;
  owner?: string;
}

export interface EvaluationRunUsage {
  ruleReports: number;
  llmReports: number;
  llmCalls: number;
  llmFailures: number;
  estimatedPromptItems: number;
  inputTokens?: number;
  outputTokens?: number;
  knownCostMicros?: number;
  unknownCostCalls?: number;
}

export interface EvaluationRunSummary {
  reportCount: number;
  passCount: number;
  passRate: number;
  averageScore: number;
  projectCount: number;
  stageScores: Array<{ stage: EvaluationStage; reports: number; passRate: number; averageScore: number }>;
  channels?: Array<{ channel: string; reports: number; passRate: number; averageScore: number }>;
}

export interface EvaluationRun {
  id: string;
  name: string;
  protocolVersion?: number;
  datasetId?: string;
  datasetName?: string;
  datasetSnapshot: Partial<EvaluationDataset>;
  projectIds: string[];
  stages: EvaluationStage[];
  mode: QualityEvaluationMode;
  evaluatorModels: QualityEvaluatorModel[];
  promptVersionId?: string;
  promptVersionName?: string;
  promptSnapshot: Partial<PromptVersion>;
  generationPromptVersionId?: string;
  generationPromptVersionName?: string;
  generationPromptSnapshot: Partial<PromptVersion>;
  maxLlmCalls: number;
  maxShotsPerPrompt: number;
  includeFeedback: boolean;
  status: EvaluationRunStatus;
  usage: EvaluationRunUsage;
  skipped: Array<{ projectId?: string; stage?: EvaluationStage; reason: string }>;
  summary: EvaluationRunSummary;
  errorReason?: string;
  primaryProjectId?: string;
  startedAt: string;
  finishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationRunDetail {
  run: EvaluationRun;
  reports: QualityReport[];
  attempts?: import("./evaluation.js").EvaluationAttempt[];
  calibration?: { reviewed: number; agreed: number; disagreed: number };
}

export interface EvaluationOverview {
  northStar: {
    effectiveProjects: number;
    totalProjects: number;
    completionRate: number;
  };
  funnel: Array<{
    stage: EvaluationStage;
    label: string;
    total: number;
    pass: number;
    passRate: number;
    averageScore: number;
  }>;
  feedback: {
    total: number;
    unusable: number;
    topTags: Array<{ tag: string; count: number }>;
  };
  failures: Array<{
    provider: string;
    model: string;
    stage: string;
    count: number;
    reason: string;
  }>;
  modelQuality: Array<{
    provider: string;
    model: string;
    stage: string;
    tasks: number;
    successRate: number;
    averageScore: number;
    credits: number;
  }>;
  recentReports: QualityReport[];
  recentFeedback: UserFeedback[];
}

export type QualityEventSource = "user_feedback" | "task_failure" | "model_error" | "evaluation_failure" | "manual_review";
export type QualityGateStatus = "pass" | "warning" | "blocked";

export interface QualityEventRow {
  id: string;
  source: QualityEventSource;
  sourceLabel: string;
  title: string;
  description: string;
  stage: string;
  priority: FeedbackPriority;
  status: FeedbackHandlingStatus | "detected" | "queued";
  rootCause: string;
  projectId?: string;
  projectName?: string;
  userName?: string;
  taskId?: string;
  taskTitle?: string;
  assetId?: string;
  provider?: string;
  model?: string;
  score?: number;
  latencyMs?: number;
  costCredits?: number;
  actionLabel: string;
  createdAt: string;
}

export interface QualityVocRow extends UserFeedback {
  projectName?: string;
  userName?: string;
  taskTitle?: string;
  compensationNeeded: boolean;
  customerAction: string;
}

export interface QualityModelMonitorRow {
  provider: string;
  model: string;
  modality: string;
  stage: string;
  tasks: number;
  successRate: number;
  failureRate: number;
  averageScore: number;
  averageLatencyMs: number;
  p95LatencyMs: number;
  credits: number;
  costCny: number;
  errorCount: number;
  topErrors: Array<{ reason: string; count: number }>;
  healthStatus: QualityGateStatus;
}

export interface QualitySampleRow {
  id: string;
  name: string;
  description: string;
  source: string;
  sampleType: "golden" | "badcase" | "regression" | "boundary" | "manual";
  sampleCount: number;
  stages: EvaluationStage[];
  projectIds: string[];
  owner?: string;
  latestRunName?: string;
  latestRunScore?: number;
  latestRunPassRate?: number;
  readiness: QualityGateStatus;
  createdAt: string;
  updatedAt: string;
}

export interface QualityAttributionRow {
  rootCause: string;
  count: number;
  open: number;
  resolved: number;
  averageScore: number;
  stages: string[];
  recommendation: string;
  recentEvents: QualityEventRow[];
}

export interface QualityReleaseGateRow {
  id: string;
  name: string;
  target: string;
  status: QualityGateStatus;
  metric: string;
  threshold: string;
  current: string;
  owner: string;
  action: string;
  updatedAt: string;
}

export interface QualityAssetLineageStage {
  stage: string;
  provider?: string;
  model?: string;
  promptVersion?: string;
  tasks: number;
  assets: number;
  reports: number;
  feedbacks: number;
  score: number;
  costCredits: number;
  status: QualityGateStatus;
  generatedAt?: string;
}

export interface QualityAssetLineageRow {
  projectId: string;
  projectName: string;
  userName: string;
  userEmail?: string;
  artStyle: string;
  videoRatio: string;
  modelRoutes: {
    text?: string;
    image?: string;
    video?: string;
  };
  roleThumbs: Array<{
    assetId: string;
    name: string;
    type: string;
    url?: string;
    status: string;
    characterId?: string;
  }>;
  storyboardThumbs: Array<{
    assetId: string;
    name: string;
    url?: string;
    status: string;
    shotNo?: string;
  }>;
  latestTasks: Array<{
    id: string;
    type: string;
    title: string;
    provider: string;
    model: string;
    status: TaskStatus;
    credits: number;
    errorReason?: string;
  }>;
  latestReports: Array<{
    id: string;
    stage: EvaluationStage;
    score: number;
    pass: boolean;
    action: string;
  }>;
  feedbackSummary: {
    total: number;
    unusable: number;
    topTags: string[];
  };
  totalCredits: number;
  safetyStatus: QualityGateStatus;
  stages: QualityAssetLineageStage[];
  updatedAt: string;
}

export interface QualityCenterOverview {
  summary: {
    successRate: number;
    failureRate: number;
    averageScore: number;
    p95LatencyMs: number;
    costAnomalies: number;
    modelHealth: number;
    openEvents: number;
    sampleCount: number;
  };
  events: QualityEventRow[];
  voc: QualityVocRow[];
  modelMonitoring: QualityModelMonitorRow[];
  lab: {
    datasets: EvaluationDataset[];
    runs: EvaluationRun[];
    recentReports: QualityReport[];
  };
  samples: QualitySampleRow[];
  attribution: QualityAttributionRow[];
  releaseGates: QualityReleaseGateRow[];
  lineage: QualityAssetLineageRow[];
  stageOptimization: {
    windowDays: number;
    bottleneck?: "content" | "assets" | "storyboard" | "final";
    rows: Array<{
      key: "content" | "assets" | "storyboard" | "final";
      label: string;
      stages: EvaluationStage[];
      reportCount: number;
      averageScore: number;
      passRate: number;
      openFeedback: number;
      unusableFeedback: number;
      failedTasks: number;
      topProblems: string[];
      topRootCauses: string[];
      recommendation: string;
      health: QualityGateStatus;
    }>;
  };
  generatedAt: string;
}

export interface QualityProjectRow {
  project: Project;
  userName: string;
  userEmail?: string;
  reports: QualityReport[];
  feedbacks: UserFeedback[];
  latestStage: EvaluationStage | "none";
  averageScore: number;
  blockedReasons: string[];
}

export interface QualityEvaluatorModel {
  provider: string;
  model: string;
  name?: string;
}

export interface QualityEvaluationRunInput {
  requestId?: string;
  budgetCny?: number;
  datasetId?: string;
  runName?: string;
  projectIds?: string[];
  stages?: EvaluationStage[];
  mode: QualityEvaluationMode;
  evaluatorModels?: QualityEvaluatorModel[];
  promptVersionId?: string;
  generationPromptVersionId?: string;
  maxLlmCalls?: number;
  maxShotsPerPrompt?: number;
  includeFeedback?: boolean;
}

export interface QualityEvaluationRunResult {
  run?: EvaluationRun;
  projects: number;
  stages: EvaluationStage[];
  mode: QualityEvaluationMode;
  reports: QualityReport[];
  skipped: Array<{ projectId?: string; stage?: EvaluationStage; reason: string }>;
  usage: EvaluationRunUsage;
}

export interface FeedbackInput {
  projectId?: string;
  taskId?: string;
  assetId?: string;
  stage: EvaluationStage;
  rating: number;
  usability: FeedbackUsability;
  tags: string[];
  content?: string;
  source?: string;
}

export interface AnalyticsEventInput {
  sessionId?: string;
  eventName: string;
  entityType?: string;
  entityId?: string;
  projectId?: string;
  taskId?: string;
  sourceChannel?: string;
  campaignCode?: string;
  properties?: Record<string, unknown>;
}

export interface WorkbenchSummary {
  userName: string;
  projects: number;
  storyboards: number;
  runningTasks: number;
  credits: number;
  /** Account-wide counts; recent lists are only presentation samples. */
  actionCounts?: { waiting: number; active: number; failed: number; review?: number };
  actionProjects?: Project[];
  updatedAt?: string;
  recentProjects: Project[];
  recentTasks: GenerationTask[];
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    type: AnnouncementType;
    pinned?: boolean;
  }>;
}

export interface CreationEstimate {
  words: number;
  suggestedEpisodes: number;
  estimatedCredits: number;
  mode: "nine_grid" | "twenty_five_grid" | "director";
  notes: string[];
  breakdown?: Array<{
    label: string;
    providerId?: string;
    model?: string;
    quantity: number;
    unitCredits: number;
    totalCredits: number;
    hint: string;
  }>;
  assumptions?: {
    shotsPerEpisode: number;
    totalShots: number;
    videoSecondsPerShot: number;
    includeVideo: boolean;
  };
}

export interface CreateProjectInput {
  title: string;
  sourceType: "novel" | "short_story" | "idea" | "script" | "excel";
  content: string;
  mode: "nine_grid" | "twenty_five_grid" | "director";
  genre: string;
  videoRatio: "9:16" | "16:9" | "1:1";
  artStyle: string;
  targetEpisodes?: number;
  /** User-confirmed ceiling for the text creation reservation; required by the HTTP start endpoint. */
  maxCredits?: number;
  /** Persist across retries of one logical creation; required by the HTTP start endpoint. */
  requestId?: string;
  textProvider?: string;
  textModel?: string;
  imageProvider?: string;
  imageModel?: string;
  imageSize?: string;
  imageQuality?: string;
  videoProvider?: string;
  videoModel?: string;
  baseUrl?: string;
  apiKey?: string;
  episodeScripts?: Array<{ episodeNo: number; title: string; content: string }>;
  entityHints?: { characters?: string[]; scenes?: string[]; props?: string[] };
}

export type SupportTicketCategory = "account" | "billing" | "generation" | "export" | "other";
export type SupportTicketStatus = "open" | "answered" | "closed";

export interface SupportTicketSummary {
  id: string;
  userId: string;
  userName: string;
  subject: string;
  category: SupportTicketCategory;
  status: SupportTicketStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
}

export interface SupportTicketMessage {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: "user" | "staff";
  body: string;
  createdAt: string;
}

export interface SupportTicketDetail {
  ticket: SupportTicketSummary;
  messages: SupportTicketMessage[];
}

export interface SupportTicketList {
  items: SupportTicketSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SupportTicketMutationResult extends SupportTicketDetail {
  replayed: boolean;
}

export interface CreateSupportTicketInput {
  requestId: string;
  subject: string;
  category: SupportTicketCategory;
  body: string;
}

export interface ReplySupportTicketInput {
  requestId: string;
  expectedVersion: number;
  body: string;
}

export interface CloseSupportTicketInput {
  expectedVersion: number;
}

export interface AdminActivityDay {
  date: string;
  tasks: number;
  newUsers: number;
  creditsConsumed: number;
  redemptions: number;
  redeemedCredits: number;
}

export interface AdminSummary {
  users: number;
  projects: number;
  tasksToday: number;
  successRate: number;
  creditsConsumed: number;
  /** No vendor invoice/usage-cost ledger is connected yet; unknown is not zero. */
  providerCost: number | null;
  creditsRevenueEstimate?: number | null;
  paidRechargeCny?: number;
  totalTasks?: number;
  completedTasks?: number;
  providerCostStatus?: "unavailable" | "recorded";
  metricsNote?: string;
  unreconciledCredits?: number;
  metricTimezone?: "Asia/Shanghai";
  refundCredits?: number;
  failedTasks?: number;
  /** Last 30 calendar days including today, in Asia/Shanghai; zero-filled after querying. */
  activity?: AdminActivityDay[];
  operations?: { openTickets: number; pendingWorks: number; pendingOrders: number; activeTasks: number; updatedAt: string };
  grossMarginEstimate?: number | null;
  grossMarginRate?: number | null;
  costByStage?: Array<{
    stage: string;
    tasks: number;
    credits: number;
    providerCost: number | null;
    failed: number;
    successRate: number;
  }>;
  costByModel?: Array<{
    provider: string;
    model: string;
    modality: string;
    tasks: number;
    credits: number;
    providerCost: number | null;
    failed: number;
    successRate: number;
  }>;
}

export interface ModelTestResult {
  ok: boolean;
  mode: "real" | "local" | "failed";
  provider: string;
  model: string;
  message: string;
}

export interface ImageModelTestResult {
  ok: boolean;
  mode: "real" | "local" | "queued" | "failed";
  provider: string;
  model: string;
  hasImageUrl: boolean;
  imageUrl?: string;
  prompt?: string;
  latencyMs?: number;
  message: string;
}

export interface VideoModelTestResult {
  ok: boolean;
  mode: "real" | "local" | "queued" | "config" | "failed";
  provider: string;
  model: string;
  latencyMs?: number;
  taskId?: string;
  videoUrl?: string;
  message: string;
}

export interface OpenSourceAdapterInfo {
  id: string;
  name: string;
  sourceRepo: string;
  licenseNote: string;
  capabilities: string[];
  workflow?: string[];
  rules?: string[];
  requiredEnv?: string[];
}

export interface VisualPipelineDescriptor {
  id: string;
  name: string;
  kind: "video" | "workflow" | "lipsync" | "tts";
  providerAliases: string[];
  defaultBaseUrl?: string;
  defaultModel?: string;
  envKeys: string[];
  capability: string[];
  status: "ready" | "missing_key" | "disabled" | "not_configured" | "not_integrated";
  message: string;
}

export interface VisualPipelineTestResult extends VisualPipelineDescriptor {
  ok: boolean;
  latencyMs: number;
}

export interface BatchGenerationResult {
  project: Project;
  task: GenerationTask;
  assetsCreated: number;
  /** 服务端筛选补充说明（如：不属于项目的分镜被忽略、批量上限截断等）。 */
  message?: string;
}

export interface StoryboardExportRow {
  shot: string;
  duration: number;
  shotSize: string;
  cameraMovement: string;
  characters: string;
  scene: string;
  pictureDesc: string;
  dialogue: string;
  voiceOver: string;
  soundEffect: string;
  imagePrompt: string;
  videoPrompt: string;
  referenceAssetIds: string;
}

export interface DirectorStoryboardRow {
  id: string;
  shotId: string;
  shotNo: string;
  duration: number;
  lens: string;
  fov: number;
  shotSize: string;
  cameraAngle: string;
  cameraMovement: string;
  sketchPrompt: string;
  directorNotes: string[];
  blockingNotes: string[];
  seedancePrompt: string;
  blockingSvg: string;
}

export interface DirectorStoryboardPackage {
  title: string;
  htmlUrl: string;
  markdownUrl: string;
  rows: DirectorStoryboardRow[];
  stats: {
    shots: number;
    duration: number;
    avgShotDuration: number;
  };
}

export interface StoryboardSceneCard {
  id: string;
  name: string;
  description: string;
  prompt: string;
  referenceUrl?: string;
  shots: number;
  lockedAnchors: string[];
}

export interface StoryboardQualityGate {
  stage: string;
  threshold: number;
  checks: string[];
  blockReason: string;
}

export interface StoryboardAutoRepairRule {
  trigger: string;
  action: string;
  fallback: string;
}

export interface StoryboardProductionPackage {
  version: "v1" | "v2" | "v3";
  meaning: string;
  goals: string[];
  workflow: string[];
  v1: {
    characterIdentity: string[];
    storyboardPromptRules: string[];
    seedancePromptRules: string[];
    selfCheck: string[];
  };
  v2: {
    sceneCards: StoryboardSceneCard[];
    shotVersionPolicy: string[];
    qualityGates: StoryboardQualityGate[];
    selfCheck: string[];
  };
  v3: {
    promptVersioning: string[];
    autoRepair: StoryboardAutoRepairRule[];
    dataFlywheel: string[];
    selfCheck: string[];
  };
  projectSnapshot: {
    characters: number;
    roleIdentityBoards: number;
    sceneCards: number;
    shots: number;
    storyboardImages: number;
    videoClips: number;
  };
}

export interface WritingAgentInput {
  title: string;
  premise: string;
  genre?: string;
  targetChapters?: number;
  chapterWords?: number;
}

export interface WritingAgentChapter {
  chapterNo: number;
  title: string;
  goal: string;
  conflict: string;
  hook: string;
  continuityNotes: string[];
}

export interface WritingAgentOutput {
  title: string;
  logline: string;
  worldRules: string[];
  characterArcs: Array<{
    name: string;
    role: string;
    desire: string;
    wound: string;
    change: string;
  }>;
  volumeOutline: Array<{
    volumeNo: number;
    title: string;
    promise: string;
    turningPoint: string;
  }>;
  chapters: WritingAgentChapter[];
  memoryCards: Array<{
    key: string;
    value: string;
    updateRule: string;
  }>;
  reviewChecklist: string[];
}

export interface CharacterConsistencyInput {
  projectId?: string;
  storyTitle: string;
  characters: Array<Pick<CharacterProfile, "name" | "identity" | "appearance" | "costume" | "personality" | "seed" | "consistencyLevel">>;
  artStyle: string;
}

export interface CharacterConsistencyOutput {
  projectId?: string;
  referencePlan: Array<{
    characterName: string;
    anchorPrompt: string;
    negativePrompt: string;
    seed: number;
    requiredViews: string[];
    lockedTraits: string[];
    driftRisks: string[];
  }>;
  shotUsageRules: string[];
  derivativeRules: string[];
}

export interface RelayRoutePreview {
  id: string;
  name: string;
  modality: ModelModality;
  enabled: boolean;
  models: string[];
  health: "ready" | "missing_key" | "disabled" | "unknown";
  pricingHint: string;
  routingWeight: number;
}

export interface RelayGatewayPolicy {
  compatibleEndpoint: string;
  routingMode: "cost_first" | "quality_first" | "latency_first" | "manual";
  accountSharing: "disabled" | "internal_pool";
  billingUnit: "credits";
  routes: RelayRoutePreview[];
  notes: string[];
}

export const supportedInputTypes = [
  "长篇小说",
  "短篇故事",
  "一句话脑洞",
  "已有剧本",
  "Excel 分镜表"
] as const;

export const productionPipeline = [
  "输入解析",
  "策划拆解",
  "剧本改编",
  "角色一致性",
  "镜头分镜",
  "分镜图",
  "图生视频",
  "配音字幕",
  "合成导出"
] as const;

export * from "./creativeQuality.js";

export const roleConsistencyRules = [
  "角色先生成稳定身份卡，再生成参考资产，后续分镜只引用角色资产，不在分镜里重新发明外貌。",
  "角色提示词必须包含身份、五官气质、发型、服装主色、稳定配饰和负面约束。",
  "同一角色在同一项目内固定 seed；换装、变身等需要建立衍生角色资产，而不是直接改主资产。",
  "分镜提示词主要描述动作、情绪、空间关系和镜头语言，外貌由角色资产承接。",
  "多人同框时必须写清左右站位、朝向和可辨识特征，避免同款分身。"
] as const;

export const storyboardQualityRules = [
  "台词零删改：剧本台词进入分镜后不得合并、精简或省略。",
  "单镜头建议 2-8 秒，长台词或长 VO 必须拆镜；特殊长镜头最多 12 秒。",
  "场内人物不能无故消失，必须有视觉落点、动作承接或声音留痕。",
  "同场镜头需要景别、视角、动作或情绪变化，避免连续 3 个同景别。",
  "每条分镜必须包含景别、运镜、画面描述、台词/旁白、音效、图片提示词、视频提示词和关联资产。",
  "角色外观由角色资产提供，分镜提示词主要描述动作、状态、情绪、空间和镜头。",
  "跨场转场优先使用动作、情绪、视线或声音承接；不滥用花哨转场。",
  "图片/视频提示词必须引用真实资产 ID，不虚构不存在的角色、场景和道具。"
] as const;
