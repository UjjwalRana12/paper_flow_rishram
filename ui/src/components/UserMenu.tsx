import { Gift, IndianRupee, LayoutDashboard, LogOut, User } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import ShareReferralModal from "./ShareReferralModal";
import WalletTopUp from "./WalletTopUp";

export default function UserMenu({ onAdmin }: { onAdmin?: () => void }) {
  const { user, profile, pricing, referral, isAdmin, signOut, refreshProfile } = useAuth();
  const [showShare, setShowShare] = useState(false);
  if (!user) return null;

  const balance = Number(profile?.wallet_balance ?? 0);
  const sale = pricing?.sale_price_inr ?? pricing?.paper_cost_inr ?? 1;
  const list = pricing?.list_price_inr ?? sale;
  const costLabel =
    list > sale
      ? `₹${sale.toLocaleString("en-IN")} per paper (list ₹${list.toLocaleString("en-IN")})`
      : `₹${sale.toLocaleString("en-IN")} per paper`;

  return (
    <>
      <div className="flex items-center gap-2">
        <span
          className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 sm:flex"
          title={costLabel}
        >
          <IndianRupee className="h-3 w-3" />
          {balance.toLocaleString("en-IN")} credits
        </span>
        <WalletTopUp
          compact
          userEmail={user.email}
          userName={profile?.full_name}
          onSuccess={() => refreshProfile()}
        />
        {referral?.share_code && (
          <button
            type="button"
            onClick={() => setShowShare(true)}
            className="hidden items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] font-semibold text-amber-800 sm:flex"
          >
            <Gift className="h-3 w-3" /> Refer & earn
          </button>
        )}
        {isAdmin && onAdmin && (
          <button
            type="button"
            onClick={onAdmin}
            className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <LayoutDashboard className="h-3 w-3" /> Admin
          </button>
        )}
        <span className="flex max-w-[140px] items-center gap-1.5 truncate rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[10px] font-medium text-gray-600">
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
