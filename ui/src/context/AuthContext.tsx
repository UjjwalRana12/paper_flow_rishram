import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabase, initSupabase } from "../lib/supabase";
import {
  fetchAuthMe,
  setAccessToken,
  type PricingInfo,
  type ReferralProgramInfo,
  type UserProfile,
} from "../api/client";

interface AuthContextValue {
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  pricing: PricingInfo | null;
  referral: ReferralProgramInfo | null;
  isAdmin: boolean;
  authRequired: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [pricing, setPricing] = useState<PricingInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [referral, setReferral] = useState<ReferralProgramInfo | null>(null);
  const [authRequired, setAuthRequired] = useState(true);

  const refreshProfile = useCallback(async () => {
    try {
      const me = await fetchAuthMe();
      setProfile(me.profile);
      setPricing(me.pricing);
      setReferral(me.referral);
      setIsAdmin(Boolean(me.is_admin));
    } catch {
      setProfile(null);
      setPricing(null);
      setReferral(null);
      setIsAdmin(false);
    }
  }, []);

  useEffect(() => {
    let unsub: (() => void) | undefined;

    (async () => {
      const health = await fetch("/api/health").then((r) => r.json()).catch(() => ({}));
      setAuthRequired(Boolean(health.auth_required));

      const sb = await initSupabase();
      if (!sb || !health.auth_required) {
        setLoading(false);
        return;
      }

      const { data } = await sb.auth.getSession();
      setSession(data.session);
      setAccessToken(data.session?.access_token ?? null);
      if (data.session) await refreshProfile();

      const { data: sub } = sb.auth.onAuthStateChange(async (_event, next) => {
        setSession(next);
        setAccessToken(next?.access_token ?? null);
        if (next) await refreshProfile();
        else {
          setProfile(null);
          setPricing(null);
          setReferral(null);
          setIsAdmin(false);
        }
      });
      unsub = () => sub.subscription.unsubscribe();
      setLoading(false);
    })();

    return () => unsub?.();
  }, [refreshProfile]);

  const signOut = useCallback(async () => {
    const sb = getSupabase();
    if (sb) await sb.auth.signOut();
    setAccessToken(null);
    setSession(null);
    setProfile(null);
    setPricing(null);
    setReferral(null);
    setIsAdmin(false);
  }, []);

  const value = useMemo(
    () => ({
      loading,
      session,
      user: session?.user ?? null,
      profile,
      pricing,
      referral,
      isAdmin,
      authRequired,
      refreshProfile,
      signOut,
    }),
    [loading, session, profile, pricing, referral, isAdmin, authRequired, refreshProfile, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
