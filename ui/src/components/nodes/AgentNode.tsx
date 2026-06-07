import { useReactFlow, type NodeProps } from "@xyflow/react";
import {
  BookOpen,
  Download,
  FileImage,
  ImageIcon,
  Layers,
  LayoutTemplate,
  ScrollText,
  Shield,
  Sparkles,
} from "lucide-react";
import { memo, useCallback } from "react";
import type { AgentNodeData, ExecutionStatus, NodeKind } from "../../types/flow";
import NodeShell from "./NodeShell";
import { NODE_THEME } from "./nodeStyles";

const ICONS: Record<string, typeof Sparkles> = {
  outline: LayoutTemplate,
  bibliography: BookOpen,
  smart_sections: Layers,
  abstract: ScrollText,
  figures: FileImage,
  originality: Shield,
  compile: Download,
};

const DESCRIPTIONS: Record<string, string> = {
  outline: "AI designs custom sections for your field",
  bibliography: "Search Crossref for real citations",
  smart_sections: "Write every planned section in batch",
  abstract: "Summarise the full paper",
  figures: "Add schematic diagrams to flagged sections",
  originality: "Similarity + AI-detector shield pass",
  compile: "Export Markdown + PDF",
};

const FIGURE_CAPABLE = new Set<NodeKind>(["figures", "section"]);

function AgentNode({ id, type, data, selected }: NodeProps) {
  const kind = (type ?? "compile") as NodeKind;
  const d = data as AgentNodeData & { executionStatus?: ExecutionStatus };
  const { updateNodeData } = useReactFlow();
  const Icon = ICONS[kind] ?? Sparkles;
  const theme = NODE_THEME[kind];

  const patch = useCallback(
    (partial: Partial<AgentNodeData>) => updateNodeData(id, partial),
    [id, updateNodeData],
  );

  return (
    <NodeShell
      nodeId={id}
      kind={kind}
      icon={Icon}
      title={d.label ?? theme.label}
      selected={selected}
      executionStatus={d.executionStatus}
      editableTitle
      onTitleChange={(v) => patch({ label: v })}
      showFigureToggle={FIGURE_CAPABLE.has(kind)}
      includeFigure={!!d.includeFigure}
      onFigureToggle={(v) => patch({ includeFigure: v })}
    >
      <p className="rounded-lg bg-gray-50 px-2.5 py-2 text-[11px] leading-relaxed text-gray-500">
        {DESCRIPTIONS[kind] ?? ""}
      </p>
      {FIGURE_CAPABLE.has(kind) && d.includeFigure ? (
        <div className="space-y-1">
          <label className="flex items-center gap-1 text-[10px] font-semibold text-pink-600">
            <ImageIcon className="h-3 w-3" />
            Figure prompt
          </label>
          <textarea
            className="nodrag nopan nowheel node-textarea border-pink-100 bg-pink-50/40"
            placeholder="Describe the diagram to generate for flagged sections…"
            value={d.figurePrompt ?? ""}
            onChange={(e) => patch({ figurePrompt: e.target.value })}
            onKeyDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            rows={2}
          />
        </div>
      ) : null}
    </NodeShell>
  );
}

export default memo(AgentNode);
