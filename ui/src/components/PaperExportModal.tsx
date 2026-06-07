import { CheckCircle2, Download, Eye, FileText, Loader2, Pencil, Printer, Shield, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  exportPaper,
  fetchJob,
  fetchPapers,
  fetchPrintTemplates,
  signedUrl,
  type PaperSummary,
  type PrintTemplateMeta,
} from "../api/client";
import type { LastReedit, ReeditProgress } from "../types/flow";
import SectionCompare from "./SectionCompare";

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
  onReeditSection?: (nodeId: string) => void;
  onDismissCompare?: () => void;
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
  const [previewNonce, setPreviewNonce] = useState(0);

  const reeditActive = Boolean(reeditProgress?.active);

  const loadJobMeta = useCallback(async (pid: string) => {
    try {
      const j = await fetchJob(pid);
      setSections(j.section_titles ?? j.result?.section_titles ?? []);
      setRevision(j.revision ?? j.result?.revision ?? 1);
    } catch {
      setSections([]);
    }
  }, []);

  const refreshPapers = useCallback(async () => {
    const p = await fetchPapers();
    setPapers(p);
    return p;
  }, []);

  useEffect(() => {
    Promise.all([refreshPapers(), fetchPrintTemplates()]).then(([p, t]) => {
      setTemplates(t);
      if (t.length) setTemplateId(t[0].id);
      const pickId = initialPaperId ?? jobId ?? (p[0]?.job_id ?? p[0]?.id);
      if (pickId) {
        setPaperId(pickId);
        loadJobMeta(pickId);
      }
    });
  }, [initialPaperId, jobId, loadJobMeta, refreshPapers]);

  useEffect(() => {
    if (previewRevision > revision) {
      setRevision(previewRevision);
      setPreviewNonce((n) => n + 1);
      setPdfUrl(null);
      const pid = paperId ?? jobId ?? initialPaperId;
      if (pid) {
        loadJobMeta(pid);
        refreshPapers();
      }
    }
  }, [previewRevision, revision, paperId, jobId, initialPaperId, loadJobMeta, refreshPapers]);

  const selectedPaper = papers.find((p) => (p.job_id ?? p.id) === paperId) ?? papers[0];
  const selectedTemplate = templates.find((t) => t.id === templateId) ?? templates[0];
  const activeId = paperId ?? selectedPaper?.job_id ?? selectedPaper?.id ?? "";

  useEffect(() => {
    if (!activeId) {
      setPreviewUrl("");
      return;
    }
    let cancelled = false;
    signedUrl(`/api/papers/${activeId}/preview?template=${templateId}`)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, templateId, revision, previewNonce]);

  const handlePrint = useCallback(async () => {
    if (!activeId || reeditActive) return;
    setExporting(true);
    try {
      const res = await exportPaper(activeId, templateId);
      const signed = await signedUrl(res.download);
      setPdfUrl(signed);
      window.open(signed, "_blank");
    } finally {
      setExporting(false);
    }
  }, [activeId, templateId, reeditActive]);

  const reeditNodeId = reeditProgress?.nodeId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="panel flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border shadow-2xl">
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
                Review citations before submit
              </span>
            )}
            {selectedPaper.elapsed != null && selectedPaper.elapsed > 0 && (
              <span className="text-[10px] text-gray-400">
                Generated in {Math.round(selectedPaper.elapsed / 60)}m {Math.round(selectedPaper.elapsed % 60)}s
              </span>
            )}
          </div>
        )}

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
                  disabled={reeditActive}
                  onClick={() => {
                    setPaperId(pid);
                    setPdfUrl(null);
                    loadJobMeta(pid);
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
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gray-400">
              2 · Re-edit a section (optional)
            </p>
            <p className="mb-2 text-[10px] text-gray-500">
              Change the text in a section node on the canvas first, then click Re-edit — only that section is rewritten.
            </p>
            <div className="flex flex-wrap gap-2">
              {sections.map((s) => {
                const isEditing = reeditActive && reeditNodeId === s.node_id;
                return (
                  <button
                    key={s.node_id}
                    type="button"
                    disabled={!onReeditSection || reeditActive}
                    onClick={() => onReeditSection?.(s.node_id)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                      isEditing
                        ? "border-orange-300 bg-orange-50 text-orange-700"
                        : "border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"
                    }`}
                  >
                    {isEditing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Pencil className="h-3 w-3" />
                    )}
                    {isEditing ? `Editing ${s.title}…` : `Re-edit ${s.title}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {lastReedit && !reeditActive && (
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
                disabled={reeditActive}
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

        <div className="relative min-h-0 flex-1 bg-gray-100">
          {activeId ? (
            <iframe
              key={`${activeId}-${templateId}-${revision}-${previewNonce}`}
              title="Paper preview"
              src={previewUrl}
              className="h-full w-full border-0 bg-white"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-gray-400">Select a paper above</div>
          )}

          {reeditActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/85 backdrop-blur-[2px]">
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-n8n-coral" />
              <p className="text-sm font-bold text-gray-800">
                Re-editing {reeditProgress?.sectionTitle ?? "section"}…
              </p>
              <p className="mt-1 max-w-sm text-center text-xs text-gray-500">
                {reeditProgress?.message ?? "Rewriting section and refreshing preview"}
              </p>
              <p className="mt-3 text-[10px] text-gray-400">
                Preview updates automatically when this section finishes
              </p>
            </div>
          )}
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
            {previewUrl && !reeditActive && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Eye className="h-3.5 w-3.5" /> Full preview
              </a>
            )}
            <button
              type="button"
              disabled={exporting || !activeId || reeditActive}
              onClick={handlePrint}
              className="btn-n8n flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              {exporting ? "Preparing PDF…" : "Print this paper"}
            </button>
            {pdfUrl && !reeditActive && (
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
