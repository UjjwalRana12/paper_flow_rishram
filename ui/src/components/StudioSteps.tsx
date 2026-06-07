import { Eye, Hammer, Play } from "lucide-react";

export type StudioStep = "build" | "run" | "preview";

interface StudioStepsProps {
  active: StudioStep;
  previewReady: boolean;
  onChange: (step: StudioStep) => void;
  compact?: boolean;
}

const STEPS: { id: StudioStep; label: string; icon: typeof Hammer }[] = [
  { id: "build", label: "Build", icon: Hammer },
  { id: "run", label: "Run", icon: Play },
  { id: "preview", label: "Preview", icon: Eye },
];

export default function StudioSteps({ active, previewReady, onChange, compact }: StudioStepsProps) {
  return (
    <nav
      className="flex items-center gap-1 rounded-xl border border-gray-200 bg-gray-50/90 p-1 shadow-sm"
      aria-label="Workflow steps"
    >
      {STEPS.map(({ id, label, icon: Icon }) => {
        const disabled = id === "preview" && !previewReady;
        const isActive = active === id;
        return (
          <button
            key={id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(id)}
            title={disabled ? "Complete a paper run first" : label}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
              isActive
                ? "bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-100"
                : "text-gray-500 hover:bg-white/80 hover:text-gray-700"
            } disabled:cursor-not-allowed disabled:opacity-40`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </nav>
  );
}
