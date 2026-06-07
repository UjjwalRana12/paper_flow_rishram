import { useReactFlow, type NodeProps } from "@xyflow/react";
import { Mail, Plus, Sparkles, Trash2, User } from "lucide-react";
import { memo, useCallback, useMemo } from "react";
import type { ExecutionStatus, PaperAuthor, TopicNodeData } from "../../types/flow";
import NodeShell from "./NodeShell";

const MAX_AUTHORS = 6;

function normalizeAuthors(raw: PaperAuthor[] | undefined): PaperAuthor[] {
  if (Array.isArray(raw) && raw.length > 0) {
    return raw.slice(0, MAX_AUTHORS).map((a) => ({
      name: a?.name ?? "",
      email: a?.email ?? "",
    }));
  }
  return [{ name: "", email: "" }];
}

function TopicNode({ id, data, selected }: NodeProps) {
  const d = data as TopicNodeData & { executionStatus?: ExecutionStatus; needsTopic?: boolean };
  const { updateNodeData } = useReactFlow();
  const authors = useMemo(() => normalizeAuthors(d.authors), [d.authors]);

  const patch = useCallback(
    (partial: Partial<TopicNodeData>) => updateNodeData(id, partial),
    [id, updateNodeData],
  );

  const patchAuthor = useCallback(
    (index: number, field: keyof PaperAuthor, value: string) => {
      const next = authors.map((a, i) => (i === index ? { ...a, [field]: value } : a));
      patch({ authors: next });
    },
    [authors, patch],
  );

  const addAuthor = useCallback(() => {
    if (authors.length >= MAX_AUTHORS) return;
    patch({ authors: [...authors, { name: "", email: "" }] });
  }, [authors, patch]);

  const removeAuthor = useCallback(
    (index: number) => {
      if (authors.length <= 1) {
        patch({ authors: [{ name: "", email: "" }] });
        return;
      }
      patch({ authors: authors.filter((_, i) => i !== index) });
    },
    [authors, patch],
  );

  return (
    <NodeShell
      nodeId={id}
      kind="topic"
      icon={Sparkles}
      title={d.label || "Research Topic"}
      subtitle={d.needsTopic && !d.topic?.trim() ? "Enter topic to run" : "Topic + authors"}
      selected={selected}
      wide
      highlight={Boolean(d.needsTopic && !d.topic?.trim())}
      executionStatus={d.executionStatus}
      editableTitle
      onTitleChange={(v) => patch({ label: v || "Research Topic" })}
    >
      <div className="space-y-1">
        <label className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
          Research topic
        </label>
        <textarea
          className="nodrag nopan nowheel node-textarea font-medium disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-600"
          placeholder="Type your research topic…"
          value={d.topic ?? ""}
          onChange={(e) => patch({ topic: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          rows={3}
          disabled={Boolean(d.topicLocked)}
          readOnly={Boolean(d.topicLocked)}
        />
        {d.topicLocked ? (
          <p className="text-[9px] font-medium text-indigo-600">
            Topic locked — re-edit section nodes or click Start new paper.
          </p>
        ) : null}
      </div>

      <div className="space-y-2 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
            Authors ({authors.length}/{MAX_AUTHORS})
          </span>
          {authors.length < MAX_AUTHORS && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                addAuthor();
              }}
              className="flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700 shadow-sm ring-1 ring-indigo-200 hover:bg-indigo-50"
            >
              <Plus className="h-3 w-3" />
              Add
            </button>
          )}
        </div>

        <div className="space-y-2">
          {authors.map((author, index) => (
            <div key={index} className="space-y-1.5 rounded-md bg-white/80 p-2 ring-1 ring-indigo-100">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-bold uppercase text-gray-400">
                  Author {index + 1}
                </span>
                {(authors.length > 1 || author.name || author.email) && (
                  <button
                    type="button"
                    title="Remove author"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeAuthor(index);
                    }}
                    className="rounded p-0.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="relative">
                <User className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  className="nodrag nopan nowheel node-input w-full py-1.5 pl-7 text-[11px]"
                  placeholder="Full name"
                  value={author.name}
                  onChange={(e) => patchAuthor(index, "name", e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                />
              </div>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  className="nodrag nopan nowheel node-input w-full py-1.5 pl-7 text-[11px]"
                  placeholder="email@university.edu"
                  value={author.email}
                  onChange={(e) => patchAuthor(index, "email", e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </NodeShell>
  );
}

export default memo(TopicNode);
