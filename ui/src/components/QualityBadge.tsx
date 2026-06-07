import { Shield } from "lucide-react";
import type { AppSettings } from "../api/client";

interface QualityBadgeProps {
  settings: AppSettings | null;
}

export default function QualityBadge({ settings }: QualityBadgeProps) {
  if (!settings?.quality_mode) return null;

  return (
    <span
      className="hidden items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[10px] font-semibold text-indigo-700 sm:flex"
      title={`${settings.revision_rounds} revision rounds · ${settings.originality_rounds} uniqueness passes`}
    >
      <Shield className="h-3 w-3" />
      Quality mode
    </span>
  );
}
