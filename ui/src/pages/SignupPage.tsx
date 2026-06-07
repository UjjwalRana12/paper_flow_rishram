import { Loader2 } from "lucide-react";
import { useState } from "react";
import { signupDirect } from "../api/client";
import { getSupabase } from "../lib/supabase";
import AuthShell from "./AuthShell";

export default function SignupPage({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    const sb = getSupabase();
    if (!sb) {
      setError("Auth not configured.");
      return;
    }
    setLoading(true);
    try {
      const session = await signupDirect(email, password);
      const { error: err } = await sb.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });
      if (err) setError(err.message);
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Signup failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create account"
      subtitle="Start generating quality research papers"
      footer={
        <button type="button" onClick={onLogin} className="font-semibold text-indigo-600 hover:underline">
          Already have an account?
        </button>
      }
    >
      <form onSubmit={handleSignup} className="space-y-4">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Password (min 8)</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-gray-600">Confirm password</label>
          <input
            type="password"
            required
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
        <button type="submit" disabled={loading} className="btn-n8n flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Create account
        </button>
      </form>
    </AuthShell>
  );
}
