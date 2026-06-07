import { useReactFlow, type NodeProps } from "@xyflow/react";
import { FileText, ImageIcon, Pencil } from "lucide-react";
import { memo, useCallback } from "react";
import type { ExecutionStatus, SectionNodeData } from "../../types/flow";
import NodeShell from "./NodeShell";

function SectionNode({ id, data, selected }: NodeProps) {
  const d = data as SectionNodeData & { executionStatus?: ExecutionStatus };
  const { updateNodeData } = useReactFlow();

  const patch = useCallback(
    (partial: Partial<SectionNodeData>) => updateNodeData(id, partial),
    [id, updateNodeData],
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
        <>
          {d.canReedit && d.linkedJobId && (
            <button
              type="button"
              title="Re-edit this section only"
              onClick={(e) => {
                e.stopPropagation();
                window.dispatchEvent(
                  new CustomEvent("paper-reedit", {
                    detail: { nodeId: id, jobId: d.linkedJobId },
                  }),
                );
              }}
              className="flex shrink-0 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Pencil className="h-3 w-3" />
              Re-edit
            </button>
          )}
          {d.includeFigure ? (
            <span className="flex shrink-0 items-center gap-1 rounded-md bg-pink-50 px-2 py-1 text-[10px] font-semibold text-pink-600">
              <ImageIcon className="h-3 w-3" />
              On
            </span>
          ) : null}
        </>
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
