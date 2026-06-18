import { useReactFlow, type NodeProps } from "@xyflow/react";
import { FileText, ImageIcon, Pencil, Sparkles } from "lucide-react";
import { memo, useCallback } from "react";
import type { ExecutionStatus, SectionNodeData } from "../../types/flow";
import FigureIncludeField from "./FigureIncludeField";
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
      subtitle="One chapter of your paper"
      selected={selected}
      wide
      executionStatus={d.executionStatus}
      editableTitle
      onTitleChange={(v) => patch({ title: v, label: v || "Section" })}
      headerRight={
        d.canReedit && d.linkedJobId ? (
          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <div className="flex flex-wrap items-center justify-end gap-1">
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
                title="Remove AI-sounding wording from this section"
                disabled={reeditBlocked}
                onClick={(e) => reedit(e, "deai")}
                className="flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                De-AI
              </button>
              <button
                type="button"
                title="Regenerate figure from prompt below"
                disabled={reeditBlocked}
                onClick={(e) => reedit(e, "figure")}
                className="flex items-center gap-1 rounded-md border border-pink-200 bg-pink-50 px-2 py-1 text-[10px] font-semibold text-pink-600 hover:bg-pink-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ImageIcon className="h-3 w-3" />
                New image
              </button>
            </div>
            {limitHint ? (
              <span className="text-[9px] font-medium text-amber-700">{limitHint}</span>
            ) : null}
          </div>
        ) : null
      }
    >
      <div className="space-y-1">
        <label className="text-[11px] font-semibold text-gray-500">What should this section cover?</label>
        <textarea
          className="nodrag nopan nowheel node-textarea"
          placeholder="Goals, methods, key points, tone…"
          value={d.purpose ?? ""}
          onChange={(e) => patch({ purpose: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          rows={4}
        />
      </div>

      <div className="space-y-1.5 rounded-lg border border-pink-100 bg-pink-50/30 p-3">
        <label className="text-[11px] font-semibold text-pink-800">
          Figure description <span className="font-normal text-pink-600">(optional)</span>
        </label>
        <textarea
          className="nodrag nopan nowheel node-textarea border-pink-100 bg-white"
          placeholder="e.g. pipeline flowchart, site plan, concept map…"
          value={d.figurePrompt ?? ""}
          onChange={(e) => patch({ figurePrompt: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          rows={3}
        />
        <p className="text-[10px] leading-snug text-pink-700/80">
          First 2 sections get an AI figure automatically — add a description here to steer it.
          For section 3+, a description adds an extra figure.
        </p>
      </div>

      <FigureIncludeField
        checked={!!d.includeFigure}
        onChange={(v) => patch({ includeFigure: v })}
        label="Extra figure in this section"
        hint="For sections after the first two — needs a description above"
      />

      <div className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2">
        <span className="text-[11px] font-medium text-gray-600">Target words</span>
        <input
          type="number"
          min={200}
          max={1200}
          className="nodrag nopan nowheel node-input w-20 border-0 bg-transparent py-0 text-right font-mono text-sm focus:ring-0"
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
