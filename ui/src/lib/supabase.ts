import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export async function initSupabase(): Promise<SupabaseClient | null> {
  if (client) return client;

  const res = await fetch("/api/auth/config");
  if (!res.ok) return null;
  const cfg = await res.json();
  if (!cfg.supabase_url || !cfg.supabase_anon_key) return null;

  client = createClient(cfg.supabase_url, cfg.supabase_anon_key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}

export function getSupabase(): SupabaseClient | null {
  return client;
}
