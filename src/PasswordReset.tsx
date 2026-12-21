import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { LockKeyhole, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { supabase } from "./lib/supabase";

export default function PasswordReset() {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) { setError("The database connection is unavailable."); return; }
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) setReady(true);
    });
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (data.session) setReady(true);
      else if (sessionError) setError(sessionError.message);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    if (password.length < 8) { setError("Use at least 8 characters for your new password."); return; }
    if (password !== confirm) { setError("The passwords do not match."); return; }
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) setError(updateError.message);
    else {
      setMessage("Your password has been updated. You can now sign in to Darasani.");
      setPassword(""); setConfirm("");
      await supabase.auth.signOut();
    }
    setBusy(false);
  };

  return <main className="admin-login-page"><section className="admin-login-side" style={{ minHeight: "100vh", width: "100%" }}><form className="admin-login-card" onSubmit={submit}>
    <div className="admin-login-icon"><LockKeyhole size={22}/></div>
    <span className="admin-overline">DARASANI ACCOUNT SECURITY</span>
    <h2>Set a new password</h2>
    <p>Choose a new password for your Darasani account.</p>
    {!ready && !error && <div className="admin-login-security"><ShieldCheck size={16}/><span>Verifying your password recovery link…</span></div>}
    {error && <div className="admin-login-error" role="alert">{error}</div>}
    {message && <div className="admin-login-security" role="status">{message}</div>}
    {ready && !message && <>
      <label htmlFor="new-password">New password</label>
      <div className="admin-password-wrap"><input id="new-password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>
      <label htmlFor="confirm-password">Confirm new password</label>
      <div className="admin-password-wrap"><input id="confirm-password" type={showConfirm ? "text" : "password"} autoComplete="new-password" minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} required/><button type="button" aria-label={showConfirm ? "Hide password" : "Show password"} onClick={() => setShowConfirm(value => !value)}>{showConfirm ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>
      <button className="admin-login-submit" type="submit" disabled={busy}>{busy ? "Updating password…" : "Update password"}</button>
    </>}
    {message && <a href="/">Return to Darasani</a>}
  </form></section></main>;
}
