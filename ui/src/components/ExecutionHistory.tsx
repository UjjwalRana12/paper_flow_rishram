import { CheckCircle2, ChevronDown, ChevronUp, Clock, Loader2, RotateCcw, XCircle } from "lucide-react";
import { useState } from "react";
import type { JobHistoryItem } from "../api/client";
import { isActiveRunStatus } from "../utils/activeRunStorage";
import RunNodeTimeline, { type RunNodeStep } from "./RunNodeTimeline";

const STATUS_LABEL: Record<string, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Done",
  failed: "Failed",
};

function statusTone(status: string): string {
  if (status === "completed") return "bg-emerald-50 text-emerald-700 ring-emerald-100";
  if (status === "failed") return "bg-red-50 text-red-700 ring-red-100";
  if (status === "running" || status === "queued") return "bg-orange-50 text-orange-700 ring-orange-100";
  return "bg-gray-50 text-gray-600 ring-gray-100";
}

function StatusIcon({ status }: { status: string }) {
  if (status === "completed") return <CheckCircle2 className="h-3 w-3 shrink-0" />;
  if (status === "failed") return <XCircle className="h-3 w-3 shrink-0" />;
  if (status === "running" || status === "queued") {
    return <Loader2 className="h-3 w-3 shrink-0 animate-spin" />;
  }
  return <Clock className="h-3 w-3 shrink-0" />;
}

function formatWhen(iso?: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return null;
  }
}

interface ExecutionHistoryProps {
  jobs: JobHistoryItem[];
  activeJobId: string | null;
  loading?: boolean;
  isAdmin?: boolean;
  onOpenJob: (jobId: string) => void;
  onRestoreJob?: (jobId: string) => void;
}

export default function ExecutionHistory({
  jobs,
  activeJobId,
  loading,
  isAdmin,
  onOpenJob,
  onRestoreJob,
}: ExecutionHistoryProps) {
  const [expandedId, setExpandedId] = useState<string | null>(activeJobId);

  if (loading && jobs.length === 0) {
    return (
      <div className="border-b border-gray-100 px-4 py-3">
        <p className="text-[10px] font-semibold text-gray-600">Run history</p>
        <div className="mt-2 flex items-center gap-2 text-[10px] text-gray-400">
          <Loader2 className="h-3 w-3 animate-spin" />
          Loading…
        </div>
      </div>
    );
  }

  if (jobs.length === 0) return null;

  const sorted = [...jobs].sort((a, b) => {
    const aLive = isActiveRunStatus(a.status) ? 1 : 0;
    const bLive = isActiveRunStatus(b.status) ? 1 : 0;
    return bLive - aLive;
  });

  return (
    <div className="border-b border-gray-100 px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-wide text-gray-600">
          {isAdmin ? "All runs" : "Run history"}
        </p>
        <p className="text-[9px] text-gray-400">{jobs.length} execution{jobs.length === 1 ? "" : "s"}</p>
      </div>
      <div className="max-h-52 space-y-2 overflow-y-auto">
        {sorted.map((row) => {
          const active = row.id === activeJobId;
          const expanded = expandedId === row.id;
          const label = row.title || row.topic || `Run ${row.id.slice(0, 8)}`;
          const progress =
            row.total_nodes > 0 ? `${row.completed_nodes}/${row.total_nodes} nodes` : null;
          const pct =
            row.total_nodes > 0
              ? Math.round((row.completed_nodes / row.total_nodes) * 100)
              : 0;
          const nodeSteps: RunNodeStep[] =
            row.flow_node_summaries?.map((n) => ({
              id: n.id,
              label: n.label,
              type: n.type,
            })) ?? [];
          const completedIds = row.completed_node_ids ?? [];
          const when = formatWhen(row.updated_at || row.started_at);

          return (
            <div
              key={row.id}
              className={`overflow-hidden rounded-xl border ${
                active
                  ? "border-indigo-200 bg-indigo-50/40 ring-1 ring-indigo-100"
                  : "border-gray-100 bg-white"
              }`}
            >
              <div className="flex items-start gap-1 p-1">
                <button
                  type="button"
                  onClick={() => onOpenJob(row.id)}
                  className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/80"
                >
                  <span className="flex items-start gap-2">
                    <span
                      className={`mt-0.5 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-bold ring-1 ${statusTone(row.status)}`}
                    >
                      <StatusIcon status={row.status} />
                      {STATUS_LABEL[row.status] ?? row.status}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-semibold text-gray-800">
                        {label}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-gray-500">
                        {progress && (
                          <span className="font-semibold tabular-nums text-indigo-700">
                            {progress} ({pct}%)
                          </span>
                        )}
                        {when && <span>{when}</span>}
                        {isActiveRunStatus(row.status) && (
                          <span className="font-bold text-orange-700">LIVE</span>
                        )}
                        {row.can_resume && row.status === "failed" && (
                          <span className="flex items-center gap-0.5 text-amber-700">
                            <RotateCcw className="h-2.5 w-2.5" />
                            Resumable
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                </button>
                {nodeSteps.length > 0 && (
                  <button
                    type="button"
                    title="Show node breakdown"
                    onClick={() => setExpandedId(expanded ? null : row.id)}
                    className="shrink-0 rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  >
                    {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                )}
                {onRestoreJob && (
                  <button
                    type="button"
                    title="Load workflow onto canvas"
                    onClick={() => onRestoreJob(row.id)}
                    className="shrink-0 rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-indigo-600"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {expanded && nodeSteps.length > 0 && (
                <div className="border-t border-gray-100 bg-gray-50/80 px-2 pb-2 pt-1">
                  <RunNodeTimeline
                    compact
                    nodes={nodeSteps}
                    completedIds={completedIds}
                    running={isActiveRunStatus(row.status) && active}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
