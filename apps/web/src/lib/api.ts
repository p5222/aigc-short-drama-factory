import type {
  AdminSummary,
  AdminUserRow,
  AnalyticsEventInput,
  AssetItem,
  BatchGenerationResult,
  CreditAccount,
  CreditTransaction,
  CreateProjectInput,
  CreationEstimate,
  DirectorStoryboardPackage,
  DirectorStoryboardRow,
  EvaluationDataset,
  EvaluationDatasetInput,
  ExperimentRun,
  EvaluationOverview,
  QualityCenterOverview,
  EvaluationRun,
  EvaluationRunDetail,
  EvaluationReviewInput,
  FeedbackInput,
  ExportJob,
  DeliveryEdit,
  DeliveryEditClip,
  DeliveryEditReference,
  GenerationTask,
  HelpArticle,
  ImageModelTestResult,
  InvoiceRecord,
  MembershipPlan,
  MembershipStatus,
  ModelPrice,
  ModelProvider,
  ProviderConnection,
  PlatformSettingView,
  PlatformSettingUpdate,
  SettingGroup,
  ModelTestResult,
  PaymentRecord,
  PagedResult,
  PlatformAnnouncement,
  Plan,
  Project,
  ProjectWorkflow,
  ProjectCanvas,
  ShotProductionQuote,
  ShotProductionConfirmation,
  SaveProjectCanvas,
  PromptTemplate,
  PromptVersion,
  ProductionPromptSummary,
  ProductionPromptDetail,
  ProductionPromptDraft,
  ProductionPromptPreview,
  QualityEvaluationRunInput,
  QualityEvaluationRunResult,
  QualityProjectRow,
  QualityReport,
  RechargeOrder,
  RelayGatewayPolicy,
  RedeemCode,
  RedeemBatchInput,
  RedeemHistoryPage,
  RedeemCodeQuery,
  RedeemCodePage,
  RedeemBatchPage,
  RedeemReceipt,
  RedeemStatusResult,
  StoryboardExportRow,
  StoryboardProductionPackage,
  StoryboardShot,
  ShowcaseWork,
  ShowcaseWorkInput,
  SupportTicketStatus,
  SupportTicketList,
  SupportTicketDetail,
  SupportTicketMutationResult,
  CreateSupportTicketInput,
  ReplySupportTicketInput,
  CloseSupportTicketInput,
  UserFeedback,
  VideoModelTestResult,
  OpenSourceAdapterInfo,
  VisualPipelineDescriptor,
  VisualPipelineTestResult,
  WritingAgentInput,
  WritingAgentOutput,
  CharacterConsistencyInput,
  CharacterConsistencyOutput,
  WorkbenchSummary
} from "@aifilm/shared";
import { requestBlob as httpRequestBlob, requestJson, requestText as httpRequestText } from "./httpClient";
import type { CheckoutExpectation, CreditPricingOverview, CreditPolicy, OfficialCostRule, CreditPage, CreditAccountRow, CreditFundingRow, CreditBillingTask, CreditLedgerPage } from "@aifilm/shared";

export interface AuthUser {
  id: string;
  name: string;
  email?: string;
  emailVerified?: boolean;
  phone?: string;
  avatarUrl?: string;
  role: string;
  status: string;
}

export interface AuthResult {
  token: string;
  user: AuthUser;
}
export interface RegistrationPolicy {
  emailDomain: "qq.com";
  phoneRequired: true;
  smsRequired: false;
  emailVerificationRequired: true;
  mailAvailable: boolean;
  codeTtlSeconds: number;
  resendAfterSeconds: number;
}

export interface AdminContentProject {
  id: string;
  title: string;
  mode: string;
  status: string;
  activeStep: string;
  styleProfile: Record<string, unknown>;
  updatedAt: string;
  user?: { id: string; name: string; email?: string };
  counts: { sources: number; analyses: number; outlines: number; chapters: number; scripts: number };
}

export type ProviderUpdateInput = Partial<Pick<ModelProvider, "name" | "modality" | "enabled" | "models" | "costHint">> & {
  baseUrl?: string | null; iconUrl?: string | null; apiKey?: string | null;
  connection?: ProviderConnection; expectedUpdatedAt?: string;
  routing?: { mode?: "auto" | "manual"; preferredModel?: string; modelPool?: string[] };
};
export type ProviderCreateInput = Pick<ModelProvider, "name" | "modality" | "enabled" | "models" | "costHint"> & {
  id?: string; baseUrl?: string; iconUrl?: string; apiKey?: string; connection?: ProviderConnection;
  routing?: ProviderUpdateInput["routing"]; unitCredits?: number; vendorCostCny?: number;
};
export interface ConfigurationReadiness {
  items: Array<{ id: string; title: string; state: "ready" | "missing" | "paused"; detail: string; module: string }>;
  checkedAt: string; scope: "configuration";
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  return requestJson<T>(path, options);
}

async function requestText(path: string, options?: RequestInit): Promise<string> {
  return httpRequestText(path, options);
}

async function requestBlob(path: string, options?: RequestInit): Promise<Blob> {
  return httpRequestBlob(path, options);
}

export const api = {
  configurationReadiness: () => request<ConfigurationReadiness>("/admin/configuration-readiness"),
  platformSettings: (group: SettingGroup) => request<PlatformSettingView>(`/admin/settings/${group}`),
  savePlatformSettings: (group: SettingGroup, input: PlatformSettingUpdate) =>
    request<PlatformSettingView>(`/admin/settings/${group}`, { method: "PATCH", body: JSON.stringify(input) }),
  testPlatformSettings: (group: "email" | "payment") =>
    request<{ ok: boolean; mode: string; message: string }>(`/admin/settings/${group}/test`, { method: "POST" }),
  adminContentProjects: () => request<AdminContentProject[]>("/admin/content-projects"),
  login: (input: { account: string; password: string }) =>
    request<AuthResult>("/auth/login", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  registrationPolicy: () => request<RegistrationPolicy>("/auth/registration-policy"),
  sendRegistrationCode: (email: string) =>
    request<{ sent: true; expiresInSeconds: number; resendAfterSeconds: number }>("/auth/email/send", {
      method: "POST", body: JSON.stringify({ email })
    }),
  verifyRegistrationCode: (email: string, code: string) =>
    request<{ verificationToken: string; expiresInSeconds: number }>("/auth/email/verify", {
      method: "POST", body: JSON.stringify({ email, code })
    }),
  register: (input: { phone: string; email: string; password: string; verificationToken: string }) =>
    request<AuthResult>("/auth/register", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  me: () => request<{ user: AuthUser }>("/auth/me"),
  sendBindingCode: (input: { email: string; currentPassword: string }) =>
    request<{ sent: true; resendAfterSeconds: number }>("/auth/email-binding/send", { method: "POST", body: JSON.stringify(input) }),
  verifyBindingCode: (input: { email: string; currentPassword: string; code: string }) =>
    request<{ verificationToken: string; expiresInSeconds: number }>("/auth/email-binding/verify", { method: "POST", body: JSON.stringify(input) }),
  sendRecoveryCode: (email: string) =>
    request<{ sent: true; resendAfterSeconds: number }>("/auth/recovery/send", { method: "POST", body: JSON.stringify({ email }) }),
  verifyRecoveryCode: (email: string, code: string) =>
    request<{ verificationToken: string; expiresInSeconds: number }>("/auth/recovery/verify", { method: "POST", body: JSON.stringify({ email, code }) }),
  resetPassword: (input: { email: string; verificationToken: string; newPassword: string }) =>
    request<{ ok: true; requiresLogin: true }>("/auth/recovery/reset", { method: "POST", body: JSON.stringify(input) }),
  updateProfile: (input: { name?: string; email?: string; avatarUrl?: string | null; currentPassword?: string; verificationToken?: string }) =>
    request<{ user: AuthUser; requiresLogin?: boolean }>("/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>("/auth/password", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  logout: () =>
    request<{ ok: boolean }>("/auth/logout", {
      method: "POST"
    }),
  workbench: () => request<WorkbenchSummary>("/workbench/summary"),
  projects: () => request<Project[]>("/projects"),
  deleteProject: (id: string) => request<{ id: string; deleted: boolean }>(`/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),
  pruneProjectsToLatest: () =>
    request<{ keptProjectId?: string; keptProjectName?: string; deletedProjects: number; deletedTasks: number; deletedTransactions: number }>(
      "/projects/prune-to-latest",
      { method: "POST" }
    ),
  tasks: () => request<GenerationTask[]>("/tasks"),
  creditAccount: () => request<CreditAccount>("/credits/account"),
  transactions: () => request<CreditTransaction[]>("/credits/transactions"),
  creditLedger: (query: Record<string, string | number>) => request<CreditLedgerPage>(`/credits/ledger?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`),
  exportCreditLedger: (query: Record<string, string | number>, admin = false) => requestBlob(`/${admin ? "admin/credits" : "credits"}/ledger.csv?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`),
  creditPricing: () => request<CreditPricingOverview>("/admin/credits/pricing"),
  saveCreditPolicy: (expectedVersion: number, policy: CreditPolicy) => request<{ version: number; policy: CreditPolicy }>("/admin/credits/policy", { method: "PATCH", body: JSON.stringify({ expectedVersion, policy }) }),
  saveCreditCostRule: (input: { priceId: string; expectedUpdatedAt: string; expectedPolicyVersion: number; rule: OfficialCostRule | null }) => request<{ saved: boolean }>("/admin/credits/cost-rule", { method: "POST", body: JSON.stringify(input) }),
  creditAccounts: (page: number, keyword = "") => request<CreditPage<CreditAccountRow> & { totals: { balance: number | null; frozenBalance: number | null; totalConsume: number | null } }>(`/admin/credits/accounts?page=${page}&keyword=${encodeURIComponent(keyword)}`),
  creditFunding: (userId: string) => request<{ items: CreditFundingRow[]; limit: number }>(`/admin/credits/funding?userId=${encodeURIComponent(userId)}`),
  adminCreditLedger: (userId: string, page: number, type = "") => request<CreditLedgerPage>(`/admin/credits/ledger?userId=${encodeURIComponent(userId)}&page=${page}&type=${encodeURIComponent(type)}`),
  creditBillingTasks: (page: number, keyword = "", status = "") => request<CreditPage<CreditBillingTask>>(`/admin/credits/tasks?page=${page}&keyword=${encodeURIComponent(keyword)}&status=${encodeURIComponent(status)}`),
  verifyCreditCost: (input: { taskId: string; expectedUpdatedAt: string; costMicros: number; invoiceReference: string }) => request<{ verified: boolean }>("/admin/credits/verify-cost", { method: "POST", body: JSON.stringify(input) }),
  orders: () => request<RechargeOrder[]>("/billing/orders"),
  paymentAvailability: () => request<{ wechat: boolean; membership: boolean; autoRenew: false }>("/billing/availability"),
  membership: () => request<MembershipStatus>("/billing/membership"),
  checkout: (input: { planId: string; kind: "recharge" | "membership"; requestId: string; expected: CheckoutExpectation }) =>
    request<RechargeOrder>("/billing/checkout", { method: "POST", body: JSON.stringify(input) }),
  paymentOrder: (id: string) => request<RechargeOrder>(`/billing/orders/${encodeURIComponent(id)}`),
  resumeCheckout: (id: string) => request<RechargeOrder>(`/billing/orders/${encodeURIComponent(id)}/checkout`, { method: "POST" }),
  createOrder: (input: { planId: string; channel?: "wechat" | "alipay" | "manual" | "mock" }) =>
    request<RechargeOrder>("/billing/orders", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  mockRechargeCallback: (input: { orderId: string; channel?: string; providerTradeNo?: string; amountCny?: number }) =>
    request<{ order: RechargeOrder; payment: PaymentRecord }>("/billing/mock-callback", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  payments: () => request<PaymentRecord[]>("/billing/payments"),
  invoices: () => request<InvoiceRecord[]>("/billing/invoices"),
  requestInvoice: (input: { orderId: string; title: string; taxNo?: string; email?: string }) =>
    request<InvoiceRecord>("/billing/invoices", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  redeemCode: (code: string) =>
    request<CreditAccount>("/credits/redeem", {
      method: "POST",
      body: JSON.stringify({ code })
    }),
  redeemHistory: (page = 1) => request<RedeemHistoryPage>(`/credits/redemptions?page=${page}`),
  redeemReceipt: (code: string) => request<RedeemReceipt>("/credits/redeem/receipt", { method: "POST", body: JSON.stringify({ code }) }),
  plans: () => request<Plan[]>("/plans"),
  membershipPlans: () => request<MembershipPlan[]>("/membership-plans"),
  providers: () => request<ModelProvider[]>("/providers"),
  modelPrices: () => request<ModelPrice[]>("/model-prices"),
  templates: () => request<PromptTemplate[]>("/templates"),
  helpArticles: () => request<HelpArticle[]>("/help/articles"),
  publicShowcaseWorks: (page = 1, pageSize = 20, category = "全部", keyword = "") =>
    request<PagedResult<ShowcaseWork>>(`/showcase/works?page=${page}&pageSize=${pageSize}&category=${encodeURIComponent(category)}&keyword=${encodeURIComponent(keyword)}`),
  myShowcaseWorks: (projectId?: string) => request<ShowcaseWork[]>(`/showcase/mine${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`),
  createShowcaseWork: (input: ShowcaseWorkInput) =>
    request<ShowcaseWork>("/showcase/works", { method: "POST", body: JSON.stringify(input) }),
  resubmitShowcaseWork: (id: string, input?: ShowcaseWorkInput) =>
    request<ShowcaseWork>(`/showcase/works/${id}/submit`, { method: "POST", ...(input ? { body: JSON.stringify(input) } : {}) }),
  trackEvent: (input: AnalyticsEventInput) =>
    request<{ ok: boolean }>("/analytics/events", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  submitFeedback: (input: FeedbackInput) =>
    request<UserFeedback>("/feedback", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  adminSummary: () => request<AdminSummary>("/admin/summary"),
  adminShowcaseWorks: (page = 1, pageSize = 20, status = "all", keyword = "") =>
    request<PagedResult<ShowcaseWork>>(`/admin/showcase/works?page=${page}&pageSize=${pageSize}&status=${encodeURIComponent(status)}&keyword=${encodeURIComponent(keyword)}`),
  updateAdminShowcaseWork: (id: string, input: Partial<Pick<ShowcaseWork, "title" | "description" | "category" | "creatorName" | "coverUrl" | "videoUrl" | "durationLabel" | "featured" | "sortOrder">> & { expectedUpdatedAt: string }) =>
    request<ShowcaseWork>(`/admin/showcase/works/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ ...input, authorName: input.creatorName })
    }),
  reviewAdminShowcaseWork: (id: string, input: { decision: "approve" | "reject"; note?: string; expectedUpdatedAt: string }) =>
    request<ShowcaseWork>(`/admin/showcase/works/${id}/review`, { method: "POST", body: JSON.stringify(input) }),
  adminAnnouncements: () => request<PlatformAnnouncement[]>("/admin/announcements"),
  adminHelpArticles: () => request<HelpArticle[]>("/admin/help-articles"),
  createAnnouncement: (input: Pick<PlatformAnnouncement, "title" | "body" | "type" | "enabled" | "pinned"> & { startsAt?: string | null; endsAt?: string | null }) =>
    request<PlatformAnnouncement>("/admin/announcements", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  updateAnnouncement: (
    id: string,
    input: Partial<Pick<PlatformAnnouncement, "title" | "body" | "type" | "enabled" | "pinned">> & { startsAt?: string | null; endsAt?: string | null }
  ) =>
    request<PlatformAnnouncement>(`/admin/announcements/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  deleteAnnouncement: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/admin/announcements/${id}`, {
      method: "DELETE"
    }),
  createHelpArticle: (input: Pick<HelpArticle, "title" | "content" | "category" | "tags" | "enabled" | "pinned" | "sortOrder"> & { summary?: string }) =>
    request<HelpArticle>("/admin/help-articles", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  updateHelpArticle: (
    id: string,
    input: Partial<Pick<HelpArticle, "title" | "summary" | "content" | "category" | "tags" | "enabled" | "pinned" | "sortOrder">>
  ) =>
    request<HelpArticle>(`/admin/help-articles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  deleteHelpArticle: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/admin/help-articles/${id}`, {
      method: "DELETE"
    }),
  adminEvaluationOverview: () => request<EvaluationOverview>("/admin/evaluation/overview"),
  adminQualityCenter: () => request<QualityCenterOverview>("/admin/quality-center"),
  adminQualityProjects: () => request<QualityProjectRow[]>("/admin/evaluation/projects"),
  adminEvaluationDatasets: () => request<EvaluationDataset[]>("/admin/evaluation/datasets"),
  adminEvaluationDatasetsPage: (page = 1, pageSize = 20, keyword = "") =>
    request<PagedResult<EvaluationDataset>>(`/admin/evaluation/datasets/page?page=${page}&pageSize=${pageSize}&keyword=${encodeURIComponent(keyword)}`),
  createEvaluationDataset: (input: EvaluationDatasetInput) =>
    request<EvaluationDataset>("/admin/evaluation/datasets", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deleteEvaluationDataset: (id: string) =>
    request<{ id: string; deleted: boolean; detachedRuns: number }>(`/admin/evaluation/datasets/${id}`, {
      method: "DELETE"
    }),
  adminEvaluationRuns: () => request<EvaluationRun[]>("/admin/evaluation/runs"),
  adminEvaluationRunsPage: (page = 1, pageSize = 20, keyword = "", status = "all") =>
    request<PagedResult<EvaluationRun>>(`/admin/evaluation/runs/page?page=${page}&pageSize=${pageSize}&keyword=${encodeURIComponent(keyword)}&status=${encodeURIComponent(status)}`),
  adminEvaluationRunDetail: (id: string) => request<EvaluationRunDetail>(`/admin/evaluation/runs/${id}`),
  adminEvaluationRequest: (requestId: string) => request<EvaluationRunDetail>(`/admin/evaluation/requests/${encodeURIComponent(requestId)}`),
  adminEvaluationMedia: (id: string) => request<Array<{ id: string; name: string; type: string; available: boolean; url?: string; reason?: string }>>(`/admin/evaluation/attempts/${id}/media`),
  reviewEvaluationAttempt: (id: string, input: EvaluationReviewInput) =>
    request<{ id: string; version: number }>(`/admin/evaluation/attempts/${id}/reviews`, { method: "POST", body: JSON.stringify(input) }),
  reconcileEvaluationAttempt: (id: string, input: { requestId: string; outcome: "provider_completed" | "provider_failed"; reason: string; reference: string }) =>
    request<{ id: string; reconciled: boolean }>(`/admin/evaluation/attempts/${id}/reconcile`, { method: "POST", body: JSON.stringify(input) }),
  convertFeedbackDataset: (id: string) => request<{ feedback: UserFeedback; dataset: EvaluationDataset }>(`/admin/feedback/${id}/dataset`, { method: "POST" }),
  adminFeedback: (limit = 200) => request<UserFeedback[]>(`/admin/feedback?limit=${limit}`),
  adminFeedbackPage: (page = 1, pageSize = 20, keyword = "", stage = "all", status = "all") =>
    request<PagedResult<UserFeedback>>(`/admin/feedback/page?page=${page}&pageSize=${pageSize}&keyword=${encodeURIComponent(keyword)}&stage=${encodeURIComponent(stage)}&status=${encodeURIComponent(status)}`),
  adminPromptVersions: (page = 1, pageSize = 50, stage = "all", purpose = "all") =>
    request<PagedResult<PromptVersion>>(`/admin/evaluation/prompt-versions?page=${page}&pageSize=${pageSize}&stage=${encodeURIComponent(stage)}&purpose=${encodeURIComponent(purpose)}`),
  productionPrompts: () => request<ProductionPromptSummary[]>("/admin/production-prompts"),
  productionPrompt: (key: string) => request<ProductionPromptDetail>(`/admin/production-prompts/${encodeURIComponent(key)}`),
  previewProductionPrompt: (key: string, draft: ProductionPromptDraft, variables: Record<string, unknown>) =>
    request<ProductionPromptPreview>(`/admin/production-prompts/${encodeURIComponent(key)}/preview`, { method: "POST", body: JSON.stringify({ ...draft, variables }) }),
  saveProductionPrompt: (key: string, input: ProductionPromptDraft & { notes: string; expectedRevision: number; requestId: string }) =>
    request<{ id: string; number: number }>(`/admin/production-prompts/${encodeURIComponent(key)}/versions`, { method: "POST", body: JSON.stringify(input) }),
  activateProductionPrompt: (key: string, versionId: string | null, expectedRevision: number) =>
    request<{ revision: number }>(`/admin/production-prompts/${encodeURIComponent(key)}/activate`, { method: "POST", body: JSON.stringify({ versionId, expectedRevision }) }),
  createPromptVersion: (input: Pick<PromptVersion, "key" | "name" | "stage" | "purpose" | "version" | "content"> & Partial<Pick<PromptVersion, "status" | "owner" | "notes">>) =>
    request<PromptVersion>("/admin/evaluation/prompt-versions", { method: "POST", body: JSON.stringify(input) }),
  updatePromptVersion: (id: string, input: Partial<Pick<PromptVersion, "name" | "content" | "status" | "owner" | "notes">>) =>
    request<PromptVersion>(`/admin/evaluation/prompt-versions/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  adminExperiments: (page = 1, pageSize = 20, stage = "all") =>
    request<PagedResult<ExperimentRun>>(`/admin/evaluation/experiments?page=${page}&pageSize=${pageSize}&stage=${encodeURIComponent(stage)}`),
  createExperiment: (input: Pick<ExperimentRun, "name" | "stage" | "hypothesis" | "experimentType"> & { baselineRunId: string; candidateRunId: string; successMetric?: string }) =>
    request<ExperimentRun>("/admin/evaluation/experiments", { method: "POST", body: JSON.stringify(input) }),
  updateAdminFeedback: (
    id: string,
    input: Partial<Pick<UserFeedback, "status" | "priority" | "rootCause" | "assignee" | "resolution" | "resolutionAttemptId" | "resolutionReviewId">> & { expectedVersion: number }
  ) =>
    request<UserFeedback>(`/admin/feedback/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  deleteEvaluationRun: (id: string) =>
    request<{ id: string; deleted: boolean; deletedReports: number }>(`/admin/evaluation/runs/${id}`, {
      method: "DELETE"
    }),
  deleteProjectQualityData: (projectId: string) =>
    request<{ projectId: string; deletedReports: number; deletedFeedbacks: number }>(`/admin/evaluation/projects/${projectId}`, {
      method: "DELETE"
    }),
  exportEvaluationRunCsv: (id: string) => requestBlob(`/admin/evaluation/runs/${id}/export.csv`),
  exportEvaluationRunExcel: (id: string) => requestBlob(`/admin/evaluation/runs/${id}/export-excel.xlsx`),
  exportEvaluationRunsCsv: (ids?: string[]) => {
    const query = ids?.length ? `?ids=${encodeURIComponent(ids.join(","))}` : "";
    return requestBlob(`/admin/evaluation/runs/export.csv${query}`);
  },
  exportEvaluationRunsExcel: (ids?: string[]) => {
    const query = ids?.length ? `?ids=${encodeURIComponent(ids.join(","))}` : "";
    return requestBlob(`/admin/evaluation/runs/export-excel.xlsx${query}`);
  },
  runQualityEvaluation: (input: QualityEvaluationRunInput) =>
    request<QualityEvaluationRunResult>("/admin/evaluation/run", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  adminPlans: () => request<Plan[]>("/admin/plans"),
  adminMembershipPlans: () => request<MembershipPlan[]>("/admin/membership-plans"),
  adminRedeemCodes: () => request<RedeemCode[]>("/admin/redeem-codes"),
  adminRedeemCodePage: (query: RedeemCodeQuery = {}) => request<RedeemCodePage>(`/admin/redeem-codes/page?${new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined && value !== "").map(([key, value]) => [key, String(value)]))}`),
  adminRedeemExport: (query: RedeemCodeQuery = {}) => request<{ items: RedeemCode[]; total: number; exportedAt: string }>(`/admin/redeem-codes/export?${new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined && value !== "").map(([key, value]) => [key, String(value)]))}`),
  adminRedeemBatches: (query: { page?: number; search?: string; status?: "all" | "enabled" | "disabled" } = {}) => request<RedeemBatchPage>(`/admin/redeem-batches?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`),
  adminRedeemHistory: (page = 1, codeId = "", batchId = "", filters: { search?: string; from?: string; to?: string } = {}) => request<RedeemHistoryPage>(`/admin/redeem-redemptions?${new URLSearchParams({ page: String(page), codeId, batchId, ...filters })}`),
  setRedeemCodeStatuses: (codes: { id: string; updatedAt: string }[], enabled: boolean) => request<RedeemStatusResult>("/admin/redeem-codes/status", { method: "PATCH", body: JSON.stringify({ codes, enabled }) }),
  setRedeemBatchStatus: (id: string, enabled: boolean, expectedUpdatedAt: string) => request<RedeemStatusResult>(`/admin/redeem-batches/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ enabled, expectedUpdatedAt }) }),
  createRedeemCodeBatch: (input: RedeemBatchInput) =>
    request<RedeemCode[]>("/admin/redeem-codes/batch", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  adminUsers: () => request<AdminUserRow[]>("/admin/users"),
  createAdminUser: (input: { name: string; email?: string; phone?: string; password: string; role?: string; status?: string; initialCredits?: number }) =>
    request<AdminUserRow>("/admin/users", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deleteAdminUser: (id: string) => request<AuthUser>(`/admin/users/${id}`, { method: "DELETE" }),
  updateAdminUser: (id: string, input: Partial<Pick<AdminUserRow, "name" | "email" | "phone" | "role" | "status">>) =>
    request<AuthUser>(`/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  resetAdminUserPassword: (id: string, input: { password: string }) =>
    request<AuthUser>(`/admin/users/${id}/password`, {
      method: "POST",
      body: JSON.stringify(input)
    }),
  adjustUserCredits: (input: { userId: string; amount: number; description: string }) =>
    request<CreditAccount>("/admin/users/credits/adjust", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  updateModelPrice: (id: string, input: Partial<Pick<ModelPrice, "unitCredits" | "vendorCostCny" | "enabled">>) =>
    request<ModelPrice>(`/admin/model-prices/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  createModelPrice: (input: Pick<ModelPrice, "providerName" | "modality" | "model" | "unit" | "unitCredits" | "vendorCostCny" | "enabled"> & { providerId?: string }) =>
    request<ModelPrice>("/admin/model-prices", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deleteModelPrice: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/admin/model-prices/${id}`, {
      method: "DELETE"
    }),
  updatePlan: (id: string, input: Partial<Pick<Plan, "name" | "price" | "credits" | "bonusCredits" | "badge" | "features" | "shopUrl" | "enabled">>) =>
    request<Plan>(`/admin/plans/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  createPlan: (input: Pick<Plan, "name" | "price" | "credits" | "bonusCredits" | "badge" | "features" | "shopUrl" | "enabled">) =>
    request<Plan>("/admin/plans", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deletePlan: (id: string) =>
    request<Plan>(`/admin/plans/${id}`, {
      method: "DELETE"
    }),
  updateMembershipPlan: (
    id: string,
    input: Partial<Pick<MembershipPlan, "name" | "monthlyPrice" | "monthlyCredits" | "discountPercent" | "priorityLevel" | "badge" | "features" | "shopUrl" | "enabled">>
  ) =>
    request<MembershipPlan>(`/admin/membership-plans/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  createMembershipPlan: (input: Pick<MembershipPlan, "name" | "monthlyPrice" | "monthlyCredits" | "discountPercent" | "priorityLevel" | "badge" | "features" | "shopUrl" | "enabled">) =>
    request<MembershipPlan>("/admin/membership-plans", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deleteMembershipPlan: (id: string) =>
    request<MembershipPlan>(`/admin/membership-plans/${id}`, {
      method: "DELETE"
    }),
  updateRedeemCode: (
    id: string,
    input: Partial<Pick<RedeemCode, "name" | "code" | "credits" | "maxRedemptions" | "enabled">> & { startsAt?: string | null; endsAt?: string | null; expectedUpdatedAt?: string }
  ) =>
    request<RedeemCode>(`/admin/redeem-codes/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  deleteRedeemCode: (id: string) =>
    request<{ id: string; deleted?: boolean } | RedeemCode>(`/admin/redeem-codes/${id}`, {
      method: "DELETE"
    }),
  updateProvider: (
    id: string,
    input: ProviderUpdateInput
  ) =>
    request<ModelProvider>(`/admin/providers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  createProvider: (
    input: ProviderCreateInput
  ) =>
    request<ModelProvider>("/admin/providers", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deleteProvider: (id: string) =>
    request<{ id: string; deleted?: boolean } | ModelProvider>(`/admin/providers/${id}`, {
      method: "DELETE"
    }),
  updatePromptTemplate: (id: string, input: Partial<Pick<PromptTemplate, "name" | "type" | "version" | "enabled" | "summary" | "content">>) =>
    request<PromptTemplate>(`/admin/templates/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  createPromptTemplate: (input: Pick<PromptTemplate, "name" | "type" | "version" | "enabled" | "summary" | "content">) =>
    request<PromptTemplate>("/admin/templates", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deletePromptTemplate: (id: string) =>
    request<PromptTemplate>(`/admin/templates/${id}`, {
      method: "DELETE"
    }),
  workflow: (projectId: string) => request<ProjectWorkflow>(`/projects/${projectId}/workflow`),
  updateProjectModelRoutes: (projectId: string, input: Partial<Pick<CreateProjectInput, "textProvider" | "textModel" | "imageProvider" | "imageModel" | "imageSize" | "imageQuality" | "videoProvider" | "videoModel">> & { segmentProfile?: "jimeng_15s" | "doubao_10s" }) =>
    request<Project>(`/projects/${projectId}/model-routes`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  qualityReports: (projectId: string) => request<QualityReport[]>(`/projects/${projectId}/quality-reports`),
  generateQualityReports: (projectId: string, input?: { stages?: Array<"script" | "character" | "storyboard" | "image" | "video"> }) =>
    request<QualityReport[]>(`/projects/${projectId}/quality-reports/generate`, {
      method: "POST",
      body: JSON.stringify(input ?? {})
    }),
  estimate: (input: Pick<CreateProjectInput, "content" | "sourceType" | "mode" | "targetEpisodes" | "textProvider" | "textModel" | "imageProvider" | "imageModel" | "imageSize" | "imageQuality" | "videoProvider" | "videoModel">) =>
    request<CreationEstimate>("/creation/estimate", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  startCreation: (input: CreateProjectInput) =>
    request<{ project: Project; task: GenerationTask; estimate: CreationEstimate; mode: "real" | "local" | "queued" }>(
      "/creation/start",
      {
        method: "POST",
        body: JSON.stringify(input)
      }
    ),
  generateStoryboards: (projectId: string, input: Partial<Pick<CreateProjectInput, "artStyle" | "mode" | "videoRatio">>) =>
    request<BatchGenerationResult>(`/projects/${projectId}/storyboards/generate`, {
      method: "POST",
      body: JSON.stringify(input)
    }),
  updateStoryboardShot: (projectId: string, shotId: string, input: Partial<StoryboardShot>) =>
    request<StoryboardShot>(`/projects/${projectId}/storyboards/${shotId}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  captureStoryboardTailFrame: (projectId: string, shotId: string, frameUrl: string, sourceVideoUrl: string) =>
    request<{ shot: StoryboardShot; nextShot?: StoryboardShot; asset: AssetItem }>(`/projects/${projectId}/storyboards/${shotId}/tail-frame`, {
      method: "POST",
      body: JSON.stringify({ frameUrl, sourceVideoUrl })
    }),
  regenerateShotImage: (projectId: string, shotId: string) =>
    request<BatchGenerationResult>(`/projects/${projectId}/storyboards/${shotId}/image/regenerate`, {
      method: "POST"
    }),
  generateCharacterImages: (projectId: string, input?: { characterIds?: string[]; forceRegenerate?: boolean }) =>
    request<BatchGenerationResult>(`/projects/${projectId}/characters/images/generate`, {
      method: "POST",
      body: JSON.stringify(input ?? {})
    }),
  generateSceneImage: (projectId: string, assetId: string) =>
    request<BatchGenerationResult>(`/projects/${projectId}/scenes/${assetId}/image/generate`, {
      method: "POST"
    }),
  setCharacterReferenceImage: (projectId: string, characterId: string, input: { referenceUrl: string; description?: string }) =>
    request<AssetItem>(`/projects/${projectId}/characters/${characterId}/reference`, {
      method: "POST",
      body: JSON.stringify(input)
    }),
  deleteCharacterReferenceImage: (projectId: string, characterId: string) =>
    request<{ ok: boolean; characterId: string; deletedAssets: number }>(`/projects/${projectId}/characters/${characterId}/reference`, {
      method: "DELETE"
    }),
  generateImages: (projectId: string, input?: { shotIds?: string[]; forceRegenerate?: boolean }) =>
    request<BatchGenerationResult>(`/projects/${projectId}/images/generate`, {
      method: "POST",
      body: JSON.stringify(input ?? {})
    }),
  generateVideos: (projectId: string, input?: { storyboardIds?: string[]; regenerate?: boolean }) =>
    request<BatchGenerationResult>(`/projects/${projectId}/videos/generate`, {
      method: "POST",
      ...(input ? { body: JSON.stringify(input) } : {})
    }),
  exportStoryboard: (projectId: string) => request<StoryboardExportRow[]>(`/projects/${projectId}/export/storyboard`),
  directorStoryboard: (projectId: string) => request<DirectorStoryboardRow[]>(`/projects/${projectId}/director-storyboard`),
  storyboardProductionPackage: (projectId: string) => request<StoryboardProductionPackage>(`/projects/${projectId}/storyboard-production-package`),
  exportDirectorStoryboard: (projectId: string) =>
    request<DirectorStoryboardPackage>(`/projects/${projectId}/director-storyboard/export`, { method: "POST" }),
  exportJobs: (projectId: string) => request<ExportJob[]>(`/projects/${projectId}/export/jobs`),
  downloadExportJob: (projectId: string, jobId: string) => requestBlob(`/projects/${projectId}/export/jobs/${jobId}/download`),
  getProjectCanvas: (projectId: string) => request<ProjectCanvas>(`/projects/${projectId}/canvas`),
  quoteShotProduction: (projectId: string, shotId: string) =>
    request<ShotProductionQuote>(`/projects/${encodeURIComponent(projectId)}/storyboards/${encodeURIComponent(shotId)}/production`),
  submitShotProduction: (projectId: string, shotId: string, confirmation: ShotProductionConfirmation) =>
    request<GenerationTask>(`/projects/${encodeURIComponent(projectId)}/storyboards/${encodeURIComponent(shotId)}/production`,
      { method: "POST", body: JSON.stringify(confirmation) }),
  saveProjectCanvas: (projectId: string, input: SaveProjectCanvas) =>
    request<ProjectCanvas>(`/projects/${projectId}/canvas`, { method: "PUT", body: JSON.stringify(input) }),
  saveDeliveryEdit: (projectId: string, input: { episodeNo: number; expectedRevision: number; clips: DeliveryEditClip[] }) =>
    request<DeliveryEdit>(`/projects/${projectId}/delivery-edit`, { method: "PUT", body: JSON.stringify({ ...input, clips: input.clips.map(({ shotId, sourceAssetId, inPoint, outPoint }) => ({ shotId, sourceAssetId, inPoint, outPoint })) }) }),
  quoteExport: (projectId: string, input: { type: "tts" | "subtitle" | "video_export"; storyboardIds?: string[]; deliveryEdit?: DeliveryEditReference }) =>
    request<{ type: string; providerId: string; providerName: string; model: string; characters: number; estimatedCredits: number; unitCredits: number; unit: string; cached: boolean; cueCount: number }>(`/projects/${projectId}/exports/quote`, { method: "POST", body: JSON.stringify(input) }),
  createExportJob: (projectId: string, input: { type: "tts" | "subtitle" | "video_export"; storyboardIds?: string[]; maxCredits?: number; deliveryEdit?: DeliveryEditReference }) =>
    request<ExportJob>(`/projects/${projectId}/export/jobs`, {
      method: "POST",
      body: JSON.stringify(input)
    }),
  retryTask: (taskId: string) =>
    request<GenerationTask>(`/tasks/${taskId}/retry`, {
      method: "POST"
    }),
  cancelTask: (taskId: string) =>
    request<GenerationTask>(`/tasks/${taskId}/cancel`, {
      method: "POST"
    }),
  modelTest: (input?: Pick<CreateProjectInput, "textProvider" | "textModel">) =>
    request<ModelTestResult>("/settings/model-test", {
      method: "POST",
      body: JSON.stringify(input ?? {})
    }),
  imageModelTest: (input?: Pick<CreateProjectInput, "imageProvider" | "imageModel">) =>
    request<ImageModelTestResult>("/settings/image-model-test", {
      method: "POST",
      body: JSON.stringify(input ?? {})
    }),
  videoModelTest: (input?: Pick<CreateProjectInput, "videoProvider" | "videoModel"> & { mode?: "config" | "real"; imageUrl?: string }) =>
    request<VideoModelTestResult>("/settings/video-model-test", {
      method: "POST",
      body: JSON.stringify(input ?? {})
    }),
  ttsModelTest: (input: { ttsProvider: string; ttsModel: string }) =>
    request<ModelTestResult>("/settings/tts-model-test", { method: "POST", body: JSON.stringify(input) }),
  relayGatewayPolicy: () => request<RelayGatewayPolicy>("/admin/relay-gateway/policy"),
  writingAgentPlan: (input: WritingAgentInput) =>
    request<WritingAgentOutput>("/agents/writing/plan", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  characterConsistencyPlan: (input: CharacterConsistencyInput) =>
    request<CharacterConsistencyOutput>("/agents/character-consistency/plan", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  openSourceAdapters: () => request<OpenSourceAdapterInfo[]>("/agents/open-source-adapters"),
  visualPipelines: () => request<VisualPipelineDescriptor[]>("/admin/plugins/visual-pipelines"),
  testVisualPipeline: (pipelineId: string) =>
    request<VisualPipelineTestResult>("/admin/plugins/visual-pipelines/test", {
      method: "POST",
      body: JSON.stringify({ pipelineId })
    }),
  supportTickets: (page = 1, status: SupportTicketStatus | "all" = "all") =>
    request<SupportTicketList>(`/support/tickets?page=${page}&pageSize=20${status === "all" ? "" : `&status=${status}`}`),
  supportTicket: (id: string) => request<SupportTicketDetail>(`/support/tickets/${encodeURIComponent(id)}`),
  createSupportTicket: (input: CreateSupportTicketInput) =>
    request<SupportTicketMutationResult>("/support/tickets", { method: "POST", body: JSON.stringify(input) }),
  replySupportTicket: (id: string, input: ReplySupportTicketInput) =>
    request<SupportTicketMutationResult>(`/support/tickets/${encodeURIComponent(id)}/messages`, { method: "POST", body: JSON.stringify(input) }),
  closeSupportTicket: (id: string, input: CloseSupportTicketInput) =>
    request<SupportTicketMutationResult>(`/support/tickets/${encodeURIComponent(id)}/close`, { method: "POST", body: JSON.stringify(input) }),
  adminSupportTickets: (page = 1, status: SupportTicketStatus | "all" = "all") =>
    request<SupportTicketList>(`/admin/support/tickets?page=${page}&pageSize=20${status === "all" ? "" : `&status=${status}`}`),
  adminSupportTicket: (id: string) => request<SupportTicketDetail>(`/admin/support/tickets/${encodeURIComponent(id)}`),
  replyAdminSupportTicket: (id: string, input: ReplySupportTicketInput) =>
    request<SupportTicketMutationResult>(`/admin/support/tickets/${encodeURIComponent(id)}/messages`, { method: "POST", body: JSON.stringify(input) }),
  closeAdminSupportTicket: (id: string, input: CloseSupportTicketInput) =>
    request<SupportTicketMutationResult>(`/admin/support/tickets/${encodeURIComponent(id)}/close`, { method: "POST", body: JSON.stringify(input) })
};

