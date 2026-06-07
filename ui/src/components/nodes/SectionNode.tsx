import { useReactFlow, type NodeProps } from "@xyflow/react";
import { FileText, ImageIcon, Pencil, Sparkles } from "lucide-react";
import { memo, useCallback } from "react";
import type { ExecutionStatus, SectionNodeData } from "../../types/flow";
import NodeShell from "./NodeShell";

type ReeditMode = "rewrite" | "deai" | "figure";

function formatWait(seconds: number): string {
  if (seconds <= 0) return "";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

function SectionNode({ id, data, selected }: NodeProps) {
  const d = data as SectionNodeData & { executionStatus?: ExecutionStatus };
  const { updateNodeData } = useReactFlow();
  const limit = d.reeditLimit;
  const reeditBlocked = Boolean(limit && (!limit.allowed || limit.retry_after_seconds > 0));
  const limitHint =
    limit && limit.retry_after_seconds > 0
      ? `Wait ${formatWait(limit.retry_after_seconds)}`
      : limit && limit.remaining <= 0
        ? "Daily limit reached"
        : limit
          ? `${limit.remaining}/${limit.max} left`
          : null;

  const patch = useCallback(
    (partial: Partial<SectionNodeData>) => updateNodeData(id, partial),
    [id, updateNodeData],
  );

  const reedit = useCallback(
    (e: React.MouseEvent, mode: ReeditMode) => {
      e.stopPropagation();
      if (reeditBlocked) return;
      window.dispatchEvent(
        new CustomEvent("paper-reedit", {
          detail: { nodeId: id, jobId: d.linkedJobId, mode },
        }),
      );
    },
    [id, d.linkedJobId, reeditBlocked],
  );

  return (
    <NodeShell
      nodeId={id}
      kind="section"
      icon={FileText}
      title={d.title || d.label || "Section"}
      subtitle="Custom section"
      selected={selected}
      wide
      executionStatus={d.executionStatus}
      editableTitle
      onTitleChange={(v) => patch({ title: v, label: v || "Section" })}
      showFigureToggle
      includeFigure={!!d.includeFigure}
      onFigureToggle={(v) => patch({ includeFigure: v })}
      headerRight={
        d.canReedit && d.linkedJobId ? (
          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Rephrase this section using the brief"
                disabled={reeditBlocked}
                onClick={(e) => reedit(e, "rewrite")}
                className="flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Pencil className="h-3 w-3" />
                Re-edit
              </button>
              <button
                type="button"
                title="Remove AI-sounding wording from this section (advanced humanizer)"
                disabled={reeditBlocked}
                onClick={(e) => reedit(e, "deai")}
                className="flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                Remove AI
              </button>
              <button
                type="button"
                title="Generate an image for this section from the figure prompt below"
                disabled={reeditBlocked}
                onClick={(e) => reedit(e, "figure")}
                className="flex items-center gap-1 rounded-md border border-pink-200 bg-pink-50 px-2 py-1 text-[10px] font-semibold text-pink-600 hover:bg-pink-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ImageIcon className="h-3 w-3" />
                Image
              </button>
            </div>
            {limitHint ? (
              <span className="text-[9px] font-medium text-amber-700">{limitHint}</span>
            ) : null}
          </div>
        ) : d.includeFigure ? (
          <span className="flex shrink-0 items-center gap-1 rounded-md bg-pink-50 px-2 py-1 text-[10px] font-semibold text-pink-600">
            <ImageIcon className="h-3 w-3" />
            On
          </span>
        ) : null
      }
    >
      <textarea
        className="nodrag nopan nowheel node-textarea"
        placeholder="What should this section cover?"
        value={d.purpose ?? ""}
        onChange={(e) => patch({ purpose: e.target.value })}
        onKeyDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        rows={3}
      />
      {d.includeFigure ? (
        <div className="space-y-1">
          <label className="flex items-center gap-1 text-[10px] font-semibold text-pink-600">
            <ImageIcon className="h-3 w-3" />
            Figure prompt
          </label>
          <textarea
            className="nodrag nopan nowheel node-textarea border-pink-100 bg-pink-50/40"
            placeholder="Describe the diagram (e.g. pipeline flowchart, site plan, concept map)…"
            value={d.figurePrompt ?? ""}
            onChange={(e) => patch({ figurePrompt: e.target.value })}
            onKeyDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            rows={2}
          />
        </div>
      ) : null}
      <div className="flex items-center justify-between rounded-lg bg-gray-50 px-2.5 py-1.5">
        <span className="text-[10px] font-medium text-gray-500">Target words</span>
        <input
          type="number"
          min={200}
          max={1200}
          className="nodrag nopan nowheel node-input w-16 border-0 bg-transparent py-0 text-right font-mono text-[11px] focus:ring-0"
          value={d.targetWords ?? 500}
          onChange={(e) => patch({ targetWords: Number(e.target.value) || 500 })}
          onKeyDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        />
      </div>
    </NodeShell>
  );
}

export default memo(SectionNode);
