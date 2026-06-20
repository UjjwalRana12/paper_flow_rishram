import { CheckCircle2, Download, Eye, FileText, Highlighter, ImageIcon, Loader2, Pencil, Printer, Shield, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  exportPaper,
  fetchJob,
  fetchPaperAudit,
  fetchPaperPreviewHtml,
  fetchPapers,
  fetchPrintTemplates,
  fixFlaggedSections,
  signedUrl,
  subscribeJobEvents,
  type PaperAuditReport,
  type PaperSummary,
  type PrintTemplateMeta,
  type ReeditMode,
} from "../api/client";
import type { LastReedit, ReeditLimitInfo, ReeditProgress } from "../types/flow";
import SectionCompare from "./SectionCompare";
import SubmissionAuditPanel from "./SubmissionAuditPanel";
import SubmissionChecklistModal from "./SubmissionChecklistModal";

interface SectionTitle {
  node_id: string;
  section_id: string;
  title: string;
  has_content: boolean;
}

interface PaperExportModalProps {
  initialPaperId?: string;
  jobId?: string | null;
  reeditProgress?: ReeditProgress | null;
  lastReedit?: LastReedit | null;
  previewRevision?: number;
  onReeditSection?: (nodeId: string, mode?: ReeditMode) => void;
  onDismissCompare?: () => void;
  onFixComplete?: () => void;
  onClose: () => void;
}

export default function PaperExportModal({
  initialPaperId,
  jobId,
  reeditProgress,
  lastReedit,
  previewRevision = 1,
  onReeditSection,
  onDismissCompare,
  onFixComplete,
  onClose,
}: PaperExportModalProps) {
  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [templates, setTemplates] = useState<PrintTemplateMeta[]>([]);
  const [sections, setSections] = useState<SectionTitle[]>([]);
  const [revision, setRevision] = useState(1);
  const [paperId, setPaperId] = useState<string | null>(initialPaperId ?? jobId ?? null);
  const [templateId, setTemplateId] = useState("classic");
  const [exporting, setExporting] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [reeditLimits, setReeditLimits] = useState<Record<string, ReeditLimitInfo>>({});
  const [audit, setAudit] = useState<PaperAuditReport | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [fixingFlagged, setFixingFlagged] = useState(false);
  const [showHighlights, setShowHighlights] = useState(true);
  const [showChecklist, setShowChecklist] = useState(false);
  const [previewLayout, setPreviewLayout] = useState<"spread" | "single">("spread");

  const reeditActive = Boolean(reeditProgress?.active);
  const busy = reeditActive || fixingFlagged;

  const loadJobMeta = useCallback(async (pid: string) => {
    try {
      const j = await fetchJob(pid);
      setSections(j.section_titles ?? j.result?.section_titles ?? []);
      setRevision(j.revision ?? j.result?.revision ?? 1);
      setReeditLimits(j.reedit_limits ?? {});
    } catch {
      setSections([]);
      setReeditLimits({});
    }
  }, []);

  const refreshPapers = useCallback(async () => {
    const p = await fetchPapers();
    setPapers(p);
    return p;
  }, []);

  const loadAudit = useCallback(async (pid: string) => {
    setAuditLoading(true);
    try {
      const report = await fetchPaperAudit(pid);
      setAudit(report);
    } catch {
      setAudit(null);
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.all([refreshPapers(), fetchPrintTemplates()]).then(([p, t]) => {
      setTemplates(t);
      if (t.length) setTemplateId(t[0].id);
      const pickId = initialPaperId ?? jobId ?? (p[0]?.job_id ?? p[0]?.id);
      if (pickId) {
        setPaperId(pickId);
        loadJobMeta(pickId);
        loadAudit(pickId);
      }
    });
  }, [initialPaperId, jobId, loadJobMeta, loadAudit, refreshPapers]);

  useEffect(() => {
    if (previewRevision > revision) {
      setRevision(previewRevision);
      setPreviewNonce((n) => n + 1);
      setPdfUrl(null);
      const pid = paperId ?? jobId ?? initialPaperId;
      if (pid) {
        loadJobMeta(pid);
        loadAudit(pid);
        refreshPapers();
      }
    }
  }, [previewRevision, revision, paperId, jobId, initialPaperId, loadJobMeta, loadAudit, refreshPapers]);

  const selectedPaper = papers.find((p) => (p.job_id ?? p.id) === paperId) ?? papers[0];
  const selectedTemplate = templates.find((t) => t.id === templateId) ?? templates[0];
  const activeId = paperId ?? selectedPaper?.job_id ?? selectedPaper?.id ?? "";

  const sectionNodeById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of sections) {
      if (s.section_id && s.node_id) map[s.section_id] = s.node_id;
    }
    return map;
  }, [sections]);

  useEffect(() => {
    if (activeId) loadAudit(activeId);
  }, [activeId, revision, previewRevision, loadAudit]);

  useEffect(() => {
    if (!activeId) {
      setPreviewUrl("");
      setPreviewHtml("");
      setPreviewError(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    fetchPaperPreviewHtml(activeId, templateId, {
      useJob: true,
      highlights: showHighlights,
      layout: previewLayout,
    })
      .then((html) => {
        if (cancelled) return;
        setPreviewHtml(html);
        setPreviewUrl("");
      })
      .catch(async (err) => {
        if (cancelled) return;
        try {
          const html = await fetchPaperPreviewHtml(activeId, templateId, {
            useJob: false,
            highlights: showHighlights,
            layout: previewLayout,
          });
          if (cancelled) return;
          setPreviewHtml(html);
          setPreviewUrl("");
          setPreviewError(null);
        } catch {
          if (cancelled) return;
          setPreviewHtml("");
          setPreviewUrl("");
          setPreviewError(err instanceof Error ? err.message : "Preview unavailable");
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, templateId, revision, previewNonce, showHighlights, previewLayout]);

  const runFixFlagged = useCallback(async () => {
    if (!activeId || busy) return;
    setFixingFlagged(true);
    setShowChecklist(false);
    try {
      const fixJobId = await fixFlaggedSections(activeId);
      await new Promise<void>((resolve, reject) => {
        subscribeJobEvents(
          fixJobId,
          () => {},
          () => {
            fetchJob(activeId)
              .then(() => {
                setRevision((r) => r + 1);
                setPreviewNonce((n) => n + 1);
                setPdfUrl(null);
                loadJobMeta(activeId);
                loadAudit(activeId);
                refreshPapers();
                onFixComplete?.();
                resolve();
              })
              .catch(reject);
          },
        );
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Fix failed");
    } finally {
      setFixingFlagged(false);
    }
  }, [activeId, busy, loadAudit, loadJobMeta, onFixComplete, refreshPapers]);

  const handleFixSection = useCallback(
    (sectionId: string, nodeId?: string) => {
      const nid = nodeId ?? sectionNodeById[sectionId];
      if (nid) onReeditSection?.(nid, "deai");
    },
    [onReeditSection, sectionNodeById],
  );

  const doPrint = useCallback(async () => {
    if (!activeId || busy) return;
    setShowChecklist(false);
    setExporting(true);
    try {
      const res = await exportPaper(activeId, templateId);
      const signed = await signedUrl(res.download);
      setPdfUrl(signed);
      window.open(signed, "_blank");
    } finally {
      setExporting(false);
    }
  }, [activeId, templateId, busy]);

  const handlePrint = useCallback(() => {
    if (!activeId || busy) return;
    if (!audit?.checklist?.length) {
      void doPrint();
      return;
    }
    const blocking = audit.checklist.filter((c) => c.id !== "turnitin_settings");
    const allPass = blocking.every((c) => c.passed);
    if (allPass) {
      void doPrint();
    } else {
      setShowChecklist(true);
    }
  }, [activeId, audit, busy, doPrint]);

  const reeditNodeId = reeditProgress?.nodeId;
  const reeditMode = reeditProgress?.mode;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-2 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="panel flex h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-2xl border shadow-2xl sm:h-[92vh] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-gray-800">Review & print your paper</h2>
            <p className="text-xs text-gray-500">
              Preview the result · re-edit any section · then choose a print layout
              {revision > 1 && (
                <span className="ml-2 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                  Revision {revision}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={reeditActive}
            className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Controls scroll in a capped area so the preview below always keeps real height */}
        <div className="flex max-h-[42vh] shrink-0 flex-col overflow-y-auto">
        {selectedPaper && (
          <div className="flex flex-wrap items-center gap-3 border-b border-emerald-100 bg-emerald-50/40 px-5 py-2.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Quality review complete
            </span>
            <span className="text-[10px] text-gray-500">
              {selectedPaper.section_count} sections · {selectedPaper.word_count.toLocaleString()} words
            </span>
            {selectedPaper.turnitin_ready ? (
              <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold text-emerald-700">
                <Shield className="h-2.5 w-2.5" /> Turnitin-ready
              </span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-semibold text-amber-800">
                Review audit before submit
              </span>
            )}
            {audit && (
              <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${audit.score >= 85 ? "bg-emerald-100 text-emerald-700" : audit.score >= 65 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"}`}>
                Audit score {audit.score}
              </span>
            )}
            {selectedPaper.elapsed != null && selectedPaper.elapsed > 0 && (
              <span className="text-[10px] text-gray-400">
                Generated in {Math.round(selectedPaper.elapsed / 60)}m {Math.round(selectedPaper.elapsed % 60)}s
              </span>
            )}
          </div>
        )}

        <SubmissionAuditPanel
          audit={audit}
          loading={auditLoading}
          fixing={fixingFlagged}
          onRefresh={() => activeId && loadAudit(activeId)}
          onFixAll={() => void runFixFlagged()}
          onFixSection={handleFixSection}
          sectionNodeById={sectionNodeById}
        />

        <div className="border-b border-gray-100 bg-gray-50/60 px-4 py-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gray-400">
            1 · Which paper?
          </p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {papers.map((p) => {
              const pid = p.job_id ?? p.id;
              const active = pid === activeId;
              return (
                <button
                  key={pid}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setPaperId(pid);
                    setPdfUrl(null);
                    loadJobMeta(pid);
                    loadAudit(pid);
                  }}
                  className={`flex min-w-[200px] max-w-[240px] shrink-0 flex-col rounded-xl border p-3 text-left transition disabled:opacity-50 ${
                    active
                      ? "border-indigo-400 bg-white shadow-md ring-2 ring-indigo-200"
                      : "border-gray-200 bg-white hover:border-gray-300"
                  }`}
                >
                  <div className="mb-2 flex items-start gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50">
                      <FileText className="h-4 w-4 text-indigo-600" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[11px] font-bold leading-snug text-gray-800">{p.title}</p>
                      {p.domain && (
                        <p className="mt-0.5 text-[9px] font-medium uppercase text-gray-400">{p.domain}</p>
                      )}
                    </div>
                  </div>
                  <p className="line-clamp-2 text-[10px] leading-snug text-gray-500">{p.excerpt || "—"}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] text-gray-600">
                      {p.section_count} sections
                    </span>
                    {p.turnitin_ready && (
                      <span className="flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] text-emerald-700">
                        <Shield className="h-2.5 w-2.5" /> Ready
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {sections.length > 0 && (
          <div className="border-b border-gray-100 bg-indigo-50/30 px-4 py-3">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
              2 · Refine a section (optional)
            </p>
            <p className="mb-3 text-[10px] text-gray-500">
              Edit a section's brief or figure prompt on the canvas first, then choose an action — only that section is reprocessed.
            </p>
            <div className="space-y-1.5">
              {sections.map((s) => {
                const isEditing = busy && reeditActive && reeditNodeId === s.node_id;
                const modeBusy = (m: ReeditMode) => isEditing && reeditMode === m;
                const lim = reeditLimits[s.node_id];
                const blocked = Boolean(lim && (!lim.allowed || lim.retry_after_seconds > 0));
                const actionBtn = (
                  mode: ReeditMode,
                  label: string,
                  Icon: typeof Pencil,
                  tone: string,
                  tip: string,
                ) => (
                  <button
                    type="button"
                    title={
                      blocked && lim?.retry_after_seconds
                        ? `Wait ${lim.retry_after_seconds}s`
                        : blocked && lim?.remaining <= 0
                          ? "Daily re-edit limit reached for this section"
                          : tip
                    }
                    disabled={!onReeditSection || busy || blocked}
                    onClick={() => onReeditSection?.(s.node_id, mode)}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${tone}`}
                  >
                    {modeBusy(mode) ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />}
                    {label}
                  </button>
                );
                return (
                  <div
                    key={s.node_id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-indigo-100 bg-white px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <span className="block truncate text-[11px] font-semibold text-gray-700">{s.title}</span>
                      {lim && (lim.retry_after_seconds > 0 || lim.remaining <= 0) ? (
                        <span className="text-[9px] font-medium text-amber-700">
                          {lim.retry_after_seconds > 0
                            ? `Wait ${lim.retry_after_seconds}s`
                            : "Limit reached"}
                        </span>
                      ) : lim ? (
                        <span className="text-[9px] text-gray-400">{lim.remaining}/{lim.max} re-edits left</span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {actionBtn("rewrite", "Re-edit", Pencil, "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100", "Rephrase this section from its brief")}
                      {actionBtn("deai", "Remove AI", Sparkles, "border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100", "Remove AI-sounding wording (advanced humanizer)")}
                      {actionBtn("figure", "Image", ImageIcon, "border-pink-200 bg-pink-50 text-pink-600 hover:bg-pink-100", "Generate an image from this section's figure prompt")}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {lastReedit && !busy && (
          <SectionCompare compare={lastReedit} onDismiss={onDismissCompare} />
        )}

        <div className="border-b border-gray-100 px-4 py-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gray-400">
            {sections.length > 0 ? "3" : "2"} · Which print layout?
          </p>
          <div className="grid grid-cols-4 gap-2">
            {templates.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={busy}
                onClick={() => {
                  setTemplateId(t.id);
                  setPdfUrl(null);
                }}
                className={`rounded-xl border p-2.5 text-left transition disabled:opacity-50 ${
                  templateId === t.id
                    ? "border-indigo-300 bg-white shadow-sm ring-2 ring-indigo-200"
                    : "border-gray-200 bg-white hover:border-gray-300"
                }`}
              >
                <div className="mb-1.5 h-1 w-full rounded-full" style={{ backgroundColor: t.preview_color }} />
                <p className="text-[11px] font-bold text-gray-800">{t.name}</p>
                <p className="mt-0.5 line-clamp-2 text-[9px] text-gray-500">{t.description}</p>
              </button>
            ))}
          </div>
        </div>
        </div>

        <div className="relative min-h-0 flex-1 bg-gray-100">
          {activeId && (
            <div className="absolute left-3 top-3 z-10 flex gap-1 rounded-lg border border-gray-200 bg-white p-0.5 shadow-sm">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPreviewLayout("spread");
                  setPreviewNonce((n) => n + 1);
                }}
                className={`rounded-md px-2.5 py-1 text-[10px] font-semibold ${
                  previewLayout === "spread"
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-gray-500 hover:bg-gray-50"
                }`}
              >
                Split page
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPreviewLayout("single");
                  setPreviewNonce((n) => n + 1);
                }}
                className={`rounded-md px-2.5 py-1 text-[10px] font-semibold ${
                  previewLayout === "single"
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-gray-500 hover:bg-gray-50"
                }`}
              >
                Full page
              </button>
            </div>
          )}
          {activeId && audit && (audit.highlights.length > 0 || audit.severe_highlights.length > 0) && (
            <div className="absolute right-3 top-3 z-10">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowHighlights((v) => !v);
                  setPreviewNonce((n) => n + 1);
                }}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold shadow-sm disabled:opacity-50 ${
                  showHighlights
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-gray-200 bg-white text-gray-600"
                }`}
              >
                <Highlighter className="h-3.5 w-3.5" />
                {showHighlights ? "Highlights on" : "Show highlights"}
              </button>
            </div>
          )}
          {activeId ? (
            previewLoading ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
                Loading preview…
              </div>
            ) : previewError ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                <p className="text-sm font-semibold text-red-600">Preview unavailable</p>
                <p className="text-xs text-gray-500">{previewError}</p>
                <button
                  type="button"
                  onClick={() => setPreviewNonce((n) => n + 1)}
                  className="mt-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Retry preview
                </button>
              </div>
            ) : previewHtml ? (
              <iframe
                key={`${activeId}-${templateId}-${revision}-${previewNonce}`}
                title="Paper preview"
                srcDoc={previewHtml}
                className="h-full w-full border-0 bg-white"
                sandbox="allow-same-origin"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-400">
                No preview content yet — finish a paper run first.
              </div>
            )
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-gray-400">Select a paper above</div>
          )}

          {busy && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/85 backdrop-blur-[2px]">
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-n8n-coral" />
              <p className="text-sm font-bold text-gray-800">
                {fixingFlagged
                  ? "Fixing flagged sections…"
                  : `Re-editing ${reeditProgress?.sectionTitle ?? "section"}…`}
              </p>
              <p className="mt-1 max-w-sm text-center text-xs text-gray-500">
                {fixingFlagged
                  ? "Polishing sections that failed the pre-submission audit"
                  : reeditProgress?.message ?? "Rewriting section and refreshing preview"}
              </p>
              <p className="mt-3 text-[10px] text-gray-400">
                Preview updates automatically when finished
              </p>
            </div>
          )}

          <SubmissionChecklistModal
            open={showChecklist}
            checklist={audit?.checklist ?? []}
            fixing={fixingFlagged}
            onClose={() => setShowChecklist(false)}
            onFixAll={() => void runFixFlagged()}
            onPrintAnyway={() => void doPrint()}
          />
        </div>

        <div className="flex items-center justify-between border-t border-gray-100 bg-white px-5 py-3">
          <div className="min-w-0">
            {selectedPaper && selectedTemplate && (
              <p className="truncate text-xs text-gray-600">
                Go with <strong className="text-indigo-700">{selectedTemplate.name}</strong> for{" "}
                <strong className="text-gray-800">{selectedPaper.title}</strong>
              </p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            {(previewHtml || previewUrl) && !busy && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const html =
                      previewHtml || (await fetchPaperPreviewHtml(activeId, templateId));
                    const blob = new Blob([html], { type: "text/html" });
                    window.open(URL.createObjectURL(blob), "_blank", "noopener,noreferrer");
                  } catch {
                    /* ignore */
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Eye className="h-3.5 w-3.5" /> Full preview
              </button>
            )}
            <button
              type="button"
              disabled={exporting || !activeId || busy}
              onClick={handlePrint}
              className="btn-n8n flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              {exporting ? "Preparing PDF…" : "Print this paper"}
            </button>
            {pdfUrl && !busy && (
              <a
                href={pdfUrl}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700"
              >
                <Download className="h-3.5 w-3.5" /> Download
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
