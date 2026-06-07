import { ArrowRight, BookOpen, Pencil, Printer, X } from "lucide-react";
import { useState } from "react";

const STORAGE_KEY = "paper-flow-guide-dismissed";

interface WelcomeGuideProps {
  topicEmpty: boolean;
  onLoadLinear: () => void;
}

export default function WelcomeGuide({ topicEmpty, onLoadLinear }: WelcomeGuideProps) {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(STORAGE_KEY) === "1");

  if (dismissed || !topicEmpty) return null;

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, "1");
    setDismissed(true);
  };

  const steps = [
    { icon: Pencil, text: "Enter topic + author names/emails in the first node" },
    { icon: BookOpen, text: "Pick a quality workflow or use Simple Linear" },
    { icon: ArrowRight, text: "Execute — quality review takes time, that’s expected" },
    { icon: Printer, text: "Preview, re-edit sections, then choose a print layout" },
  ];

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-start justify-center px-4 pt-16 sm:pt-24">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-indigo-100 bg-white/95 p-4 shadow-xl backdrop-blur-sm sm:p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-gray-800">Welcome to Paper Flow</h3>
            <p className="mt-0.5 text-[11px] text-gray-500">
              Quality-first research papers — thorough review, no shortcuts.
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mb-4 space-y-2">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-2.5 text-[11px] text-gray-600">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <s.icon className="h-3.5 w-3.5" />
              </span>
              <span>
                <span className="font-semibold text-gray-400">{i + 1}. </span>
                {s.text}
              </span>
            </li>
          ))}
        </ol>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              onLoadLinear();
              dismiss();
            }}
            className="btn-n8n flex-1 rounded-lg py-2 text-xs"
          >
            Start with Simple Linear
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
