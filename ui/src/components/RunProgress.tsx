import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

const QUALITY_STAGES = [
  { key: "outline", label: "Structure" },
  { key: "bibliography", label: "Sources" },
  { key: "section", label: "Sections" },
  { key: "abstract", label: "Abstract" },
  { key: "originality", label: "Uniqueness" },
  { key: "compile", label: "Compile" },
] as const;

function stageIndex(stage: string): number {
  if (stage === "reedit") return 2;
  const idx = QUALITY_STAGES.findIndex((s) => stage.startsWith(s.key) || stage === s.key);
  return idx >= 0 ? idx : -1;
}

interface RunProgressProps {
  running: boolean;
  currentStage?: string;
  completedNodes: number;
  totalNodes: number;
  startedAt?: number | null;
}

export default function RunProgress({
  running,
  currentStage,
  completedNodes,
  totalNodes,
  startedAt,
}: RunProgressProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!running || !startedAt) {
      setElapsed(0);
      return;
    }
    const tick = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [running, startedAt]);

  const pct = totalNodes > 0 ? Math.min(100, Math.round((completedNodes / totalNodes) * 100)) : 0;
  const activeIdx = currentStage ? stageIndex(currentStage) : -1;

  const formatElapsed = (s: number) => {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}m ${r}s` : `${r}s`;
  };

  if (!running && completedNodes === 0) return null;

  return (
    <div className="border-t border-gray-100 bg-white px-4 py-3">
      <div className="mb-2 flex items-center justify-between text-[10px]">
        <span className="font-semibold text-gray-600">
          {running ? "Quality pipeline" : "Complete"}
        </span>
        <span className="tabular-nums text-gray-400">
          {completedNodes}/{totalNodes} nodes
          {running && startedAt ? ` · ${formatElapsed(elapsed)}` : ""}
        </span>
      </div>

      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-gray-100">
        <div
          className="h-full rounded-full bg-gradient-to-r from-n8n-coral to-orange-400 transition-all duration-500"
          style={{ width: `${running ? Math.max(pct, 4) : 100}%` }}
        />
      </div>

      <div className="flex flex-wrap gap-1">
        {QUALITY_STAGES.map((st, i) => {
          const done = !running ? true : activeIdx > i;
          const active = running && activeIdx === i;
          return (
            <span
              key={st.key}
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${
                active
                  ? "bg-orange-100 text-orange-700"
                  : done
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-gray-50 text-gray-400"
              }`}
            >
              {active ? (
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
              ) : done ? (
                <CheckCircle2 className="h-2.5 w-2.5" />
              ) : (
                <Circle className="h-2.5 w-2.5" />
              )}
              {st.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
