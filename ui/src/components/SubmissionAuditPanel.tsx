import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Loader2, RefreshCw, Shield, Wrench } from "lucide-react";
import { useState } from "react";
import type { PaperAuditReport, SectionAudit } from "../api/client";

interface SubmissionAuditPanelProps {
  audit: PaperAuditReport | null;
  loading: boolean;
  fixing: boolean;
  onRefresh: () => void;
  onFixAll: () => void;
  onFixSection?: (sectionId: string, nodeId?: string) => void;
  sectionNodeById?: Record<string, string>;
}

function scoreTone(score: number): string {
  if (score >= 85) return "text-emerald-700 bg-emerald-50 border-emerald-200";
  if (score >= 65) return "text-amber-800 bg-amber-50 border-amber-200";
  return "text-red-700 bg-red-50 border-red-200";
}

function SectionRow({
  section,
  nodeId,
  onFixSection,
  fixing,
}: {
  section: SectionAudit;
  nodeId?: string;
  onFixSection?: (sectionId: string, nodeId?: string) => void;
  fixing: boolean;
}) {
  const [open, setOpen] = useState(!section.passed);

  return (
    <div className={`rounded-lg border ${section.passed ? "border-gray-200 bg-white" : "border-amber-200 bg-amber-50/40"}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {section.passed ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
        )}
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-gray-800">{section.title}</span>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${scoreTone(section.score)}`}>
          {section.score}
        </span>
        {open ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
      </button>
      {open && (
        <div className="border-t border-gray-100 px-3 pb-2 pt-1">
          {section.issues.length === 0 ? (
            <p className="text-[10px] text-emerald-700">No issues detected.</p>
          ) : (
            <ul className="space-y-1">
              {section.issues.map((issue) => (
                <li key={issue} className="text-[10px] leading-snug text-gray-600">
                  • {issue}
                </li>
              ))}
            </ul>
          )}
          {!section.passed && onFixSection && (
            <button
              type="button"
              disabled={fixing}
              onClick={() => onFixSection(section.id, nodeId)}
              className="mt-2 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
            >
              Remove AI on this section
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function SubmissionAuditPanel({
  audit,
  loading,
  fixing,
  onRefresh,
  onFixAll,
  onFixSection,
  sectionNodeById = {},
}: SubmissionAuditPanelProps) {
  const failingCount = audit
    ? audit.sections.filter((s) => !s.passed).length + (audit.abstract && !audit.abstract.passed ? 1 : 0)
    : 0;

  return (
    <div className="border-b border-gray-100 bg-slate-50/80 px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
            Pre-submission audit
          </p>
          <p className="text-[10px] text-gray-500">
            Similarity & AI-detector guards · highlights appear in preview when enabled
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || fixing}
            className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-[10px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
            Refresh
          </button>
          {audit && failingCount > 0 && (
            <button
              type="button"
              onClick={onFixAll}
              disabled={fixing}
              className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {fixing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wrench className="h-3 w-3" />}
              Fix all flagged ({failingCount})
            </button>
          )}
        </div>
      </div>

      {loading && !audit && (
        <div className="flex items-center gap-2 py-4 text-xs text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Running audit…
        </div>
      )}

      {!loading && !audit && (
        <p className="text-[10px] text-gray-500">Audit unavailable — saved state missing for this run.</p>
      )}

      {audit && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2.5">
            <div className={`flex h-12 w-12 items-center justify-center rounded-full border-2 text-sm font-black ${scoreTone(audit.score)}`}>
              {audit.score}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-gray-800">
                {audit.ready ? "All guards passed" : `${failingCount} section(s) need attention`}
              </p>
              <p className="text-[10px] text-gray-500">
                {audit.passed_sections}/{audit.section_count} sections clean
                {audit.turnitin_ready && (
                  <span className="ml-2 inline-flex items-center gap-0.5 text-emerald-700">
                    <Shield className="h-2.5 w-2.5" /> Turnitin-ready
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {audit.sections.map((s) => (
              <SectionRow
                key={s.id}
                section={s}
                nodeId={sectionNodeById[s.id]}
                onFixSection={onFixSection}
                fixing={fixing}
              />
            ))}
            {audit.abstract && (
              <SectionRow
                section={audit.abstract}
                fixing={fixing}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
