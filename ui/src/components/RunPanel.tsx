import {
  CheckCircle2,
  Clock,
  Eye,
  FilePlus,
  Loader2,
  Mail,
  Pause,
  Play,
  RotateCcw,
  Shield,
  X,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import type { JobEvent, JobStatus } from "../types/flow";
import type { JobHistoryItem } from "../api/client";
import ExecutionHistory from "./ExecutionHistory";
import PaperExportModal from "./PaperExportModal";
import RunNodeTimeline, { type RunNodeStep } from "./RunNodeTimeline";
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
  runEstimateLabel?: string;
  jobHistory?: JobHistoryItem[];
  activeJobId?: string | null;
  historyLoading?: boolean;
  onOpenJob?: (jobId: string) => void;
  onRestoreJob?: (jobId: string) => void;
  notifyEmail: string;
  notificationsEnabled?: boolean;
  onNotifyEmailChange: (email: string) => void;
  walletBalance?: number;
  paperCostInr?: number;
  isAdmin?: boolean;
  userEmail?: string | null;
  userName?: string | null;
  onWalletRefresh?: () => void;
  onRun: () => void;
  onResume?: () => void;
  onPause?: () => void;
  paperCompleted?: boolean;
  onNewPaper?: () => void;
  onClose: () => void;
  onOpenExport?: () => void;
  runNodeSteps?: RunNodeStep[];
  completedNodeIds?: string[];
}

export default function RunPanel({
  running,
  job,
  activeNodeId,
  currentStage,
  completedNodes,
  totalNodes,
  runStartedAt,
  runEstimateLabel,
  jobHistory = [],
  activeJobId,
  historyLoading,
  onOpenJob,
  onRestoreJob,
  notifyEmail,
  notificationsEnabled,
  onNotifyEmailChange,
  walletBalance,
  paperCostInr,
  isAdmin,
  userEmail,
  userName,
  onWalletRefresh,
  onRun,
  onResume,
  onPause,
  paperCompleted,
  onNewPaper,
  onClose,
  onOpenExport,
  runNodeSteps = [],
  completedNodeIds = [],
}: RunPanelProps) {
  const [showPreview, setShowPreview] = useState(false);
  const events = job?.events ?? [];
  const failed = job?.status === "failed";
  const done = job?.status === "completed";
  const paused = job?.status === "paused";
  const effectiveCost = paperCostInr ?? 1;
  const insufficientBalance =
    !isAdmin && walletBalance != null && walletBalance < effectiveCost;

  const openExport = () => {
    if (onOpenExport) onOpenExport();
    else setShowPreview(true);
  };

  return (
    <>
      <div className="panel run-panel absolute inset-x-0 bottom-[4.25rem] z-20 flex max-h-[min(72vh,540px)] w-full flex-col overflow-hidden rounded-t-2xl border shadow-n8n-hover sm:inset-x-auto sm:bottom-5 sm:right-5 sm:max-h-[85vh] sm:w-[min(440px,calc(100vw-2rem))] sm:rounded-xl lg:bottom-5">
        <div className="flex items-center justify-between border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-n8n-coral/10 ring-1 ring-n8n-coral/20">
              <Play className="h-4 w-4 text-n8n-coral" fill="currentColor" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-gray-800">Execution</h3>
              <p className="text-[10px] text-gray-400">
                {running
                  ? runEstimateLabel
                    ? `Est. ${runEstimateLabel} · one paper at a time`
                    : "Quality review in progress"
                  : done
                    ? "Last run finished"
                    : "Ready when your workflow is wired"}
              </p>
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

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <RunProgress
          running={running}
          currentStage={currentStage}
          completedNodes={completedNodes}
          totalNodes={totalNodes}
          startedAt={runStartedAt}
        />

        {runNodeSteps.length > 0 && (running || done || completedNodeIds.length > 0) && (
          <RunNodeTimeline
            nodes={runNodeSteps}
            completedIds={completedNodeIds}
            activeId={activeNodeId}
            running={running}
          />
        )}

        {onOpenJob && (
          <ExecutionHistory
            jobs={jobHistory}
            activeJobId={activeJobId ?? job?.id ?? null}
            loading={historyLoading}
            isAdmin={isAdmin}
            onOpenJob={onOpenJob}
            onRestoreJob={onRestoreJob}
          />
        )}

        {insufficientBalance && (
          <div className="border-b border-amber-100 bg-amber-50/80 px-4 py-3">
            <p className="mb-2 text-[11px] font-medium text-amber-900">
              Need ₹{(effectiveCost - (walletBalance ?? 0)).toLocaleString("en-IN")} more credits.
            </p>
            <WalletTopUp
              userEmail={userEmail}
              userName={userName}
              amountInr={Math.max(1, Math.ceil(effectiveCost - (walletBalance ?? 0)))}
              onSuccess={() => onWalletRefresh?.()}
            />
          </div>
        )}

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
          </div>
        )}

        <div className="min-h-[120px] px-4 py-3">
          {events.length === 0 && !running && (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/80 px-4 py-6 text-center">
              <p className="text-[11px] leading-relaxed text-gray-500">
                Linear chain: one <strong>Topic</strong>, then <strong>Bibliography</strong>, then each{" "}
                <strong>Section</strong> node (one chapter each), then Abstract → Uniqueness → Export.
              </p>
              <p className="mt-2 text-[10px] text-gray-400">⌘/Ctrl + Enter to execute</p>
            </div>
          )}
          <div className="space-y-1">
            {events.slice(-14).map((ev: JobEvent, i) => (
              <div
                key={`${ev.t}-${i}`}
                className={`flex items-start gap-2 rounded-lg px-2.5 py-2 text-[11px] ${
                  running && ev.node_id && ev.node_id === activeNodeId
                    ? "bg-orange-50 ring-1 ring-orange-200"
                    : "bg-white ring-1 ring-gray-100"
                }`}
              >
                <span className="mt-px shrink-0 rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-indigo-600">
                  {ev.stage}
                </span>
                <span className="leading-snug text-gray-600">{ev.message}</span>
              </div>
            ))}
          </div>
          {running && events.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-8 text-[11px] text-gray-400">
              <Loader2 className="h-4 w-4 animate-spin text-n8n-coral" />
              Starting quality pipeline…
            </div>
          )}
        </div>

        {done && job?.result && (
          <div className="border-t border-emerald-100 bg-gradient-to-b from-emerald-50/80 to-white px-4 py-3">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-xs font-semibold">{job.result.title ?? "Paper"} ready</span>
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
              {job.result.sections != null && <span>{job.result.sections} sections</span>}
            </div>
            <button
              type="button"
              onClick={openExport}
              className="btn-n8n mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs"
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
        </div>

        {paused && (
          <div className="border-t border-amber-100 bg-amber-50/70 px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
              <Pause className="h-4 w-4" />
              Paused — finished {completedNodes}/{totalNodes} steps
            </div>
            <p className="mt-1 text-[10px] leading-snug text-amber-700/90">
              Review the canvas, then resume to continue from where it stopped.
            </p>
            {onResume && (
              <button
                type="button"
                onClick={onResume}
                className="btn-n8n mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold"
              >
                <Play className="h-3.5 w-3.5" fill="currentColor" />
                Resume run
              </button>
            )}
          </div>
        )}

        <div className="border-t border-gray-100 bg-gray-50/50 p-3">
          <div className="space-y-2">
            {paperCompleted && (
              <p className="text-center text-[10px] leading-snug text-gray-500">
                Paper ready — execute again with a new topic, or re-edit in Preview.
              </p>
            )}
            {running ? (
              <button
                type="button"
                onClick={onPause}
                disabled={!onPause}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white py-2.5 text-sm font-semibold text-amber-700 shadow-sm transition hover:bg-amber-50 disabled:opacity-60"
              >
                <Pause className="h-4 w-4" />
                Pause after current step
              </button>
            ) : (
              <button
                type="button"
                disabled={insufficientBalance || paused}
                onClick={onRun}
                className="btn-n8n w-full rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                Execute workflow
              </button>
            )}
            {paperCompleted && onNewPaper && (
              <button
                type="button"
                disabled={running}
                onClick={onNewPaper}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-white py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
              >
                <FilePlus className="h-3.5 w-3.5" />
                Clear topic & start fresh
              </button>
            )}
          </div>
        </div>
      </div>

      {showPreview && !onOpenExport && (
        <PaperExportModal initialPaperId={job?.id} onClose={() => setShowPreview(false)} />
      )}
    </>
  );
}
