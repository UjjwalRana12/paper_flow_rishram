import { Loader2 } from "lucide-react";
import { useState } from "react";
import { submitOnboarding } from "../api/client";
import { useAuth } from "../context/AuthContext";
import AuthShell from "./AuthShell";

const ROLES = [
  { id: "undergraduate", label: "Undergraduate student" },
  { id: "masters_student", label: "Master's student" },
  { id: "phd_researcher", label: "PhD researcher" },
  { id: "faculty", label: "Faculty / professor" },
  { id: "industry_professional", label: "Industry professional" },
  { id: "independent", label: "Independent researcher" },
  { id: "other", label: "Other" },
];

const PURPOSES = [
  { id: "thesis_dissertation", label: "Thesis / dissertation" },
  { id: "journal_article", label: "Journal article" },
  { id: "coursework_assignment", label: "Coursework assignment" },
  { id: "grant_proposal", label: "Grant proposal" },
  { id: "conference_paper", label: "Conference paper" },
  { id: "literature_review", label: "Literature review" },
  { id: "other", label: "Other" },
];

const VOLUMES = ["1-2", "3-5", "6-10", "10+"];

export default function OnboardingPage() {
  const { refreshProfile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    user_role: "",
    institution: "",
    country: "",
    purpose: "",
    purpose_detail: "",
    field_of_study: "",
    expected_volume: "",
    referral_source: "",
  });

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await submitOnboarding(form);
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Tell us about you"
      subtitle="Helps us tailor quality review and plan limits for your work"
    >
      <form onSubmit={submit} className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Full name *</label>
          <input required value={form.full_name} onChange={(e) => set("full_name", e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Who are you? *</label>
          <select required value={form.user_role} onChange={(e) => set("user_role", e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="">Select…</option>
            {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Institution</label>
            <input value={form.institution} onChange={(e) => set("institution", e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Country</label>
            <input value={form.country} onChange={(e) => set("country", e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Primary purpose *</label>
          <select required value={form.purpose} onChange={(e) => set("purpose", e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="">Select…</option>
            {PURPOSES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">What are you working on?</label>
          <textarea rows={2} value={form.purpose_detail} onChange={(e) => set("purpose_detail", e.target.value)}
            placeholder="e.g. MSc thesis on urban heat islands in South Asia"
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Field of study</label>
          <input value={form.field_of_study} onChange={(e) => set("field_of_study", e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Papers per month (estimate)</label>
          <select value={form.expected_volume} onChange={(e) => set("expected_volume", e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="">Select…</option>
            {VOLUMES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">How did you find us?</label>
          <input value={form.referral_source} onChange={(e) => set("referral_source", e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
        <button type="submit" disabled={loading} className="btn-n8n flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Continue to Paper Flow
        </button>
      </form>
    </AuthShell>
  );
}
