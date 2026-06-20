import type { FlowEdge, FlowNode, JobStatus, NodeTypeMeta } from "../types/flow";

const API = "/api";

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const h: Record<string, string> = { ...extra };
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  return h;
}

export interface AuthSessionPayload {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  token_type?: string;
  user?: { id: string; email?: string };
}

export async function signupDirect(
  email: string,
  password: string,
): Promise<AuthSessionPayload> {
  const res = await fetch(`${API}/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { detail?: string }).detail || "Signup failed");
  }
  return res.json();
}

export async function signinDirect(
  email: string,
  password: string,
): Promise<AuthSessionPayload> {
  const res = await fetch(`${API}/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { detail?: string }).detail || "Sign in failed");
  }
  return res.json();
}

const SHORT_SCOPES = new Set([
  "job_events",
  "job_download",
  "job_preview",
  "paper_preview",
  "paper_download",
]);

export async function issueShortToken(
  scope: string,
  resourceId: string,
  extra?: string | null,
): Promise<{ token: string; expiresIn: number }> {
  if (!SHORT_SCOPES.has(scope)) throw new Error(`Invalid scope: ${scope}`);
  const res = await fetch(`${API}/auth/short-token`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      scope,
      resource_id: resourceId,
      extra: extra ?? null,
    }),
  });
  if (!res.ok) throw new Error("Could not issue access token");
  const data = await res.json();
  return { token: data.token as string, expiresIn: data.expires_in as number };
}

function appendShortToken(url: string, token: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}st=${encodeURIComponent(token)}`;
}

/** Resolve scope + resource from a protected media URL. */
function parseProtectedUrl(url: string): { scope: string; resourceId: string; extra?: string } | null {
  const path = url.startsWith("http") ? new URL(url).pathname + new URL(url).search : url;
  const qs = path.includes("?") ? path.split("?")[1] : "";
  const params = new URLSearchParams(qs);
  const template = params.get("template") ?? undefined;

  let m = path.match(/\/api\/jobs\/([^/]+)\/events/);
  if (m) return { scope: "job_events", resourceId: m[1] };

  m = path.match(/\/api\/jobs\/([^/]+)\/download\/([^/?]+)/);
  if (m) return { scope: "job_download", resourceId: m[1], extra: m[2] };

  m = path.match(/\/api\/jobs\/([^/]+)\/preview/);
  if (m) return { scope: "job_preview", resourceId: m[1], extra: template };

  m = path.match(/\/api\/papers\/([^/]+)\/preview/);
  if (m) return { scope: "paper_preview", resourceId: m[1], extra: template };

  m = path.match(/\/api\/papers\/([^/]+)\/download\/([^/?]+)/);
  if (m) return { scope: "paper_download", resourceId: m[1], extra: template };

  return null;
}

export async function signedUrl(url: string): Promise<string> {
  const parsed = parseProtectedUrl(url);
  if (!parsed) return url;
  const { token } = await issueShortToken(parsed.scope, parsed.resourceId, parsed.extra);
  const base = url.split("?")[0];
  const qs = url.includes("?") ? url.slice(url.indexOf("?")) : "";
  return appendShortToken(`${base}${qs}`, token);
}

/** @deprecated Use signedUrl — kept for imports migrating off JWT-in-URL */
export async function authUrl(path: string): Promise<string> {
  return signedUrl(path);
}

export interface UserProfile {
  id?: string;
  email?: string;
  full_name?: string;
  user_role?: string;
  institution?: string;
  country?: string;
  purpose?: string;
  purpose_detail?: string;
  field_of_study?: string;
  expected_volume?: string;
  referral_source?: string;
  onboarding_complete?: boolean;
  plan?: string;
  plan_status?: string;
  papers_this_month?: number;
  papers_total?: number;
  wallet_balance?: number;
  personal_referral_code?: string;
  referrals_count?: number;
  referral_earnings?: number;
  is_admin?: boolean;
}

export interface PricingInfo {
  list_price_inr?: number;
  paper_cost_inr: number;
  sale_price_inr?: number;
  effective_cost_inr: number;
  currency: string;
  promo_save_inr?: number;
  referral_applied?: string | null;
  referral_type?: string | null;
  discount_percent?: number;
  discount_amount?: number;
  you_save_inr?: number;
  referral_save_inr?: number;
  referrer_bonus_inr?: number;
}

export interface ReferralProgramInfo {
  share_code: string | null;
  referrals_count: number;
  referral_earnings: number;
  program: {
    referee_discount_percent: number;
    referee_discount_amount: number;
    referrer_bonus_inr: number;
    friend_pays_inr: number;
    paper_cost_inr: number;
  };
}

export interface ReferralSettings {
  referee_discount_percent: number;
  referee_discount_amount: number;
  referrer_bonus_inr: number;
  voucher_discount_percent: number;
  voucher_discount_amount: number;
}

export interface PricingSettings {
  list_price_inr: number;
  sale_price_inr: number;
  razorpay_default_topup_inr: number;
  updated_at?: string;
}

export interface ReferralEventRow {
  id: string;
  code: string;
  code_type: string;
  referrer_name?: string;
  referrer_email?: string;
  referee_name?: string;
  referee_email?: string;
  paper_topic?: string;
  referee_discount_inr?: number;
  referrer_bonus_inr?: number;
  created_at?: string;
}

export async function fetchAuthMe(): Promise<{
  user: { id: string; email: string | null };
  profile: UserProfile;
  pricing: PricingInfo;
  referral: ReferralProgramInfo | null;
  is_admin: boolean;
}> {
  const res = await fetch(`${API}/auth/me`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Not signed in");
  return res.json();
}

export async function fetchPricing(referralCode?: string): Promise<PricingInfo> {
  const q = referralCode ? `?referral_code=${encodeURIComponent(referralCode)}` : "";
  const res = await fetch(`${API}/billing/pricing${q}`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Failed to load pricing");
  return res.json();
}

export async function validateReferral(code: string): Promise<PricingInfo> {
  const res = await fetch(`${API}/billing/validate-referral`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ code }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || "Invalid code");
  }
  const data = await res.json();
  return data.pricing;
}

export interface AdminPaperRow {
  job_id: string;
  status: string;
  topic: string;
  title: string;
  user_name?: string;
  user_email?: string;
  user_id?: string;
  referral_code?: string;
  cost_charged?: number;
  started_at?: string;
  completed_at?: string;
  elapsed?: number;
  has_pdf: boolean;
  error?: string;
  pdf_download?: string;
}

export async function fetchAdminPapers(): Promise<AdminPaperRow[]> {
  const res = await fetch(`${API}/admin/papers`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Admin access required");
  const data = await res.json();
  return data.papers;
}

export async function fetchAdminUsers(): Promise<UserProfile[]> {
  const res = await fetch(`${API}/admin/users`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Admin access required");
  const data = await res.json();
  return data.users;
}

export async function fetchAdminReferralCodes(): Promise<Record<string, unknown>[]> {
  const res = await fetch(`${API}/admin/referral-codes`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Admin access required");
  const data = await res.json();
  return data.codes;
}

export async function generateAdminReferralCode(payload: {
  discount_percent?: number;
  discount_amount?: number;
  note?: string;
}): Promise<{ code: string }> {
  const res = await fetch(`${API}/admin/referral-codes/generate`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to generate code");
  const data = await res.json();
  const row = data.code;
  const code = typeof row === "string" ? row : row?.code;
  if (!code) throw new Error("No code returned");
  return { code: String(code) };
}

export async function fetchReferralMe(): Promise<ReferralProgramInfo> {
  const res = await fetch(`${API}/referral/me`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Failed to load referral info");
  return res.json();
}

export async function fetchAdminReferralSettings(): Promise<ReferralSettings> {
  const res = await fetch(`${API}/admin/referral-settings`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Admin access required");
  const data = await res.json();
  return data.settings;
}

export async function saveAdminReferralSettings(settings: Partial<ReferralSettings>): Promise<ReferralSettings> {
  const res = await fetch(`${API}/admin/referral-settings`, {
    method: "PUT",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error("Failed to save settings");
  const data = await res.json();
  return data.settings;
}

export async function fetchAdminPricingSettings(): Promise<PricingSettings> {
  const res = await fetch(`${API}/admin/pricing-settings`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Admin access required");
  const data = await res.json();
  return data.settings;
}

export async function saveAdminPricingSettings(settings: Partial<PricingSettings>): Promise<PricingSettings> {
  const res = await fetch(`${API}/admin/pricing-settings`, {
    method: "PUT",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(settings),
  });
  if (!res.ok) {
    let detail = "Failed to save pricing";
    try {
      const err = await res.json();
      detail = (err as { detail?: string }).detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  const data = await res.json();
  return data.settings;
}

export async function fetchAdminReferralEvents(): Promise<ReferralEventRow[]> {
  const res = await fetch(`${API}/admin/referral-events`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Admin access required");
  const data = await res.json();
  return data.events;
}

export async function adminTopup(userId: string, amount: number, note?: string): Promise<void> {
  const res = await fetch(`${API}/admin/wallet/topup`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ user_id: userId, amount, note }),
  });
  if (!res.ok) throw new Error("Top-up failed");
}

export async function submitOnboarding(payload: Record<string, string>): Promise<void> {
  const res = await fetch(`${API}/auth/onboarding`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || "Onboarding failed");
  }
}

export interface AppSettings {
  quality_mode: boolean;
  revision_rounds: number;
  originality_rounds: number;
  max_sources: number;
  enable_images: boolean;
  turnitin_strict: boolean;
  notifications_enabled: boolean;
  app_base_url: string;
  supabase_enabled?: boolean;
  auth_required?: boolean;
  list_price_inr?: number;
  paper_cost_inr?: number;
  sale_price_inr?: number;
  razorpay_enabled?: boolean;
  razorpay_mode?: "live" | "test";
  razorpay_live?: boolean;
  razorpay_key_id?: string | null;
  razorpay_default_topup_inr?: number;
  reedit_cooldown_seconds?: number;
  reedit_max_per_section?: number;
  reedit_window_seconds?: number;
}

export interface RazorpayOrderResponse {
  order_id: string;
  amount: number;
  currency: string;
  amount_inr?: number;
}

export interface VerifyPaymentResponse {
  success: boolean;
  already_credited?: boolean;
  wallet_balance: number;
  amount_inr?: number;
}

export async function createRazorpayOrder(amountInr?: number): Promise<RazorpayOrderResponse> {
  const res = await fetch(`${API}/create-order`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(amountInr != null ? { amount_inr: amountInr } : {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { detail?: string }).detail || "Could not start payment");
  }
  return res.json();
}

export async function verifyRazorpayPayment(payload: {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}): Promise<VerifyPaymentResponse> {
  const res = await fetch(`${API}/verify-payment`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { detail?: string }).detail || "Payment verification failed");
  }
  return res.json();
}

export async function fetchSettings(): Promise<AppSettings> {
  const res = await fetch(`${API}/settings`);
  if (!res.ok) throw new Error("Failed to load settings");
  return res.json();
}

export async function fetchTemplate(): Promise<{ nodes: FlowNode[]; edges: FlowEdge[] }> {
  const res = await fetch(`${API}/template`);
  if (!res.ok) throw new Error("Failed to load template");
  return res.json();
}

export async function fetchNodeTypes(): Promise<NodeTypeMeta[]> {
  const res = await fetch(`${API}/node-types`);
  if (!res.ok) throw new Error("Failed to load node types");
  return res.json();
}

function flowPayload(
  nodes: FlowNode[],
  edges: FlowEdge[],
  notifyEmail?: string | null,
  referralCode?: string | null,
) {
  return {
    notify_email: notifyEmail?.trim() || null,
    referral_code: referralCode?.trim() || null,
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: n.position,
      data: n.data,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
    })),
  };
}

export async function startRun(
  nodes: FlowNode[],
  edges: FlowEdge[],
  notifyEmail?: string | null,
  referralCode?: string | null,
): Promise<string> {
  const res = await fetch(`${API}/run`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(flowPayload(nodes, edges, notifyEmail, referralCode)),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || "Run failed");
  }
  const data = await res.json();
  return data.job_id as string;
}

export async function resumeJob(
  jobId: string,
  nodes: FlowNode[],
  edges: FlowEdge[],
  notifyEmail?: string | null,
): Promise<string> {
  const res = await fetch(`${API}/jobs/${jobId}/resume`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(flowPayload(nodes, edges, notifyEmail)),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || "Resume failed");
  }
  const data = await res.json();
  return data.job_id as string;
}

export async function pauseJob(jobId: string): Promise<void> {
  const res = await fetch(`${API}/jobs/${jobId}/pause`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || "Pause failed");
  }
}

export async function fetchPaperPreviewHtml(
  resourceId: string,
  templateId: string,
  opts?: { useJob?: boolean; highlights?: boolean; layout?: "single" | "spread" },
): Promise<string> {
  const useJob = opts?.useJob !== false;
  const base = useJob
    ? `${API}/jobs/${encodeURIComponent(resourceId)}/preview`
    : `${API}/papers/${encodeURIComponent(resourceId)}/preview`;
  const params = new URLSearchParams({ template: templateId });
  if (opts?.highlights) params.set("highlights", "true");
  if (opts?.layout === "spread") params.set("layout", "spread");
  const res = await fetch(`${base}?${params.toString()}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    let detail = "Could not load preview";
    try {
      const err = await res.json();
      detail = (err as { detail?: string }).detail || detail;
    } catch {
      detail = (await res.text()) || detail;
    }
    throw new Error(detail);
  }
  return res.text();
}

export interface SectionAudit {
  id: string;
  title: string;
  score: number;
  passed: boolean;
  issues: string[];
  highlights: string[];
  severe_highlights: string[];
}

export interface ChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface PaperAuditReport {
  ready: boolean;
  score: number;
  section_count: number;
  passed_sections: number;
  sections: SectionAudit[];
  abstract: SectionAudit | null;
  checklist: ChecklistItem[];
  highlights: string[];
  severe_highlights: string[];
  turnitin_ready: boolean;
}

export async function fetchPaperAudit(jobId: string): Promise<PaperAuditReport> {
  const res = await fetch(`${API}/jobs/${encodeURIComponent(jobId)}/audit`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    let detail = "Audit unavailable";
    try {
      const err = await res.json();
      detail = (err as { detail?: string }).detail || detail;
    } catch {
      detail = (await res.text()) || detail;
    }
    throw new Error(detail);
  }
  return res.json();
}

export async function fixFlaggedSections(jobId: string): Promise<string> {
  const res = await fetch(`${API}/jobs/${encodeURIComponent(jobId)}/audit/fix-flagged`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) {
    let detail = "Fix failed";
    try {
      const err = await res.json();
      detail = (err as { detail?: string }).detail || detail;
    } catch {
      detail = (await res.text()) || detail;
    }
    throw new Error(detail);
  }
  const data = await res.json();
  return data.job_id as string;
}

export interface JobHistoryItem {
  id: string;
  status: string;
  topic?: string | null;
  title?: string | null;
  started_at?: string | null;
  updated_at?: string | null;
  elapsed?: number | null;
  error?: string | null;
  can_resume?: boolean;
  completed_nodes: number;
  total_nodes: number;
  completed_node_ids?: string[];
  flow_node_summaries?: Array<{ id: string; type?: string; label: string }>;
}

export async function fetchJobHistory(): Promise<JobHistoryItem[]> {
  const res = await fetch(`${API}/jobs`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Failed to load run history");
  const data = await res.json();
  return (data.jobs ?? []) as JobHistoryItem[];
}

export async function fetchJob(jobId: string): Promise<JobStatus> {
  const res = await fetch(`${API}/jobs/${jobId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Job not found");
  return res.json();
}

export interface PrintTemplateMeta {
  id: string;
  name: string;
  description: string;
  preview_color: string;
}

export interface WorkflowTemplateMeta {
  id: string;
  name: string;
  description: string;
  domain: string;
}

export async function fetchPrintTemplates(): Promise<PrintTemplateMeta[]> {
  const res = await fetch(`${API}/templates/print`);
  if (!res.ok) throw new Error("Failed to load print templates");
  return res.json();
}

export async function fetchWorkflowTemplates(): Promise<WorkflowTemplateMeta[]> {
  const res = await fetch(`${API}/templates/workflow`);
  if (!res.ok) throw new Error("Failed to load workflow templates");
  return res.json();
}

export async function fetchWorkflowTemplate(id: string): Promise<{ nodes: FlowNode[]; edges: FlowEdge[] }> {
  const res = await fetch(`${API}/templates/workflow/${id}`);
  if (!res.ok) throw new Error("Failed to load workflow");
  const data = await res.json();
  return { nodes: data.nodes, edges: data.edges };
}

export interface PaperSummary {
  id: string;
  job_id?: string;
  title: string;
  domain: string;
  section_count: number;
  word_count: number;
  excerpt: string;
  turnitin_ready?: boolean;
  elapsed?: number;
  created_at: string;
  has_pdf: boolean;
}

export async function fetchPapers(): Promise<PaperSummary[]> {
  const res = await fetch(`${API}/papers`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Failed to load papers");
  return res.json();
}

export interface SavedWorkflowMeta {
  id: string;
  name: string;
  updated_at: string;
  node_count: number;
}

export async function fetchSavedWorkflows(): Promise<SavedWorkflowMeta[]> {
  const res = await fetch(`${API}/workflows/saved`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Failed to list workflows");
  return res.json();
}

export async function saveWorkflow(
  name: string,
  nodes: FlowNode[],
  edges: FlowEdge[],
  workflowId?: string,
): Promise<{ id: string; name: string }> {
  const res = await fetch(`${API}/workflows/saved`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      name,
      workflow_id: workflowId,
      nodes: nodes.map((n) => ({ id: n.id, type: n.type, position: n.position, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    }),
  });
  if (!res.ok) throw new Error("Save failed");
  return res.json();
}

export async function loadSavedWorkflow(id: string): Promise<{ nodes: FlowNode[]; edges: FlowEdge[] }> {
  const res = await fetch(`${API}/workflows/saved/${id}`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Load failed");
  const data = await res.json();
  return { nodes: data.nodes, edges: data.edges };
}

export async function shareWorkflow(
  name: string,
  nodes: FlowNode[],
  edges: FlowEdge[],
): Promise<{ share_id: string; share_url: string; name: string }> {
  const res = await fetch(`${API}/workflows/share`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      name,
      nodes: nodes.map((n) => ({ id: n.id, type: n.type, position: n.position, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    }),
  });
  if (!res.ok) throw new Error("Share failed");
  return res.json();
}

export async function loadSharedWorkflow(shareId: string): Promise<{ nodes: FlowNode[]; edges: FlowEdge[] }> {
  const res = await fetch(`${API}/workflows/share/${shareId}`);
  if (!res.ok) throw new Error("Share link not found");
  const data = await res.json();
  return { nodes: data.nodes, edges: data.edges };
}

export type ReeditMode = "rewrite" | "deai" | "figure";

export async function reeditSection(
  jobId: string,
  nodeId: string,
  nodes: FlowNode[],
  edges: FlowEdge[],
  mode: ReeditMode = "rewrite",
): Promise<string> {
  const res = await fetch(`${API}/jobs/${jobId}/reedit`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      node_id: nodeId,
      mode,
      nodes: nodes.map((n) => ({ id: n.id, type: n.type, position: n.position, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    }),
  });
  if (!res.ok) {
    let detail = "Re-edit failed";
    try {
      const err = await res.json();
      detail = (err as { detail?: string }).detail || detail;
    } catch {
      detail = (await res.text()) || detail;
    }
    throw new Error(detail);
  }
  const data = await res.json();
  return data.job_id as string;
}

export async function exportPaper(
  paperId: string,
  templateId: string,
): Promise<{ template_id: string; template_name: string; download: string }> {
  const res = await fetch(`${API}/papers/${paperId}/export`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ template_id: templateId }),
  });
  if (!res.ok) throw new Error("Export failed");
  return res.json();
}

/** Open a protected download/preview URL with a short-lived token. */
export async function openProtectedDownload(url: string) {
  const signed = await signedUrl(url);
  window.open(signed, "_blank");
}

export function subscribeJobEvents(
  jobId: string,
  onEvent: (ev: Record<string, unknown>) => void,
  onDone: () => void,
): () => void {
  let es: EventSource | null = null;
  let closed = false;

  issueShortToken("job_events", jobId)
    .then(({ token }) => {
      if (closed) return;
      es = new EventSource(appendShortToken(`${API}/jobs/${jobId}/events`, token));
      es.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data);
          onEvent(data);
          if (data.stage === "completed" || data.stage === "failed" || data.stage === "paused") {
            es?.close();
            onDone();
          }
        } catch {
          /* ignore */
        }
      };
      es.onerror = () => {
        es?.close();
        onDone();
      };
    })
    .catch(() => onDone());

  return () => {
    closed = true;
    es?.close();
  };
}
