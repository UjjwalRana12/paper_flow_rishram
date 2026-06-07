import { AlertTriangle, CheckCircle2, Printer, Wrench, X } from "lucide-react";
import type { ChecklistItem } from "../api/client";

interface SubmissionChecklistModalProps {
  open: boolean;
  checklist: ChecklistItem[];
  fixing: boolean;
  onClose: () => void;
  onFixAll: () => void;
  onPrintAnyway: () => void;
}

export default function SubmissionChecklistModal({
  open,
  checklist,
  fixing,
  onClose,
  onFixAll,
  onPrintAnyway,
}: SubmissionChecklistModalProps) {
  if (!open) return null;

  const blocking = checklist.filter((c) => c.id !== "turnitin_settings");
  const allBlockingPass = blocking.every((c) => c.passed);
  const failingCount = blocking.filter((c) => !c.passed).length;

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-gray-900">Submission checklist</h3>
            <p className="mt-1 text-xs text-gray-500">
              Review before uploading to Turnitin or printing.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="mb-4 space-y-2">
          {checklist.map((item) => (
            <li
              key={item.id}
              className={`flex gap-2 rounded-lg border px-3 py-2 ${
                item.passed ? "border-emerald-100 bg-emerald-50/50" : "border-amber-100 bg-amber-50/50"
              }`}
            >
              {item.passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-gray-800">{item.label}</p>
                <p className="text-[10px] leading-snug text-gray-600">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            Go back
          </button>
          {failingCount > 0 && (
            <button
              type="button"
              disabled={fixing}
              onClick={onFixAll}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              <Wrench className="h-3.5 w-3.5" />
              Fix all flagged
            </button>
          )}
          <button
            type="button"
            disabled={fixing}
            onClick={onPrintAnyway}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" />
            {allBlockingPass ? "Print" : "Print anyway"}
          </button>
        </div>
      </div>
    </div>
  );
}
