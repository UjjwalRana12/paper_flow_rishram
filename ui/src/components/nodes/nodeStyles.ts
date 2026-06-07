import type { NodeKind } from "../../types/flow";

/** n8n-style: white card + colored icon badge per node type */
export const NODE_THEME: Record<
  NodeKind,
  { accent: string; accentLight: string; accentRing: string; label: string }
> = {
  topic: { accent: "#6366f1", accentLight: "#eef2ff", accentRing: "ring-indigo-400", label: "Research Topic" },
  outline: { accent: "#8b5cf6", accentLight: "#f5f3ff", accentRing: "ring-violet-400", label: "Smart Outline" },
  section: { accent: "#0ea5e9", accentLight: "#e0f2fe", accentRing: "ring-sky-400", label: "Section" },
  bibliography: { accent: "#10b981", accentLight: "#d1fae5", accentRing: "ring-emerald-400", label: "Bibliography" },
  smart_sections: { accent: "#14b8a6", accentLight: "#ccfbf1", accentRing: "ring-teal-400", label: "Write All" },
  abstract: { accent: "#f59e0b", accentLight: "#fef3c7", accentRing: "ring-amber-400", label: "Abstract" },
  figures: { accent: "#ec4899", accentLight: "#fce7f3", accentRing: "ring-pink-400", label: "Figures" },
  originality: { accent: "#ef4444", accentLight: "#fee2e2", accentRing: "ring-red-400", label: "Uniqueness" },
  compile: { accent: "#64748b", accentLight: "#f1f5f9", accentRing: "ring-slate-400", label: "Export" },
};

export const EDGE_COLOR = "#94a3b8";
export const EDGE_ACTIVE = "#6366f1";
