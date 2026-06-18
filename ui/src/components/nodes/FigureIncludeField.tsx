import { ImageIcon } from "lucide-react";
import type { ReactNode } from "react";

interface FigureIncludeFieldProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label?: string;
  hint?: string;
  children?: ReactNode;
}

/** Inline checkbox to enable AI figures — easier to find than the floating toolbar icon. */
export default function FigureIncludeField({
  checked,
  onChange,
  disabled,
  label = "Include AI figure",
  hint = "Generates a diagram or illustration for this section",
  children,
}: FigureIncludeFieldProps) {
  return (
    <div
      className={`rounded-lg border transition ${
        checked ? "border-pink-200 bg-pink-50/50" : "border-gray-200 bg-gray-50/80"
      }`}
    >
      <label
        className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 ${
          disabled ? "cursor-not-allowed opacity-60" : ""
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="nodrag nopan mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-pink-600 focus:ring-pink-400"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-800">
            <ImageIcon className={`h-3.5 w-3.5 ${checked ? "text-pink-600" : "text-gray-400"}`} />
            {label}
          </span>
          {hint ? (
            <span className="mt-0.5 block text-[10px] leading-snug text-gray-500">{hint}</span>
          ) : null}
        </span>
      </label>
      {checked && children ? (
        <div className="space-y-1.5 border-t border-pink-100/80 px-3 pb-3 pt-2">{children}</div>
      ) : null}
    </div>
  );
}
