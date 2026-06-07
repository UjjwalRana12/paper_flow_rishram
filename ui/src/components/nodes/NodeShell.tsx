import { Handle, NodeToolbar, Position, useReactFlow } from "@xyflow/react";
import type { LucideIcon } from "lucide-react";
import { CheckCircle2, ImageIcon, Loader2, Trash2 } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import type { ExecutionStatus, NodeKind } from "../../types/flow";
import { NODE_THEME } from "./nodeStyles";

interface NodeShellProps {
  nodeId: string;
  kind: NodeKind;
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  selected?: boolean;
  children?: ReactNode;
  headerRight?: ReactNode;
  wide?: boolean;
  /** Inline rename — updates node label in header */
  editableTitle?: boolean;
  onTitleChange?: (value: string) => void;
  /** Show image/figure toggle in toolbar */
  showFigureToggle?: boolean;
  includeFigure?: boolean;
  onFigureToggle?: (value: boolean) => void;
  executionStatus?: ExecutionStatus;
  /** Pulse border when validation failed (e.g. empty topic) */
  highlight?: boolean;
}

export default function NodeShell({
  nodeId,
  kind,
  icon: Icon,
  title,
  subtitle,
  selected,
  children,
  headerRight,
  wide,
  editableTitle,
  onTitleChange,
  showFigureToggle,
  includeFigure,
  onFigureToggle,
  executionStatus = "idle",
  highlight = false,
}: NodeShellProps) {
  const theme = NODE_THEME[kind];
  const { deleteElements } = useReactFlow();

  const handleDelete = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    deleteElements({ nodes: [{ id: nodeId }] });
  };

  const stopCanvasKeys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
  };

  return (
    <>
      <NodeToolbar isVisible={!!selected} position={Position.Top} offset={10} align="center">
        <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-1 shadow-n8n-hover">
          {showFigureToggle && onFigureToggle && (
            <button
              type="button"
              title="Toggle AI figure for this node"
              onClick={(e) => {
                e.stopPropagation();
                onFigureToggle(!includeFigure);
              }}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                includeFigure
                  ? "bg-pink-100 text-pink-700 ring-1 ring-pink-300"
                  : "text-gray-500 hover:bg-gray-100"
              }`}
            >
              <ImageIcon className="h-3 w-3" />
              {includeFigure ? "Figure ✓" : "Figure"}
            </button>
          )}
          <button
            type="button"
            title="Delete node (or press Delete when not typing)"
            onClick={handleDelete}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold text-red-600 transition hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      </NodeToolbar>

      <div
        className={`n8n-node group ${wide ? "min-w-[300px] max-w-[340px]" : "min-w-[220px]"} ${
          executionStatus === "running"
            ? "n8n-node-running ring-2 ring-n8n-coral/50"
            : executionStatus === "done"
              ? "n8n-node-done"
              : highlight
                ? "n8n-node-highlight ring-2 ring-amber-400 shadow-n8n-selected"
                : selected
                  ? `ring-2 ${theme.accentRing} shadow-n8n-selected`
                  : "shadow-n8n hover:shadow-n8n-hover"
        }`}
        style={{ "--node-accent": theme.accent } as CSSProperties}
      >
        <div
          className="h-1 rounded-t-xl transition-colors"
          style={{
            backgroundColor:
              executionStatus === "running"
                ? "#ff6d5a"
                : executionStatus === "done"
                  ? "#10b981"
                  : theme.accent,
          }}
        />

        <div className="px-3.5 pb-3.5 pt-3">
          <div className="mb-2.5 flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-sm"
                style={{ backgroundColor: theme.accentLight, color: theme.accent }}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
              </span>
              <div className="min-w-0 flex-1">
                {editableTitle && onTitleChange ? (
                  <input
                    className="nodrag nopan nowheel w-full rounded border border-transparent bg-transparent px-0 text-[13px] font-semibold text-gray-800 outline-none transition hover:border-gray-200 focus:border-indigo-300 focus:bg-white focus:px-1.5 focus:py-0.5"
                    value={title}
                    placeholder="Node name…"
                    onChange={(e) => onTitleChange(e.target.value)}
                    onKeyDown={stopCanvasKeys}
                    onPointerDown={(e) => e.stopPropagation()}
                  />
                ) : (
                  <p className="truncate text-[13px] font-semibold leading-tight text-gray-800">{title}</p>
                )}
                {subtitle && (
                  <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-gray-400">{subtitle}</p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {executionStatus === "running" && (
                <span className="exec-badge-running flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[9px] font-bold uppercase text-n8n-coral">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Running
                </span>
              )}
              {executionStatus === "done" && (
                <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Done
                </span>
              )}
              {headerRight}
            </div>
          </div>
          {children && <div className="space-y-2">{children}</div>}
        </div>

        <Handle
          type="target"
          position={Position.Left}
          id="in"
          className="n8n-handle !-left-[5px]"
          style={{ borderColor: theme.accent }}
          isConnectable
        />
        <Handle
          type="source"
          position={Position.Right}
          id="out"
          className="n8n-handle !-right-[5px]"
          style={{ borderColor: theme.accent }}
          isConnectable
        />
      </div>
    </>
  );
}
