import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import FlowCanvas from "./components/FlowCanvas";
import AdminPage from "./pages/AdminPage";
import LoginPage from "./pages/LoginPage";
import OnboardingPage from "./pages/OnboardingPage";
import SignupPage from "./pages/SignupPage";

function AppGate() {
  const { loading, session, profile, authRequired, isAdmin } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [showAdmin, setShowAdmin] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-8 w-8 animate-spin text-n8n-coral" />
      </div>
    );
  }

  if (!authRequired) {
    return <FlowCanvas />;
  }

  if (!session) {
    return mode === "login" ? (
      <LoginPage onSignup={() => setMode("signup")} />
    ) : (
      <SignupPage onLogin={() => setMode("login")} />
    );
  }

  if (!profile?.onboarding_complete) {
    return <OnboardingPage />;
  }

  if (showAdmin && isAdmin) {
    return <AdminPage onBack={() => setShowAdmin(false)} />;
  }

  return <FlowCanvas onOpenAdmin={isAdmin ? () => setShowAdmin(true) : undefined} />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppGate />
    </AuthProvider>
  );
}
