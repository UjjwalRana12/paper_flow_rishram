import { Loader2, Play } from "lucide-react";
import type { JobHistoryItem } from "../api/client";
import { isActiveRunStatus } from "../utils/activeRunStorage";

interface ActiveRunStripProps {
  runs: JobHistoryItem[];
  viewingJobId: string | null;
  canvasTopic?: string | null;
  isAdmin?: boolean;
  onOpenRun: (jobId: string) => void;
}

function runLabel(row: JobHistoryItem): string {
  return row.title || row.topic || `Run ${row.id.slice(0, 8)}`;
}

export default function ActiveRunStrip({
  runs,
  viewingJobId,
  canvasTopic,
  isAdmin,
  onOpenRun,
}: ActiveRunStripProps) {
  const active = runs.filter((r) => isActiveRunStatus(r.status));
  if (active.length === 0) return null;

  const viewingActive = viewingJobId
    ? active.some((r) => r.id === viewingJobId)
    : false;

  const canvasNorm = (canvasTopic ?? "").trim().toLowerCase();
  const liveTopic = active[0]?.topic?.trim().toLowerCase() ?? "";
  const topicDrift =
    canvasNorm &&
    liveTopic &&
    canvasNorm !== liveTopic &&
    !viewingActive;

  return (
    <div className="border-b border-orange-200 bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 px-3 py-2.5 sm:px-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-orange-900">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {isAdmin && active.length > 1
            ? `${active.length} users' papers running`
            : active.length === 1
              ? "Paper executing now"
              : `${active.length} papers running`}
        </span>
        <span className="text-[9px] font-medium text-orange-800/80">
          Open a run below to see which workflow nodes finished
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {active.map((row) => {
          const isViewing = row.id === viewingJobId;
          const progress =
            row.total_nodes > 0
              ? `${row.completed_nodes}/${row.total_nodes} nodes`
              : null;
          const pct =
            row.total_nodes > 0
              ? Math.round((row.completed_nodes / row.total_nodes) * 100)
              : 0;
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => onOpenRun(row.id)}
              className={`flex min-w-[200px] max-w-full flex-col gap-1.5 rounded-xl border px-3 py-2 text-left transition ${
                isViewing
                  ? "border-orange-300 bg-white shadow-md ring-2 ring-orange-200"
                  : "border-orange-200/80 bg-white/80 hover:bg-white hover:shadow-sm"
              }`}
            >
              <div className="flex items-center gap-2">
                <Play className="h-3 w-3 shrink-0 text-orange-600" fill="currentColor" />
                <span className="min-w-0 truncate text-[11px] font-bold text-gray-800">
                  {runLabel(row)}
                </span>
                {isViewing ? (
                  <span className="ml-auto shrink-0 rounded bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold text-orange-800">
                    Viewing
                  </span>
                ) : (
                  <span className="ml-auto shrink-0 text-[9px] font-semibold text-indigo-600">
                    Open live
                  </span>
                )}
              </div>
              {progress && (
                <>
                  <div className="flex items-center justify-between text-[9px] tabular-nums text-gray-500">
                    <span>{progress} executed</span>
                    <span className="font-bold text-orange-700">{pct}%</span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-orange-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-400 to-n8n-coral transition-all"
                      style={{ width: `${Math.max(pct, 4)}%` }}
                    />
                  </div>
                </>
              )}
            </button>
          );
        })}
      </div>
      {topicDrift && (
        <p className="mt-2 text-[10px] leading-snug text-amber-900">
          Canvas topic changed — the live run still uses{" "}
          <span className="font-semibold">&ldquo;{active[0]?.topic}&rdquo;</span>.
        </p>
      )}
    </div>
  );
}
