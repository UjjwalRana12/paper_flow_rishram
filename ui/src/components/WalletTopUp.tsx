import { IndianRupee, Loader2, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  createRazorpayOrder,
  fetchSettings,
  verifyRazorpayPayment,
  type AppSettings,
} from "../api/client";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
    };
  }
}

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

function loadCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  const existing = document.querySelector(`script[src="${CHECKOUT_SCRIPT}"]`);
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Could not load Razorpay checkout")));
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Razorpay checkout"));
    document.body.appendChild(script);
  });
}

interface WalletTopUpProps {
  userEmail?: string | null;
  userName?: string | null;
  /** INR amount to charge (min ₹1). Defaults to server top-up setting. */
  amountInr?: number;
  compact?: boolean;
  label?: string;
  onSuccess?: (balance: number) => void;
}

export default function WalletTopUp({
  userEmail,
  userName,
  amountInr,
  compact,
  label,
  onSuccess,
}: WalletTopUpProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchSettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);

  const chargeAmount = amountInr ?? settings?.razorpay_default_topup_inr ?? 1;

  const handlePay = useCallback(async () => {
    if (!settings?.razorpay_enabled || !settings.razorpay_key_id) {
      setError("Payments are not configured.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await loadCheckoutScript();
      const order = await createRazorpayOrder(chargeAmount);

      await new Promise<void>((resolve, reject) => {
        const rzp = new window.Razorpay!({
          key: settings.razorpay_key_id,
          amount: order.amount,
          currency: order.currency,
          name: "Paper Flow",
          description: `Wallet top-up — ₹${chargeAmount.toLocaleString("en-IN")}`,
          order_id: order.order_id,
          prefill: {
            email: userEmail ?? undefined,
            name: userName ?? undefined,
          },
          theme: { color: "#6366f1" },
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_order_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verified = await verifyRazorpayPayment(response);
              onSuccess?.(verified.wallet_balance);
              resolve();
            } catch (e) {
              reject(e);
            }
          },
          modal: {
            ondismiss: () => reject(new Error("Payment cancelled")),
          },
        });
        rzp.on("payment.failed", (resp) => {
          reject(new Error(resp.error?.description || "Payment failed"));
        });
        rzp.open();
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Payment failed";
      if (msg !== "Payment cancelled") setError(msg);
    } finally {
      setLoading(false);
    }
  }, [chargeAmount, onSuccess, settings, userEmail, userName]);

  if (!settings?.razorpay_enabled) return null;

  const buttonLabel =
    label ?? (compact ? `Add ₹${chargeAmount}` : `Add ₹${chargeAmount.toLocaleString("en-IN")} credits`);

  return (
    <div className={compact ? "" : "space-y-1"}>
      <button
        type="button"
        disabled={loading}
        onClick={handlePay}
        className={
          compact
            ? "flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
            : "flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
        }
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : compact ? (
          <IndianRupee className="h-3 w-3" />
        ) : (
          <Wallet className="h-3.5 w-3.5" />
        )}
        {loading ? "Processing…" : buttonLabel}
      </button>
      {error && <p className="text-[9px] text-red-500">{error}</p>}
      {!compact && (
        <p className="text-[9px] text-gray-400">
          {settings.razorpay_live
            ? "Secure payment via Razorpay — real charges apply"
            : "Test mode — use Razorpay test cards only"}
        </p>
      )}
    </div>
  );
}
