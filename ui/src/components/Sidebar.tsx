import {
  BookOpen,
  Download,
  FileImage,
  FileText,
  GripVertical,
  Layers,
  LayoutTemplate,
  LayoutGrid,
  Plus,
  ScrollText,
  Shield,
  Sparkles,
  Timer,
} from "lucide-react";
import { useEffect, useState } from "react";
import { fetchSettings, fetchWorkflowTemplates, type AppSettings, type WorkflowTemplateMeta } from "../api/client";
import type { FlowNode, NodeKind, NodeTypeMeta, SectionNodeData } from "../types/flow";

const ICON_MAP: Record<string, typeof Sparkles> = {
  topic: Sparkles,
  outline: LayoutTemplate,
  section: FileText,
  bib: BookOpen,
  bibliography: BookOpen,
  sections: Layers,
  smart_sections: Layers,
  abstract: ScrollText,
  image: FileImage,
  figures: FileImage,
  shield: Shield,
  originality: Shield,
  export: Download,
  compile: Download,
};

const SECTION_PRESETS: Array<Pick<SectionNodeData, "title" | "purpose" | "targetWords" | "includeFigure">> = [
  {
    title: "Literature Review",
    purpose: "Critically review prior work and identify the research gap.",
    targetWords: 550,
    includeFigure: false,
  },
  {
    title: "Methodology",
    purpose: "Explain methods, data collection, and analytical approach.",
    targetWords: 600,
    includeFigure: true,
  },
  {
    title: "Results",
    purpose: "Present findings with evidence, tables, or figures.",
    targetWords: 600,
    includeFigure: true,
  },
  {
    title: "Limitations",
    purpose: "Discuss constraints, threats to validity, and scope boundaries.",
    targetWords: 400,
    includeFigure: false,
  },
];

interface SidebarProps {
  nodeTypes: NodeTypeMeta[];
  onAddNode: (type: NodeKind) => void;
  onAddSectionPreset: (preset: (typeof SECTION_PRESETS)[number]) => void;
  onLoadWorkflow: (templateId: string) => void;
  estimateLabel?: string;
}

export default function Sidebar({
  nodeTypes,
  onAddNode,
  onAddSectionPreset,
  onLoadWorkflow,
  estimateLabel,
}: SidebarProps) {
  const [workflows, setWorkflows] = useState<WorkflowTemplateMeta[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    fetchWorkflowTemplates().then(setWorkflows).catch(() => {});
    fetchSettings().then(setSettings).catch(() => {});
  }, []);

  const linear = workflows.find((w) => w.id === "quality-linear");
  const others = workflows.filter((w) => w.id !== "quality-linear");

  return (
    <aside className="panel flex w-[260px] shrink-0 flex-col border-r shadow-panel">
      <div className="panel-header px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
            <LayoutGrid className="h-4 w-4 text-indigo-600" strokeWidth={2.5} />
          </div>
          <div>
            <h2 className="text-[13px] font-bold text-gray-800">Quality workflows</h2>
            <p className="text-[10px] text-gray-400">Thorough review pipelines</p>
          </div>
        </div>
      </div>

      <div className="space-y-1 border-b border-gray-100 p-2">
        {linear && (
          <button
            type="button"
            onClick={() => onLoadWorkflow(linear.id)}
            className="palette-item w-full rounded-lg border border-indigo-200 bg-indigo-50/50 px-2.5 py-2 text-left ring-1 ring-indigo-100"
          >
            <p className="text-[11px] font-bold text-indigo-900">{linear.name}</p>
            <p className="text-[10px] text-indigo-700/80">{linear.description}</p>
            <span className="mt-1 inline-block rounded bg-indigo-100 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-700">
              Recommended for beginners
            </span>
          </button>
        )}
        {others.map((wf) => (
          <button
            key={wf.id}
            type="button"
            onClick={() => onLoadWorkflow(wf.id)}
            className="palette-item w-full rounded-lg border border-gray-100 bg-white px-2.5 py-2 text-left"
          >
            <p className="text-[11px] font-bold text-gray-800">{wf.name}</p>
            <p className="text-[10px] text-gray-500">{wf.description}</p>
          </button>
        ))}
      </div>

      <div className="panel-header px-4 py-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Section presets</p>
      </div>
      <div className="grid grid-cols-2 gap-1 border-b border-gray-100 px-2 pb-2">
        {SECTION_PRESETS.map((preset) => (
          <button
            key={preset.title}
            type="button"
            onClick={() => onAddSectionPreset(preset)}
            className="rounded-lg border border-gray-100 bg-white px-2 py-1.5 text-left text-[10px] font-semibold text-gray-700 hover:border-indigo-200 hover:bg-indigo-50/50"
          >
            + {preset.title}
          </button>
        ))}
      </div>

      <div className="panel-header px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-n8n-coral/10">
            <Plus className="h-4 w-4 text-n8n-coral" strokeWidth={2.5} />
          </div>
          <div>
            <h2 className="text-[13px] font-bold text-gray-800">Nodes</h2>
            <p className="text-[10px] text-gray-400">Click to add to canvas</p>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {nodeTypes.map((nt) => {
          const Icon = ICON_MAP[nt.icon] ?? ICON_MAP[nt.type] ?? Plus;
          return (
            <button
              key={nt.type}
              type="button"
              onClick={() => onAddNode(nt.type as NodeKind)}
              className="palette-item group flex w-full items-center gap-2.5 rounded-lg border border-gray-100 bg-white px-2.5 py-2 text-left"
            >
              <GripVertical className="h-3.5 w-3.5 shrink-0 text-gray-300 opacity-0 transition group-hover:opacity-100" />
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: `${nt.color}14`, color: nt.color }}
              >
                <Icon className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold text-gray-700">{nt.label}</span>
              </span>
              <Plus className="h-3.5 w-3.5 shrink-0 text-gray-300 transition group-hover:text-n8n-coral" />
            </button>
          );
        })}
      </div>

      <div className="space-y-2 border-t border-gray-100 bg-gray-50/80 px-4 py-3">
        {estimateLabel && (
          <p className="flex items-center gap-1.5 text-[10px] font-semibold text-gray-600">
            <Timer className="h-3 w-3 text-n8n-coral" />
            Est. run time: {estimateLabel}
          </p>
        )}
        {settings && (
          <p className="text-[10px] leading-relaxed text-gray-500">
            <Shield className="mr-0.5 inline h-3 w-3 text-indigo-500" />
            Quality mode · {settings.revision_rounds} review rounds · {settings.originality_rounds} uniqueness
            passes · up to {settings.max_sources} sources.
          </p>
        )}
        <p className="text-[10px] leading-relaxed text-gray-400">
          After run: preview → re-edit sections → choose print template.
        </p>
      </div>
    </aside>
  );
}
