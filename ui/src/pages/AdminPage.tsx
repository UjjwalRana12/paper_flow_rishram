import {
  ArrowLeft,
  Copy,
  Download,
  IndianRupee,
  Loader2,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  adminTopup,
  generateAdminReferralCode,
  fetchAdminPapers,
  fetchAdminPricingSettings,
  fetchAdminReferralCodes,
  fetchAdminReferralEvents,
  fetchAdminReferralSettings,
  fetchAdminUsers,
  openProtectedDownload,
  saveAdminPricingSettings,
  saveAdminReferralSettings,
  type AdminPaperRow,
  type PricingSettings,
  type ReferralEventRow,
  type ReferralSettings,
  type UserProfile,
} from "../api/client";

type Tab = "papers" | "users" | "pricing" | "referrals";
type RefSub = "settings" | "vouchers" | "activity";

function fmtDate(iso?: string) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function fmtInr(n?: number) {
  if (n == null) return "—";
  return `₹${n.toLocaleString("en-IN")}`;
}

function codeStatus(c: Record<string, unknown>) {
  if (!c.active) return "Used";
  const uses = Number(c.uses_count ?? 0);
  const max = Number(c.max_uses ?? 1);
  if (uses >= max) return "Used";
  return "Available";
}

export default function AdminPage({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>("papers");
  const [loading, setLoading] = useState(true);
  const [papers, setPapers] = useState<AdminPaperRow[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [codes, setCodes] = useState<Record<string, unknown>[]>([]);
  const [events, setEvents] = useState<ReferralEventRow[]>([]);
  const [refSettings, setRefSettings] = useState<ReferralSettings | null>(null);
  const [pricingSettings, setPricingSettings] = useState<PricingSettings | null>(null);
  const [savingPricing, setSavingPricing] = useState(false);
  const [refSub, setRefSub] = useState<RefSub>("settings");
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newDiscount, setNewDiscount] = useState("");
  const [newNote, setNewNote] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [topupUserId, setTopupUserId] = useState("");
  const [topupAmount, setTopupAmount] = useState("2000");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, u, c, ev, rs, ps] = await Promise.all([
        fetchAdminPapers(),
        fetchAdminUsers(),
        fetchAdminReferralCodes(),
        fetchAdminReferralEvents(),
        fetchAdminReferralSettings(),
        fetchAdminPricingSettings(),
      ]);
      setPapers(p);
      setUsers(u);
      setCodes(c);
      setEvents(ev);
      setRefSettings(rs);
      setPricingSettings(ps);
      if (!newDiscount && rs.voucher_discount_percent) {
        setNewDiscount(String(rs.voucher_discount_percent));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async () => {
    setGenerating(true);
    setCopied(false);
    setError(null);
    try {
      const res = await generateAdminReferralCode({
        discount_percent: parseInt(newDiscount, 10) || 0,
        note: newNote.trim() || undefined,
      });
      setGeneratedCode(res.code);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generate failed");
    } finally {
      setGenerating(false);
    }
  };

  const copyCode = async () => {
    if (!generatedCode) return;
    await navigator.clipboard.writeText(generatedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTopup = async () => {
    if (!topupUserId || !topupAmount) return;
    await adminTopup(topupUserId, parseFloat(topupAmount));
    await load();
  };

  const handleSavePricing = async () => {
    if (!pricingSettings) return;
    setSavingPricing(true);
    setError(null);
    try {
      const saved = await saveAdminPricingSettings(pricingSettings);
      setPricingSettings(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSavingPricing(false);
    }
  };

  const setPricingField = (k: keyof PricingSettings, v: string) => {
    setPricingSettings((s) => (s ? { ...s, [k]: parseFloat(v) || 0 } : s));
  };

  const handleSaveSettings = async () => {
    if (!refSettings) return;
    setSavingSettings(true);
    setError(null);
    try {
      const saved = await saveAdminReferralSettings(refSettings);
      setRefSettings(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSavingSettings(false);
    }
  };

  const setSetting = (k: keyof ReferralSettings, v: string) => {
    const num = k.includes("percent") ? parseInt(v, 10) || 0 : parseFloat(v) || 0;
    setRefSettings((s) => (s ? { ...s, [k]: num } : s));
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="panel flex items-center justify-between border-b px-6 py-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="rounded-lg border p-2 hover:bg-gray-50">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-gray-800">Admin Panel</h1>
            <p className="text-xs text-gray-500">Papers, users, pricing, referral codes</p>
          </div>
        </div>
        <button type="button" onClick={load} className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </header>

      <div className="mx-auto max-w-7xl p-6">
        <div className="mb-4 flex gap-2">
          {(["papers", "users", "pricing", "referrals"] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold capitalize ${
                tab === t ? "bg-n8n-coral text-white" : "border bg-white text-gray-600"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {loading && (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-n8n-coral" />
          </div>
        )}
        {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}

        {!loading && tab === "papers" && (
          <div className="panel overflow-hidden rounded-xl border">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-gray-50 text-[10px] font-semibold uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Date & time</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Topic</th>
                  <th className="px-4 py-3">Cost</th>
                  <th className="px-4 py-3">Referral</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">PDF</th>
                </tr>
              </thead>
              <tbody>
                {papers.map((p) => (
                  <tr key={p.job_id} className="border-b last:border-0 hover:bg-gray-50/50">
                    <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                      {fmtDate(p.started_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-800">{p.user_name || "—"}</div>
                      <div className="text-[10px] text-gray-400">{p.user_email}</div>
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3 font-medium text-gray-700" title={p.topic}>
                      {p.topic}
                    </td>
                    <td className="px-4 py-3">{fmtInr(p.cost_charged)}</td>
                    <td className="max-w-[120px] truncate px-4 py-3 font-mono text-[9px]" title={p.referral_code}>
                      {p.referral_code || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          p.status === "completed"
                            ? "bg-emerald-100 text-emerald-700"
                            : p.status === "failed"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {p.has_pdf && p.pdf_download ? (
                        <button
                          type="button"
                          onClick={() => void openProtectedDownload(p.pdf_download!)}
                          className="flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-50"
                        >
                          <Download className="h-3 w-3" /> PDF
                        </button>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {papers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                      No papers yet
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {!loading && tab === "users" && (
          <div className="space-y-4">
            <div className="panel rounded-xl border p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-gray-800">
                <IndianRupee className="h-4 w-4" /> Add wallet credits
              </h3>
              <div className="flex flex-wrap gap-2">
                <input
                  value={topupUserId}
                  onChange={(e) => setTopupUserId(e.target.value)}
                  placeholder="User UUID"
                  className="min-w-[200px] flex-1 rounded-lg border px-3 py-2 text-xs"
                />
                <input
                  value={topupAmount}
                  onChange={(e) => setTopupAmount(e.target.value)}
                  placeholder="Amount INR"
                  className="w-28 rounded-lg border px-3 py-2 text-xs"
                />
                <button type="button" onClick={handleTopup} className="btn-n8n rounded-lg px-4 py-2 text-xs">
                  Top up
                </button>
              </div>
            </div>
            <div className="panel overflow-hidden rounded-xl border">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-gray-50 text-[10px] font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Wallet</th>
                    <th className="px-4 py-3">Share code</th>
                    <th className="px-4 py-3">Referred</th>
                    <th className="px-4 py-3">Earned</th>
                    <th className="px-4 py-3">Papers</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b last:border-0">
                      <td className="px-4 py-3 font-medium">{u.full_name || "—"}</td>
                      <td className="px-4 py-3 text-gray-500">{u.email}</td>
                      <td className="px-4 py-3">{u.user_role || "—"}</td>
                      <td className="px-4 py-3 font-semibold text-emerald-700">
                        {fmtInr(u.wallet_balance)}
                      </td>
                      <td className="max-w-[100px] truncate px-4 py-3 font-mono text-[9px]" title={u.personal_referral_code}>
                        {u.personal_referral_code || "—"}
                      </td>
                      <td className="px-4 py-3">{u.referrals_count ?? 0}</td>
                      <td className="px-4 py-3 text-emerald-700">{fmtInr(u.referral_earnings)}</td>
                      <td className="px-4 py-3">{u.papers_total ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && tab === "pricing" && pricingSettings && (
          <div className="panel rounded-xl border p-5">
            <h3 className="mb-1 text-sm font-bold text-gray-800">Paper & payment pricing (all users)</h3>
            <p className="mb-4 text-[11px] text-gray-500">
              Shown on the run panel as <span className="line-through">list</span> → sale price. Wallet is charged the
              sale price on every run — enforced server-side; users cannot change this from the UI.
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="text-xs">
                <span className="font-semibold text-gray-600">List price ₹ (strikethrough)</span>
                <p className="mb-1 text-[10px] text-gray-400">Original MRP shown crossed out — e.g. 2000</p>
                <input
                  type="number"
                  min={1}
                  value={pricingSettings.list_price_inr}
                  onChange={(e) => setPricingField("list_price_inr", e.target.value)}
                  className="w-full rounded-lg border px-3 py-2"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-gray-600">Sale price ₹ (actual charge)</span>
                <p className="mb-1 text-[10px] text-gray-400">Deducted from wallet per paper — min ₹1</p>
                <input
                  type="number"
                  min={1}
                  value={pricingSettings.sale_price_inr}
                  onChange={(e) => setPricingField("sale_price_inr", e.target.value)}
                  className="w-full rounded-lg border px-3 py-2"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-gray-600">Razorpay default top-up ₹</span>
                <p className="mb-1 text-[10px] text-gray-400">Default wallet recharge amount — e.g. 1 for test</p>
                <input
                  type="number"
                  min={1}
                  value={pricingSettings.razorpay_default_topup_inr}
                  onChange={(e) => setPricingField("razorpay_default_topup_inr", e.target.value)}
                  className="w-full rounded-lg border px-3 py-2"
                />
              </label>
            </div>
            <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-[10px] text-indigo-900">
              Preview:{" "}
              <span className="line-through text-gray-500">
                ₹{pricingSettings.list_price_inr.toLocaleString("en-IN")}
              </span>{" "}
              <strong>₹{pricingSettings.sale_price_inr.toLocaleString("en-IN")}</strong> per paper
            </div>
            <button
              type="button"
              disabled={savingPricing}
              onClick={handleSavePricing}
              className="btn-n8n mt-4 rounded-lg px-5 py-2 text-xs"
            >
              {savingPricing ? "Saving…" : "Save pricing for all users"}
            </button>
          </div>
        )}

        {!loading && tab === "referrals" && (
          <div className="space-y-4">
            <div className="flex gap-2">
              {(["settings", "vouchers", "activity"] as RefSub[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRefSub(s)}
                  className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold capitalize ${
                    refSub === s ? "bg-gray-800 text-white" : "border bg-white text-gray-600"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            {refSub === "settings" && refSettings && (
              <div className="panel rounded-xl border p-5">
                <h3 className="mb-4 text-sm font-bold text-gray-800">Referral program rules (backend)</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="font-semibold text-gray-600">Friend discount %</span>
                    <p className="mb-1 text-[10px] text-gray-400">When someone types a user share code</p>
                    <input
                      type="number"
                      value={refSettings.referee_discount_percent}
                      onChange={(e) => setSetting("referee_discount_percent", e.target.value)}
                      className="w-full rounded-lg border px-3 py-2"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-semibold text-gray-600">Friend fixed discount ₹</span>
                    <input
                      type="number"
                      value={refSettings.referee_discount_amount}
                      onChange={(e) => setSetting("referee_discount_amount", e.target.value)}
                      className="mt-5 w-full rounded-lg border px-3 py-2"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-semibold text-gray-600">Referrer bonus ₹</span>
                    <p className="mb-1 text-[10px] text-gray-400">Wallet credit to code owner per completed paper</p>
                    <input
                      type="number"
                      value={refSettings.referrer_bonus_inr}
                      onChange={(e) => setSetting("referrer_bonus_inr", e.target.value)}
                      className="w-full rounded-lg border px-3 py-2"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-semibold text-gray-600">Admin voucher discount %</span>
                    <p className="mb-1 text-[10px] text-gray-400">Default for one-time generated vouchers</p>
                    <input
                      type="number"
                      value={refSettings.voucher_discount_percent}
                      onChange={(e) => setSetting("voucher_discount_percent", e.target.value)}
                      className="w-full rounded-lg border px-3 py-2"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={handleSaveSettings}
                  className="btn-n8n mt-4 rounded-lg px-5 py-2 text-xs"
                >
                  {savingSettings ? "Saving…" : "Save program rules"}
                </button>
              </div>
            )}

            {refSub === "vouchers" && (
            <>
            <div className="panel rounded-xl border p-4">
              <h3 className="mb-1 flex items-center gap-2 text-sm font-bold">
                <Plus className="h-4 w-4" /> Generate one-time voucher
              </h3>
              <p className="mb-3 text-[11px] text-gray-500">
                Long secure code (47 chars). User types manually — paste blocked. Uses voucher discount % above unless overridden.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(e.target.value)}
                  placeholder="% discount"
                  className="w-24 rounded-lg border px-3 py-2 text-xs"
                />
                <input
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Note (e.g. student name)"
                  className="min-w-[180px] flex-1 rounded-lg border px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={generating}
                  onClick={handleGenerate}
                  className="btn-n8n flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs"
                >
                  {generating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Generate code
                </button>
              </div>

              {generatedCode && (
                <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <p className="mb-2 text-[10px] font-semibold uppercase text-emerald-800">
                    New code — copy and send to customer (they type it by hand)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="break-all rounded bg-white px-3 py-2 font-mono text-[11px] text-gray-800">
                      {generatedCode}
                    </code>
                    <button
                      type="button"
                      onClick={copyCode}
                      className="flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copied ? "Copied!" : "Copy for customer"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="panel overflow-hidden rounded-xl border">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-gray-50 text-[10px] font-semibold uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Discount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Used at</th>
                    <th className="px-4 py-3">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map((c) => (
                    <tr key={String(c.code)} className="border-b">
                      <td className="max-w-[200px] truncate px-4 py-3 font-mono text-[9px]" title={String(c.code)}>
                        {String(c.code)}
                      </td>
                      <td className="px-4 py-3">
                        {Number(c.discount_percent) > 0 && `${c.discount_percent}%`}
                        {Number(c.discount_amount) > 0 && ` ₹${c.discount_amount} off`}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            codeStatus(c) === "Available"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {codeStatus(c)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-500">{fmtDate(String(c.used_at || ""))}</td>
                      <td className="px-4 py-3 text-gray-500">{String(c.note || "—")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
            )}

            {refSub === "activity" && (
              <div className="panel overflow-hidden rounded-xl border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-gray-50 text-[10px] font-semibold uppercase text-gray-500">
                    <tr>
                      <th className="px-4 py-3">When</th>
                      <th className="px-4 py-3">Referrer</th>
                      <th className="px-4 py-3">Friend</th>
                      <th className="px-4 py-3">Topic</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Friend saved</th>
                      <th className="px-4 py-3">Referrer got</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((ev) => (
                      <tr key={ev.id} className="border-b">
                        <td className="px-4 py-3 whitespace-nowrap">{fmtDate(ev.created_at)}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{ev.referrer_name || "—"}</div>
                          <div className="text-[10px] text-gray-400">{ev.referrer_email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{ev.referee_name || "—"}</div>
                          <div className="text-[10px] text-gray-400">{ev.referee_email}</div>
                        </td>
                        <td className="max-w-[160px] truncate px-4 py-3" title={ev.paper_topic}>
                          {ev.paper_topic || "—"}
                        </td>
                        <td className="px-4 py-3 capitalize">{ev.code_type}</td>
                        <td className="px-4 py-3">{fmtInr(ev.referee_discount_inr)}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">{fmtInr(ev.referrer_bonus_inr)}</td>
                      </tr>
                    ))}
                    {events.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                          No referral activity yet
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
