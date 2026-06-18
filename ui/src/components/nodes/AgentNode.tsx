import { useReactFlow, type NodeProps } from "@xyflow/react";
import {
  BookOpen,
  Download,
  FileImage,
  Layers,
  LayoutTemplate,
  ScrollText,
  Shield,
  Sparkles,
} from "lucide-react";
import { memo, useCallback } from "react";
import type { AgentNodeData, ExecutionStatus, NodeKind } from "../../types/flow";
import FigureIncludeField from "./FigureIncludeField";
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
  figures: "Generate diagrams for sections that have figures enabled",
  originality: "Similarity + AI-detector shield pass",
  compile: "Export Markdown + PDF",
};

const FIGURE_CAPABLE = new Set<NodeKind>(["figures"]);

function AgentNode({ id, type, data, selected }: NodeProps) {
  const kind = (type ?? "compile") as NodeKind;
  const d = data as AgentNodeData & { executionStatus?: ExecutionStatus };
  const { updateNodeData } = useReactFlow();
  const Icon = ICONS[kind] ?? Sparkles;
  const theme = NODE_THEME[kind];
  const showFigures = FIGURE_CAPABLE.has(kind);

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
    >
      <p className="rounded-lg bg-gray-50 px-3 py-2.5 text-[12px] leading-relaxed text-gray-600">
        {DESCRIPTIONS[kind] ?? ""}
      </p>
      {showFigures ? (
        <FigureIncludeField
          checked={!!d.includeFigure}
          onChange={(v) => patch({ includeFigure: v })}
          label="Run figure generation"
          hint="Processes all section nodes with “Include AI figure” checked"
        >
          <label className="text-[11px] font-semibold text-pink-700">Default figure style (optional)</label>
          <textarea
            className="nodrag nopan nowheel node-textarea border-pink-100 bg-white"
            placeholder="Global style hint, e.g. clean academic line art, muted colors…"
            value={d.figurePrompt ?? ""}
            onChange={(e) => patch({ figurePrompt: e.target.value })}
            onKeyDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            rows={2}
          />
        </FigureIncludeField>
      ) : null}
    </NodeShell>
  );
}

export default memo(AgentNode);
