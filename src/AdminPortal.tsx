import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { LockKeyhole, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { supabase } from "./lib/supabase";
import OwnerDashboard from "./OwnerDashboard";
import "./AdminPortal.css";

export default function AdminPortal() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fullName, setFullName] = useState("Darasani Administrator");
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");

  const verifyOwner = useCallback(async (activeSession: Session | null) => {
    if (!activeSession || !supabase) {
      setSession(null);
      setChecking(false);
      return;
    }
    if (!activeSession.user.email_confirmed_at) {
      setSession(null);
      setPendingVerificationEmail(activeSession.user.email ?? "");
      setError("Verify your administrator email address before accessing the owner portal.");
      await supabase.auth.signOut();
      setChecking(false);
      return;
    }
    setChecking(true);
    const { data, error: accessError } = await supabase.rpc("darasani_owner_dashboard");
    if (accessError || !data || typeof data !== "object" || !("overview" in data)) {
      setSession(null);
      setError("This account does not have private administrator access.");
      await supabase.auth.signOut();
      setChecking(false);
      return;
    }
    setSession(activeSession);
    const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", activeSession.user.id).maybeSingle();
    setFullName(profile?.full_name || activeSession.user.email || "Darasani Administrator");
    setError("");
    setChecking(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    if (!supabase) {
      setError("Darasani database connection is not configured.");
      setChecking(false);
      return;
    }
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) void verifyOwner(data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) void verifyOwner(nextSession);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [verifyOwner]);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    if (signInError || !data.session) {
      if (/email not confirmed|email.*confirm/i.test(signInError?.message ?? "")) setPendingVerificationEmail(email.trim());
      setError(signInError?.message || "Unable to sign in. Check your credentials.");
      setBusy(false);
      return;
    }
    await verifyOwner(data.session);
    setPassword("");
    setBusy(false);
  };

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
    setSession(null);
    setPassword("");
  };

  if (checking) return <main className="admin-portal-loading"><div className="admin-loading-mark"><ShieldCheck size={28}/></div><strong>Verifying administrator access</strong><span>Connecting to Darasani secure administration…</span></main>;
  if (session) return <OwnerDashboard fullName={fullName} onSignOut={() => { void signOut(); }} />;

  return <main className="admin-login-page">
    <section className="admin-login-brand-panel">
      <div className="admin-login-brand"><span><ShieldCheck size={26}/></span><div><strong>DARASANI</strong><small>ADMINISTRATION PORTAL</small></div></div>
      <div className="admin-brand-message"><span className="admin-overline">PRIVATE CONTROL CENTRE</span><h1>One place to manage the entire Darasani platform.</h1><p>Secure access for the platform owner and authorized administrators only.</p></div>
      <div className="admin-brand-foot"><LockKeyhole size={15}/> Protected administrative environment</div>
    </section>
    <section className="admin-login-side">
      <form className="admin-login-card" onSubmit={signIn}>
        <div className="admin-login-icon"><LockKeyhole size={22}/></div>
        <span className="admin-overline">ADMINISTRATOR ACCESS</span>
        <h2>Sign in to Darasani</h2>
        <p>Use your private administrator account to continue.</p>
        {error && <div className="admin-login-error" role="alert">{error}</div>}
        {pendingVerificationEmail && <button type="button" className="text-button" disabled={busy} onClick={async () => { if (!supabase) return; setBusy(true); const { error: resendError } = await supabase.auth.resend({ type: "signup", email: pendingVerificationEmail, options: { emailRedirectTo: window.location.origin } }); setBusy(false); setError(resendError?.message || "A new verification link has been sent. Check your inbox and spam folder."); }}>{busy ? "Sending…" : "Resend verification email"}</button>}
        <label htmlFor="admin-email">Administrator email</label>
        <input id="admin-email" type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} placeholder="Enter your admin email" required/>
        <label htmlFor="admin-password">Password</label>
        <div className="admin-password-wrap"><input id="admin-password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter your password" required/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>
        <button className="admin-login-submit" type="submit" disabled={busy}>{busy ? "Verifying access…" : "Sign in securely"}</button>
        <div className="admin-login-security"><ShieldCheck size={16}/><span>Only accounts assigned the private SUPER_ADMIN role can enter. Public student, teacher and parent accounts cannot access this portal.</span></div>
      </form>
      <footer>Darasani CBC · Private administration · © {new Date().getFullYear()}</footer>
    </section>
  </main>;
}
