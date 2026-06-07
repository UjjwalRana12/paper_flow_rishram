import { Eye, Hammer, Loader2, Play, PanelRight } from "lucide-react";

interface MobileBottomBarProps {
  running: boolean;
  paperCompleted: boolean;
  topicEmpty: boolean;
  showPanel: boolean;
  onBuild: () => void;
  onToggleRun: () => void;
  onExecute: () => void;
  onPreview: () => void;
}

export default function MobileBottomBar({
  running,
  paperCompleted,
  topicEmpty,
  showPanel,
  onBuild,
  onToggleRun,
  onExecute,
  onPreview,
}: MobileBottomBarProps) {
  return (
    <nav className="mobile-bottom-bar fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-gray-200 bg-white/95 px-1 pt-1 backdrop-blur-md lg:hidden">
      <button type="button" onClick={onBuild} className="mobile-bar-btn">
        <Hammer className="h-5 w-5" />
        <span>Build</span>
      </button>
      <button
        type="button"
        onClick={onToggleRun}
        className={`mobile-bar-btn ${showPanel ? "text-indigo-700" : ""}`}
      >
        <PanelRight className="h-5 w-5" />
        <span>Run</span>
      </button>
      <button
        type="button"
        disabled={running || paperCompleted || topicEmpty}
        onClick={onExecute}
        className="mobile-bar-btn text-n8n-coral disabled:opacity-40"
      >
        {running ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" fill="currentColor" />}
        <span>{running ? "Busy" : "Execute"}</span>
      </button>
      <button
        type="button"
        disabled={!paperCompleted}
        onClick={onPreview}
        className="mobile-bar-btn disabled:opacity-40"
      >
        <Eye className="h-5 w-5" />
        <span>Preview</span>
      </button>
    </nav>
  );
}
