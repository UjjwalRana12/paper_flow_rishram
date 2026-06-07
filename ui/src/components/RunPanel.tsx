import {
  CheckCircle2,
  Clock,
  Eye,
  IndianRupee,
  Loader2,
  Mail,
  Play,
  RotateCcw,
  Shield,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { fetchPricing, validateReferral, type PricingInfo } from "../api/client";
import type { JobEvent, JobStatus } from "../types/flow";
import PaperExportModal from "./PaperExportModal";
import RunProgress from "./RunProgress";
import WalletTopUp from "./WalletTopUp";

interface RunPanelProps {
  running: boolean;
  job: JobStatus | null;
  activeNodeId?: string | null;
  currentStage?: string;
  completedNodes: number;
  totalNodes: number;
  runStartedAt?: number | null;
  notifyEmail: string;
  notificationsEnabled?: boolean;
  onNotifyEmailChange: (email: string) => void;
  referralCode: string;
  onReferralCodeChange: (code: string) => void;
  walletBalance?: number;
  userEmail?: string | null;
  userName?: string | null;
  onWalletRefresh?: () => void;
  onRun: () => void;
  onResume?: () => void;
  onClose: () => void;
  onOpenExport?: () => void;
}

export default function RunPanel({
  running,
  job,
  activeNodeId,
  currentStage,
  completedNodes,
  totalNodes,
  runStartedAt,
  notifyEmail,
  notificationsEnabled,
  onNotifyEmailChange,
  referralCode,
  onReferralCodeChange,
  walletBalance,
  userEmail,
  userName,
  onWalletRefresh,
  onRun,
  onResume,
  onClose,
  onOpenExport,
}: RunPanelProps) {
  const [showPreview, setShowPreview] = useState(false);
  const [pricing, setPricing] = useState<PricingInfo | null>(null);
  const [refError, setRefError] = useState<string | null>(null);
  const events = job?.events ?? [];

  useEffect(() => {
    fetchPricing(referralCode || undefined)
      .then(setPricing)
      .catch(() => setPricing(null));
  }, [referralCode]);

  const blockClipboard = (e: React.ClipboardEvent) => {
    e.preventDefault();
  };

  const blockPasteKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "v" || e.key === "V")) {
      e.preventDefault();
    }
  };

  const applyReferral = async () => {
    if (!referralCode.trim()) {
      setRefError(null);
      return;
    }
    try {
      const p = await validateReferral(referralCode.trim());
      setPricing(p);
      setRefError(null);
    } catch (e) {
      setRefError(e instanceof Error ? e.message : "Invalid code");
    }
  };
  const failed = job?.status === "failed";
  const done = job?.status === "completed";
  const effectiveCost = pricing?.effective_cost_inr ?? 1;
  const insufficientBalance =
    walletBalance != null && walletBalance < effectiveCost;

  const openExport = () => {
    if (onOpenExport) onOpenExport();
    else setShowPreview(true);
  };

  return (
    <>
      <div className="panel absolute bottom-5 right-5 z-20 flex w-[400px] flex-col overflow-hidden rounded-xl border shadow-n8n-hover">
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/50 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-n8n-coral/10">
              <Play className="h-3.5 w-3.5 text-n8n-coral" fill="currentColor" />
            </span>
            <div>
              <h3 className="text-[13px] font-bold text-gray-800">Executions</h3>
              {running && (
                <p className="text-[9px] font-medium text-gray-400">Thorough review — please wait</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <RunProgress
          running={running}
          currentStage={currentStage}
          completedNodes={completedNodes}
          totalNodes={totalNodes}
          startedAt={runStartedAt}
        />

        <div className="border-b border-gray-100 px-4 py-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1 text-[10px] font-semibold text-gray-600">
              <IndianRupee className="h-3 w-3" />
              Paper cost
            </span>
            {walletBalance != null && (
              <span className="text-[10px] text-gray-400">
                Balance: ₹{walletBalance.toLocaleString("en-IN")}
              </span>
            )}
          </div>
          <p className="text-lg font-bold text-gray-800">
            ₹{(pricing?.effective_cost_inr ?? 1).toLocaleString("en-IN")}
            {pricing && pricing.effective_cost_inr < pricing.paper_cost_inr && (
              <span className="ml-2 text-xs font-normal text-gray-400 line-through">
                ₹{pricing.paper_cost_inr.toLocaleString("en-IN")}
              </span>
            )}
          </p>
          <div className="mt-2 flex gap-1.5">
            <div className="relative flex-1">
              <Tag className="absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
              <input
                value={referralCode}
                onChange={(e) => onReferralCodeChange(e.target.value)}
                onPaste={blockClipboard}
                onDrop={(e) => e.preventDefault()}
                onKeyDown={blockPasteKeys}
                onContextMenu={(e) => e.preventDefault()}
                placeholder="Type code manually (no paste)"
                disabled={running}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-lpignore="true"
                data-form-type="other"
                className="nodrag w-full rounded-lg border border-gray-200 bg-gray-50 py-1.5 pl-7 pr-2 text-[10px] font-mono tracking-tight outline-none focus:border-indigo-300"
              />
            </div>
            <button
              type="button"
              disabled={running || !referralCode.trim()}
              onClick={applyReferral}
              className="rounded-lg border px-2.5 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-50"
            >
              Apply
            </button>
          </div>
          <p className="mt-1 text-[9px] text-gray-400">
            One-time code — type every character by hand (paste disabled)
          </p>
          {refError && <p className="mt-1 text-[9px] text-red-500">{refError}</p>}
          {pricing?.referral_applied && (
            <p className="mt-1 text-[9px] font-medium text-emerald-600">
              Discount applied — you pay ₹{pricing.effective_cost_inr.toLocaleString("en-IN")}
              {(pricing.you_save_inr ?? 0) > 0 && ` (save ₹${pricing.you_save_inr!.toLocaleString("en-IN")})`}
              {(pricing.referrer_bonus_inr ?? 0) > 0 && (
                <span className="block text-amber-700">
                  Code owner earns ₹{pricing.referrer_bonus_inr!.toLocaleString("en-IN")} when paper completes
                </span>
              )}
            </p>
          )}
          {insufficientBalance && (
            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2">
              <p className="mb-2 text-[10px] font-medium text-amber-800">
                Need ₹{(effectiveCost - walletBalance).toLocaleString("en-IN")} more to run this paper.
              </p>
              <WalletTopUp
                userEmail={userEmail}
                userName={userName}
                amountInr={Math.max(1, Math.ceil(effectiveCost - walletBalance))}
                onSuccess={() => onWalletRefresh?.()}
              />
            </div>
          )}
        </div>

        {notificationsEnabled && (
          <div className="border-b border-gray-100 px-4 py-2.5">
            <label className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold text-gray-500">
              <Mail className="h-3 w-3" />
              Email me when done
            </label>
            <input
              type="email"
              value={notifyEmail}
              onChange={(e) => onNotifyEmailChange(e.target.value)}
              placeholder="you@university.edu"
              disabled={running}
              className="nodrag w-full rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-[11px] text-gray-700 outline-none focus:border-indigo-300 focus:ring-1 focus:ring-indigo-100"
            />
            <p className="mt-1 text-[9px] text-gray-400">Uses webhook or SMTP from server .env</p>
          </div>
        )}

        <div className="max-h-44 overflow-y-auto px-4 py-2">
          {events.length === 0 && !running && (
            <p className="py-3 text-center text-[11px] leading-relaxed text-gray-400">
              Enter your topic, wire nodes left → right, then execute.
              <br />
              <span className="text-gray-300">⌘/Ctrl + Enter to run</span>
            </p>
          )}
          <div className="space-y-0.5">
            {events.slice(-12).map((ev: JobEvent, i) => (
              <div
                key={`${ev.t}-${i}`}
                className={`flex items-start gap-2 rounded-md px-2 py-1.5 text-[11px] ${
                  running && ev.node_id && ev.node_id === activeNodeId
                    ? "bg-orange-50 ring-1 ring-orange-200"
                    : "even:bg-gray-50/80"
                }`}
              >
                <span className="mt-px shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-indigo-600">
                  {ev.stage}
                </span>
                <span className="leading-snug text-gray-600">{ev.message}</span>
              </div>
            ))}
          </div>
          {running && events.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-4 text-[11px] text-gray-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Starting quality pipeline…
            </div>
          )}
        </div>

        {done && job?.result && (
          <div className="border-t border-gray-100 bg-emerald-50/50 px-4 py-3">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-xs font-semibold">
                {job.result.title ?? "Paper"} ready
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-gray-500">
              {job.elapsed != null && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {Math.round(job.elapsed / 60)}m {Math.round(job.elapsed % 60)}s
                </span>
              )}
              <span className="flex items-center gap-1">
                <Shield className="h-3 w-3" />
                {job.result.turnitin_ready ? "Turnitin-ready" : "Review before submit"}
              </span>
              {job.result.sections != null && (
                <span>{job.result.sections} sections</span>
              )}
            </div>
            <button
              type="button"
              onClick={openExport}
              className="btn-n8n mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs"
            >
              <Eye className="h-4 w-4" />
              Review & choose print layout
            </button>
          </div>
        )}

        {failed && (
          <div className="border-t border-red-100 bg-red-50 px-4 py-3">
            <div className="flex items-start gap-2 text-xs text-red-600">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="leading-snug">{job?.error ?? "Execution failed"}</span>
            </div>
            {job?.can_resume && onResume && (
              <button
                type="button"
                disabled={running}
                onClick={onResume}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Resume from node {job.completed_node_ids?.length ?? 0}/{totalNodes}
              </button>
            )}
          </div>
        )}

        <div className="border-t border-gray-100 p-3">
          <button
            type="button"
            disabled={running || insufficientBalance}
            onClick={onRun}
            className="btn-n8n w-full rounded-lg py-2.5 text-sm disabled:opacity-60"
          >
            {running ? "Quality review in progress…" : "Execute workflow"}
          </button>
        </div>
      </div>

      {showPreview && !onOpenExport && (
        <PaperExportModal
          initialPaperId={job?.id}
          onClose={() => setShowPreview(false)}
        />
      )}
    </>
  );
}
