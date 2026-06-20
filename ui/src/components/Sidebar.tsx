import {
  BookOpen,
  FileText,
  GripVertical,
  Plus,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { fetchSettings, fetchWorkflowTemplates, type AppSettings, type WorkflowTemplateMeta } from "../api/client";
import type { FlowNode, NodeKind, NodeTypeMeta, SectionNodeData } from "../types/flow";

const ICON_MAP: Record<string, typeof Sparkles> = {
  topic: Sparkles,
  section: FileText,
  bib: BookOpen,
  bibliography: BookOpen,
  abstract: ScrollText,
  shield: Shield,
  originality: Shield,
  export: BookOpen,
  compile: BookOpen,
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
    includeFigure: false,
  },
  {
    title: "Results",
    purpose: "Present findings with evidence, tables, or figures.",
    targetWords: 600,
    includeFigure: false,
  },
  {
    title: "Limitations",
    purpose: "Discuss constraints, threats to validity, and scope boundaries.",
    targetWords: 400,
    includeFigure: false,
  },
];

type SidebarTab = "workflow" | "nodes" | "presets";

interface SidebarProps {
  nodeTypes: NodeTypeMeta[];
  hasTopicNode?: boolean;
  isAdmin?: boolean;
  onAddNode: (type: NodeKind) => void;
  onAddSectionPreset: (preset: (typeof SECTION_PRESETS)[number]) => void;
  onLoadWorkflow: (templateId: string) => void;
  estimateLabel?: string;
  /** Disable adding/dragging nodes (e.g. while a run is executing). */
  locked?: boolean;
  onClose?: () => void;
}

export default function Sidebar({
  nodeTypes,
  hasTopicNode = false,
  isAdmin = false,
  onAddNode,
  onAddSectionPreset,
  onLoadWorkflow,
  estimateLabel,
  locked = false,
  onClose,
}: SidebarProps) {
  const [workflow, setWorkflow] = useState<WorkflowTemplateMeta | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [tab, setTab] = useState<SidebarTab>("workflow");
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetchWorkflowTemplates()
      .then((rows) => setWorkflow(rows[0] ?? null))
      .catch(() => {});
    fetchSettings().then(setSettings).catch(() => {});
  }, []);

  const filteredNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return nodeTypes;
    return nodeTypes.filter(
      (nt) => nt.label.toLowerCase().includes(q) || nt.type.toLowerCase().includes(q),
    );
  }, [nodeTypes, query]);

  const handleAddNode = (type: NodeKind) => {
    onAddNode(type);
    onClose?.();
  };

  const handlePreset = (preset: (typeof SECTION_PRESETS)[number]) => {
    onAddSectionPreset(preset);
    onClose?.();
  };

  return (
    <aside className="panel flex h-full w-[min(100vw-2rem,280px)] shrink-0 flex-col border-r shadow-panel sm:w-[300px] lg:w-[272px]">
      <div className="panel-header flex items-start justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
            <GripVertical className="h-4 w-4 text-indigo-600" strokeWidth={2.5} />
          </div>
          <div>
            <h2 className="text-[13px] font-bold text-gray-800">Build panel</h2>
            <p className="text-[10px] text-gray-400">Linear workflow · add sections</p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 lg:hidden"
            aria-label="Close build panel"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1 border-b border-gray-100 p-2">
        {(
          [
            ["workflow", "Workflow"],
            ["nodes", "Nodes"],
            ["presets", "Sections"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-2 py-1.5 text-[10px] font-bold transition ${
              tab === id
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-gray-50 text-gray-600 hover:bg-gray-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "workflow" && (
          <div className="space-y-3 p-3">
            {workflow && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
                <p className="text-[11px] font-bold text-indigo-900">{workflow.name}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-indigo-800/90">
                  {workflow.description}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onLoadWorkflow(workflow.id);
                    onClose?.();
                  }}
                  className="mt-3 w-full rounded-lg border border-indigo-200 bg-white py-2 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                >
                  Reset to linear template
                </button>
              </div>
            )}
            <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5 text-[10px] leading-relaxed text-gray-600">
              <p className="font-bold text-gray-800">One node = one job</p>
              <ul className="mt-1.5 list-inside list-disc space-y-1">
                <li>Topic → Bibliography → your Section nodes → Abstract → Uniqueness → Export</li>
                <li>Each <strong>Section</strong> node writes exactly one paper chapter</li>
                <li>Wire left → right in a single chain — no branches</li>
              </ul>
            </div>
          </div>
        )}

        {tab === "nodes" && (
          <div className="p-2">
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search nodes…"
                className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2 pl-8 pr-2 text-[11px] outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div className="space-y-1.5">
              {filteredNodes.map((nt) => {
                const Icon = ICON_MAP[nt.icon] ?? ICON_MAP[nt.type] ?? Plus;
                const topicTaken = !isAdmin && hasTopicNode && nt.type === "topic";
                return (
                  <button
                    key={nt.type}
                    type="button"
                    disabled={topicTaken || locked}
                    draggable={!topicTaken && !locked}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        "application/paperflow",
                        JSON.stringify({ kind: "node", type: nt.type }),
                      );
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    title={
                      topicTaken
                        ? "One topic per paper — use Section nodes for more chapters"
                        : locked
                          ? "Pause or finish the run to edit the workflow"
                          : "Drag onto the canvas, or tap to add"
                    }
                    onClick={() => handleAddNode(nt.type as NodeKind)}
                    className="palette-item group flex w-full items-center gap-2.5 rounded-lg border border-gray-100 bg-white px-2.5 py-2 text-left disabled:cursor-not-allowed disabled:opacity-45 [&:not(:disabled)]:cursor-grab [&:not(:disabled)]:active:cursor-grabbing"
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${nt.color}14`, color: nt.color }}
                    >
                      <Icon className="h-4 w-4" strokeWidth={2.2} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-gray-700">{nt.label}</span>
                      <span className="block text-[9px] text-gray-400">
                        {topicTaken ? "Already on canvas" : "Drag or tap to add"}
                      </span>
                    </span>
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-gray-300 group-hover:text-n8n-coral" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === "presets" && (
          <div className="space-y-2 p-2">
            <p className="px-1 text-[10px] text-gray-500">
              Adds a Section node — one chapter per node. Insert it in the chain between Bibliography and Abstract.
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {SECTION_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  disabled={locked}
                  draggable={!locked}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      "application/paperflow",
                      JSON.stringify({ kind: "preset", preset }),
                    );
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => handlePreset(preset)}
                  title={locked ? "Pause or finish the run to edit the workflow" : "Drag onto the canvas, or tap to add"}
                  className="rounded-lg border border-gray-100 bg-white px-2.5 py-2 text-left hover:border-indigo-200 hover:bg-indigo-50/50 disabled:cursor-not-allowed disabled:opacity-45 [&:not(:disabled)]:cursor-grab [&:not(:disabled)]:active:cursor-grabbing"
                >
                  <p className="text-[11px] font-bold text-gray-800">+ {preset.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-[9px] leading-snug text-gray-500">{preset.purpose}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-gray-100 bg-gray-50/80 px-4 py-3">
        {estimateLabel && (
          <p className="flex items-center gap-1.5 text-[10px] font-semibold text-gray-600">
            <Timer className="h-3 w-3 text-n8n-coral" />
            Est. run: {estimateLabel}
          </p>
        )}
        {settings && (
          <p className="text-[10px] leading-relaxed text-gray-500">
            <Shield className="mr-0.5 inline h-3 w-3 text-indigo-500" />
            {settings.revision_rounds} review rounds · {settings.originality_rounds} uniqueness passes
          </p>
        )}
      </div>
    </aside>
  );
}
