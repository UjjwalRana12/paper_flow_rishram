import { ArrowLeftRight, ChevronDown, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";
import type { LastReedit } from "../types/flow";

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function splitLines(text: string): string[] {
  return text.replace(/\r\n/g, "\n").split("\n");
}

interface SectionCompareProps {
  compare: LastReedit;
  onDismiss?: () => void;
}

export default function SectionCompare({ compare, onDismiss }: SectionCompareProps) {
  const [expanded, setExpanded] = useState(true);
  const [view, setView] = useState<"split" | "before" | "after">("split");

  const beforeWords = wordCount(compare.before);
  const afterWords = wordCount(compare.after);
  const changed = compare.before.trim() !== compare.after.trim();

  const lineDiff = useMemo(() => {
    const before = splitLines(compare.before);
    const after = splitLines(compare.after);
    const max = Math.max(before.length, after.length);
    const rows: Array<{ before: string; after: string; changed: boolean }> = [];
    for (let i = 0; i < max; i += 1) {
      const b = before[i] ?? "";
      const a = after[i] ?? "";
      rows.push({ before: b, after: a, changed: b !== a });
    }
    return rows;
  }, [compare.before, compare.after]);

  return (
    <div className="border-b border-indigo-100 bg-indigo-50/50 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
        >
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-100">
            <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-bold text-indigo-900">
              {changed ? "Section updated" : "Section unchanged"} · {compare.title}
            </span>
            <span className="mt-0.5 block text-[10px] text-indigo-700/80">
              Revision {compare.revision} · {beforeWords} → {afterWords} words
              {changed ? " · review before/after below" : ""}
            </span>
          </span>
          {expanded ? (
            <ChevronUp className="mt-1 h-4 w-4 shrink-0 text-indigo-400" />
          ) : (
            <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-indigo-400" />
          )}
        </button>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-100"
          >
            Dismiss
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-3">
          <div className="mb-2 flex gap-1">
            {(["split", "before", "after"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setView(mode)}
                className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold capitalize ${
                  view === mode
                    ? "bg-indigo-600 text-white"
                    : "bg-white text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                }`}
              >
                {mode === "split" ? "Side by side" : mode}
              </button>
            ))}
          </div>

          {view === "split" ? (
            <div className="grid max-h-56 grid-cols-2 gap-2 overflow-hidden rounded-xl border border-indigo-200 bg-white">
              <div className="flex min-h-0 flex-col border-r border-indigo-100">
                <p className="border-b border-indigo-100 bg-gray-50 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider text-gray-500">
                  Before
                </p>
                <div className="max-h-48 overflow-y-auto p-3 font-mono text-[10px] leading-relaxed text-gray-700">
                  {lineDiff.map((row, i) => (
                    <div
                      key={`b-${i}`}
                      className={row.changed ? "rounded bg-rose-50 text-rose-900" : ""}
                    >
                      {row.before || "\u00a0"}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex min-h-0 flex-col">
                <p className="border-b border-indigo-100 bg-gray-50 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider text-gray-500">
                  After
                </p>
                <div className="max-h-48 overflow-y-auto p-3 font-mono text-[10px] leading-relaxed text-gray-700">
                  {lineDiff.map((row, i) => (
                    <div
                      key={`a-${i}`}
                      className={row.changed ? "rounded bg-emerald-50 text-emerald-900" : ""}
                    >
                      {row.after || "\u00a0"}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded-xl border border-indigo-200 bg-white p-3 font-mono text-[10px] leading-relaxed text-gray-700">
              {(view === "before" ? compare.before : compare.after) || "—"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
