import { CheckCircle2, Circle, Loader2 } from "lucide-react";

export interface RunNodeStep {
  id: string;
  label: string;
  type?: string;
}

interface RunNodeTimelineProps {
  nodes: RunNodeStep[];
  completedIds: string[];
  activeId?: string | null;
  running?: boolean;
  compact?: boolean;
}

function nodeTone(id: string, completedIds: string[], activeId?: string | null, running?: boolean) {
  if (activeId === id && running) return "border-orange-300 bg-orange-50 text-orange-800 ring-1 ring-orange-200";
  if (completedIds.includes(id)) return "border-emerald-200 bg-emerald-50 text-emerald-800";
  return "border-gray-200 bg-white text-gray-500";
}

export default function RunNodeTimeline({
  nodes,
  completedIds,
  activeId,
  running,
  compact,
}: RunNodeTimelineProps) {
  if (nodes.length === 0) return null;

  const doneCount = completedIds.length;
  const pct = nodes.length > 0 ? Math.round((doneCount / nodes.length) * 100) : 0;

  return (
    <div className={`border-b border-gray-100 bg-slate-50/80 ${compact ? "px-3 py-2" : "px-4 py-3"}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
          Workflow nodes
        </p>
        <p className="tabular-nums text-[10px] font-semibold text-slate-500">
          {doneCount}/{nodes.length} executed · {pct}%
        </p>
      </div>
      <div className="mb-2 h-1 overflow-hidden rounded-full bg-gray-200">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
          style={{ width: `${running || doneCount > 0 ? Math.max(pct, running ? 6 : 100) : 0}%` }}
        />
      </div>
      <div className={`flex gap-1 overflow-x-auto pb-0.5 ${compact ? "flex-nowrap" : "flex-wrap"}`}>
        {nodes.map((node, index) => {
          const isActive = activeId === node.id && running;
          const isDone = completedIds.includes(node.id);
          return (
            <div
              key={node.id}
              title={`${node.label} (${node.type ?? "node"})`}
              className={`flex min-w-0 max-w-[140px] shrink-0 items-center gap-1 rounded-lg border px-2 py-1 ${nodeTone(node.id, completedIds, activeId, running)}`}
            >
              {isActive ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
              ) : isDone ? (
                <CheckCircle2 className="h-3 w-3 shrink-0" />
              ) : (
                <Circle className="h-3 w-3 shrink-0 opacity-40" />
              )}
              <span className="truncate text-[9px] font-semibold">
                {index + 1}. {node.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
