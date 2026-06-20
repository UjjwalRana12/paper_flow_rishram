import { Loader2, Play, Sparkles, Tag, Wallet, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { validateReferral, type PricingInfo } from "../api/client";

interface RunConfirmModalProps {
  open: boolean;
  topic: string | null;
  nodeCount: number;
  sectionCount: number;
  estimateLabel?: string;
  pricing: PricingInfo | null;
  walletBalance?: number;
  isAdmin: boolean;
  referralCode: string;
  onReferralCodeChange: (v: string) => void;
  running: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

const inr = (n: number) => `₹${Math.max(0, Math.round(n)).toLocaleString("en-IN")}`;

export default function RunConfirmModal({
  open,
  topic,
  nodeCount,
  sectionCount,
  estimateLabel,
  pricing,
  walletBalance,
  isAdmin,
  referralCode,
  onReferralCodeChange,
  running,
  onConfirm,
  onClose,
}: RunConfirmModalProps) {
  const [applied, setApplied] = useState<PricingInfo | null>(pricing);
  const [code, setCode] = useState(referralCode);
  const [applying, setApplying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  // Keep local pricing in sync when the modal (re)opens or base pricing changes.
  useEffect(() => {
    if (open) {
      setApplied(pricing);
      setCode(referralCode);
      setCodeError(null);
    }
  }, [open, pricing, referralCode]);

  if (!open) return null;

  const list = applied?.list_price_inr ?? applied?.paper_cost_inr ?? 0;
  const effective =
    applied?.effective_cost_inr ?? applied?.sale_price_inr ?? applied?.paper_cost_inr ?? 0;
  const save = applied?.you_save_inr ?? Math.max(0, list - effective);
  const percent =
    applied?.discount_percent ?? (list > 0 ? Math.round((save / list) * 100) : 0);
  const hasDiscount = save > 0;
  const insufficient = !isAdmin && walletBalance != null && walletBalance < effective;

  const applyCode = async () => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setApplying(true);
    setCodeError(null);
    try {
      const next = await validateReferral(trimmed);
      setApplied(next);
      onReferralCodeChange(trimmed);
    } catch {
      setCodeError("That code isn't valid.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-2 backdrop-blur-sm sm:items-center sm:p-4">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />
      <div className="panel relative z-10 flex w-full max-w-md flex-col overflow-hidden rounded-2xl border shadow-n8n-hover">
        <div className="flex items-center justify-between border-b border-gray-100 bg-gradient-to-r from-gray-50 to-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-n8n-coral/10 ring-1 ring-n8n-coral/20">
              <Play className="h-4 w-4 text-n8n-coral" fill="currentColor" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-gray-800">Execute workflow</h3>
              <p className="text-[10px] text-gray-400">Review your run before it starts</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          {topic && (
            <div className="rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Topic</p>
              <p className="mt-0.5 line-clamp-2 text-[13px] font-medium text-gray-800">{topic}</p>
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-gray-500">
            <Zap className="h-3.5 w-3.5 text-n8n-coral" />
            <span>{nodeCount} nodes · {sectionCount} sections</span>
            {estimateLabel && <span className="text-gray-300">·</span>}
            {estimateLabel && <span>{estimateLabel}</span>}
          </div>

          {/* Discount banner */}
          {hasDiscount && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 px-3 py-2.5">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-500" />
              <p className="text-[12px] font-semibold text-emerald-800">
                You save {inr(save)}
                {percent > 0 && <span className="font-bold"> · {percent}% off</span>}
                {applied?.referral_applied && (
                  <span className="font-normal text-emerald-600"> (code {applied.referral_applied})</span>
                )}
              </p>
            </div>
          )}

          {/* Cost */}
          <div className="flex items-end justify-between rounded-xl border border-gray-100 px-3 py-2.5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                Paper cost
              </p>
              {isAdmin ? (
                <p className="mt-0.5 text-[15px] font-bold text-emerald-600">Admin — no charge</p>
              ) : (
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className="text-[18px] font-bold text-gray-900">{inr(effective)}</span>
                  {hasDiscount && (
                    <span className="text-[12px] font-medium text-gray-400 line-through">
                      {inr(list)}
                    </span>
                  )}
                </div>
              )}
            </div>
            {!isAdmin && walletBalance != null && (
              <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                <Wallet className="h-3.5 w-3.5" />
                Balance {inr(walletBalance)}
              </div>
            )}
          </div>

          {/* Referral code */}
          {!isAdmin && (
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold text-gray-500">
                <Tag className="h-3 w-3" />
                Referral / discount code
              </label>
              <div className="flex gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Enter a code"
                  disabled={applying || running}
                  className="nodrag flex-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-[12px] text-gray-700 outline-none focus:border-indigo-300 focus:ring-1 focus:ring-indigo-100"
                />
                <button
                  type="button"
                  onClick={applyCode}
                  disabled={applying || running || !code.trim()}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-50"
                >
                  {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Apply"}
                </button>
              </div>
              {codeError && <p className="mt-1 text-[11px] text-red-500">{codeError}</p>}
            </div>
          )}

          {insufficient && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
              Need {inr(effective - (walletBalance ?? 0))} more credits — top up from the run panel.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-100 bg-gray-50/60 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-[12px] font-medium text-gray-600 shadow-sm transition hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={running || insufficient}
            className="btn-n8n inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] shadow-sm disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" fill="currentColor" />
            {running ? "Executing…" : isAdmin ? "Execute paper" : `Execute · ${inr(effective)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
