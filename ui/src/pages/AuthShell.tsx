import type { ReactNode } from "react";
import { Workflow } from "lucide-react";

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="panel w-full max-w-md rounded-2xl border p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-n8n-coral to-orange-400">
            <Workflow className="h-5 w-5 text-white" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-gray-800">{title}</h1>
            <p className="text-xs text-gray-500">{subtitle}</p>
          </div>
        </div>
        {children}
        {footer && <div className="mt-6 border-t border-gray-100 pt-4 text-center text-xs">{footer}</div>}
      </div>
    </div>
  );
}
