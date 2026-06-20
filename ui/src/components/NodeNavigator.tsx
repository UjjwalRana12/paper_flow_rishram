import { useReactFlow } from "@xyflow/react";
import { Check, Loader2 } from "lucide-react";
import { useCallback } from "react";
import { NODE_THEME } from "./nodes/nodeStyles";
import type { NodeKind } from "../types/flow";

interface NavStep {
  id: string;
  type?: string;
  label: string;
}

/**
 * Transparent "fly-to" banner — a translucent chip bar over the canvas that
 * lists every node in order. Clicking a chip recenters the viewport on that
 * node so users can travel the graph without manual panning.
 */
export default function NodeNavigator({
  steps,
  activeId,
  completedIds,
}: {
  steps: NavStep[];
  activeId: string | null;
  completedIds: string[];
}) {
  const { setCenter, getNode } = useReactFlow();
  const completed = new Set(completedIds);

  const flyTo = useCallback(
    (id: string) => {
      const node = getNode(id);
      if (!node) return;
      const w = node.measured?.width ?? node.width ?? 240;
      const h = node.measured?.height ?? node.height ?? 120;
      setCenter(node.position.x + w / 2, node.position.y + h / 2, {
        zoom: 1.15,
        duration: 500,
      });
    },
    [getNode, setCenter],
  );

  if (steps.length === 0) return null;

  return (
    <div className="pointer-events-auto flex max-w-[78vw] items-center gap-1 overflow-x-auto rounded-full border border-white/50 bg-white/55 px-1.5 py-1 shadow-sm ring-1 ring-black/5 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {steps.map((s, i) => {
        const theme = NODE_THEME[s.type as NodeKind];
        const accent = theme?.accent ?? "#94a3b8";
        const isActive = s.id === activeId;
        const isDone = completed.has(s.id);
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => flyTo(s.id)}
            title={`Go to ${s.label}`}
            className={`group flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium transition ${
              isActive
                ? "bg-n8n-coral/15 text-n8n-coral ring-1 ring-n8n-coral/40"
                : "text-gray-600 hover:bg-white/80 hover:text-gray-900"
            }`}
          >
            {isActive ? (
              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-n8n-coral" />
            ) : isDone ? (
              <Check className="h-3 w-3 shrink-0 text-emerald-500" />
            ) : (
              <span
                className="h-2 w-2 shrink-0 rounded-full ring-2 ring-white/70"
                style={{ backgroundColor: accent }}
              />
            )}
            <span className="max-w-[7.5rem] truncate">{s.label}</span>
            {i < steps.length - 1 && (
              <span className="ml-0.5 text-gray-300 group-hover:text-gray-400">·</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
