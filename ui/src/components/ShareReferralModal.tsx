import { Copy, Gift, IndianRupee, Users, X } from "lucide-react";
import { useState } from "react";
import type { ReferralProgramInfo } from "../api/client";

export default function ShareReferralModal({
  referral,
  onClose,
}: {
  referral: ReferralProgramInfo;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const p = referral.program;

  const copy = async () => {
    if (!referral.share_code) return;
    await navigator.clipboard.writeText(referral.share_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="panel w-full max-w-lg rounded-2xl border p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-gray-800">
              <Gift className="h-5 w-5 text-n8n-coral" />
              Share & earn
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Send your code — friends type it manually when running a paper
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-gray-100">
            <X className="h-5 w-5 text-gray-400" />
          </button>
        </div>

        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
          <p className="mb-2 text-[10px] font-semibold uppercase text-indigo-700">Your share code</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded-lg bg-white px-3 py-2 font-mono text-[11px] text-gray-800">
              {referral.share_code || "Generating…"}
            </code>
            <button
              type="button"
              onClick={copy}
              className="flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-xs font-semibold text-indigo-600"
            >
              <Copy className="h-3.5 w-3.5" />
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border bg-emerald-50 p-3">
            <p className="font-semibold text-emerald-800">Friend saves</p>
            <p className="mt-1 text-lg font-bold text-emerald-900">
              {p.referee_discount_percent > 0 && `${p.referee_discount_percent}% off`}
              {p.referee_discount_amount > 0 && ` ₹${p.referee_discount_amount} off`}
            </p>
            <p className="text-[10px] text-emerald-700">They pay ₹{p.friend_pays_inr.toLocaleString("en-IN")}</p>
          </div>
          <div className="rounded-lg border bg-amber-50 p-3">
            <p className="font-semibold text-amber-800">You earn</p>
            <p className="mt-1 flex items-center gap-1 text-lg font-bold text-amber-900">
              <IndianRupee className="h-4 w-4" />
              {p.referrer_bonus_inr.toLocaleString("en-IN")}
            </p>
            <p className="text-[10px] text-amber-700">Per completed paper</p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-4 rounded-lg border bg-gray-50 px-4 py-3 text-xs text-gray-600">
          <span className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            {referral.referrals_count} friends referred
          </span>
          <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
            <IndianRupee className="h-3.5 w-3.5" />
            ₹{referral.referral_earnings.toLocaleString("en-IN")} earned
          </span>
        </div>
      </div>
    </div>
  );
}
