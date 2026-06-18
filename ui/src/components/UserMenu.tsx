import { Gift, IndianRupee, LayoutDashboard, LogOut, Tag, User } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchPricing, validateReferral, type PricingInfo } from "../api/client";
import { useAuth } from "../context/AuthContext";
import ShareReferralModal from "./ShareReferralModal";
import WalletTopUp from "./WalletTopUp";

interface UserMenuProps {
  onAdmin?: () => void;
  referralCode?: string;
  onReferralCodeChange?: (code: string) => void;
  running?: boolean;
}

export default function UserMenu({
  onAdmin,
  referralCode = "",
  onReferralCodeChange,
  running = false,
}: UserMenuProps) {
  const { user, profile, pricing: authPricing, referral, isAdmin, signOut, refreshProfile } = useAuth();
  const [showShare, setShowShare] = useState(false);
  const [showDiscount, setShowDiscount] = useState(false);
  const [pricing, setPricing] = useState<PricingInfo | null>(authPricing);
  const [refError, setRefError] = useState<string | null>(null);

  useEffect(() => {
    setPricing(authPricing);
  }, [authPricing]);

  useEffect(() => {
    fetchPricing(referralCode || undefined)
      .then(setPricing)
      .catch(() => setPricing(authPricing));
  }, [referralCode, authPricing]);

  if (!user) return null;

  const balance = Number(profile?.wallet_balance ?? 0);
  const sale = pricing?.sale_price_inr ?? pricing?.paper_cost_inr ?? 1;
  const list = pricing?.list_price_inr ?? sale;
  const effective = pricing?.effective_cost_inr ?? sale;
  const costLabel =
    list > sale
      ? `₹${effective.toLocaleString("en-IN")} per paper (list ₹${list.toLocaleString("en-IN")})`
      : `₹${effective.toLocaleString("en-IN")} per paper`;

  const blockClipboard = (e: React.ClipboardEvent) => {
    e.preventDefault();
  };

  const blockPasteKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "v" || e.key === "V")) {
      e.preventDefault();
    }
  };

  const applyReferral = async () => {
    if (!referralCode.trim()) {
      setRefError(null);
      return;
    }
    try {
      const p = await validateReferral(referralCode.trim());
      setPricing(p);
      setRefError(null);
    } catch (e) {
      setRefError(e instanceof Error ? e.message : "Invalid code");
    }
  };

  return (
    <>
      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => setShowDiscount((v) => !v)}
          className="hidden items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[10px] font-semibold text-emerald-800 sm:flex"
          title={costLabel}
        >
          <IndianRupee className="h-3 w-3" />
          {isAdmin ? "Free" : `₹${effective.toLocaleString("en-IN")}`}
        </button>

        {onReferralCodeChange && (
          <div className="relative hidden lg:block">
            <button
              type="button"
              onClick={() => setShowDiscount((v) => !v)}
              className="flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] font-semibold text-amber-800"
            >
              <Tag className="h-3 w-3" />
              Discount
            </button>
            {showDiscount && (
              <div className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
                <p className="mb-2 text-[10px] font-semibold text-gray-600">Referral / voucher code</p>
                <div className="flex gap-1.5">
                  <input
                    value={referralCode}
                    onChange={(e) => onReferralCodeChange(e.target.value)}
                    onPaste={blockClipboard}
                    onDrop={(e) => e.preventDefault()}
                    onKeyDown={blockPasteKeys}
                    onContextMenu={(e) => e.preventDefault()}
                    placeholder="Type code manually"
                    disabled={running}
                    autoComplete="off"
                    className="nodrag w-full rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-[10px] font-mono outline-none focus:border-indigo-300"
                  />
                  <button
                    type="button"
                    disabled={running || !referralCode.trim()}
                    onClick={applyReferral}
                    className="shrink-0 rounded-lg border px-2 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-50"
                  >
                    Apply
                  </button>
                </div>
                {refError && <p className="mt-1 text-[9px] text-red-500">{refError}</p>}
                {pricing?.referral_applied && (
                  <p className="mt-1 text-[9px] font-medium text-emerald-600">
                    Pay ₹{pricing.effective_cost_inr.toLocaleString("en-IN")}
                    {(pricing.you_save_inr ?? 0) > 0 &&
                      ` · save ₹${pricing.you_save_inr!.toLocaleString("en-IN")}`}
                  </p>
                )}
                {!isAdmin && list > sale && !pricing?.referral_applied && (
                  <p className="mt-1 text-[9px] text-gray-400">
                    List ₹{list.toLocaleString("en-IN")} · sale ₹{sale.toLocaleString("en-IN")}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {referral?.share_code && (
          <button
            type="button"
            onClick={() => setShowShare(true)}
            className="hidden items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] font-semibold text-amber-800 sm:flex"
          >
            <Gift className="h-3 w-3" /> Refer
          </button>
        )}

        <span
          className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 md:flex"
          title={`Balance · ${costLabel}`}
        >
          <IndianRupee className="h-3 w-3" />
          {balance.toLocaleString("en-IN")}
        </span>
        <WalletTopUp
          compact
          userEmail={user.email}
          userName={profile?.full_name}
          onSuccess={() => refreshProfile()}
        />
        {isAdmin && onAdmin && (
          <button
            type="button"
            onClick={onAdmin}
            className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <LayoutDashboard className="h-3 w-3" /> Admin
          </button>
        )}
        <span className="flex max-w-[120px] items-center gap-1.5 truncate rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[10px] font-medium text-gray-600 sm:max-w-[140px] sm:px-2.5">
          <User className="h-3 w-3 shrink-0" />
          <span className="truncate">{profile?.full_name || user.email}</span>
        </span>
        <button
          type="button"
          onClick={() => signOut()}
          title="Sign out"
          className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-500 hover:bg-gray-50"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
      {showShare && referral && (
        <ShareReferralModal referral={referral} onClose={() => setShowShare(false)} />
      )}
    </>
  );
}
