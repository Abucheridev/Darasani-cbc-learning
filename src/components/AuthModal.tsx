import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";

type Props = { onClose: () => void };
type AccountType = "student" | "teacher";

const studentEmail = (username: string) => `${username.trim().toLowerCase()}@students.darasani.invalid`;

export default function AuthModal({ onClose }: Props) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [accountType, setAccountType] = useState<AccountType>("student");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [grade, setGrade] = useState("6");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const client = supabase;
  if (!client) return null;

  const accountEmail = accountType === "student"
    ? studentEmail(username)
    : email.trim().toLowerCase();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "signup") {
        if (accountType === "student" && !/^[a-zA-Z0-9_]{3,24}$/.test(username.trim())) {
          throw new Error("Choose a username with 3–24 letters, numbers or underscores.");
        }
        const { data, error: signUpError } = await client.auth.signUp({
          email: accountEmail,
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              username: accountType === "student" ? username.trim().toLowerCase() : null,
              account_type: accountType,
              grade: accountType === "student" ? grade : null,
            },
          },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setMessage("Registration received. Ask the Darasani administrator to complete the account confirmation settings before signing in.");
        } else {
          setMessage(accountType === "teacher"
            ? "Account created. Your teacher access is pending administrator approval."
            : "Your learner account has been created.");
        }
      } else {
        const { error: signInError } = await client.auth.signInWithPassword({
          email: accountEmail,
          password,
        });
        if (signInError) throw signInError;
        onClose();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return <div className="auth-backdrop" role="presentation" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button className="auth-close" type="button" onClick={onClose} aria-label="Close">×</button>
      <span className="eyebrow">DARASANI ACCOUNT</span>
      <h2 id="auth-title">{mode === "signin" ? "Welcome back" : "Create your account"}</h2>
      <p className="auth-description">Sign in to continue your learning journey.</p>
      <div className="auth-tabs">
        <button type="button" className={accountType === "student" ? "selected" : ""} onClick={() => {setAccountType("student");setError("");}}>Student</button>
        <button type="button" className={accountType === "teacher" ? "selected" : ""} onClick={() => {setAccountType("teacher");setError("");}}>Teacher</button>
      </div>
      <form onSubmit={submit} className="auth-form">
        {mode === "signup" && <>
          <label>Full name<input required value={fullName} onChange={event => setFullName(event.target.value)} autoComplete="name" /></label>
          {accountType === "student" && <>
            <label>Username<input required minLength={3} maxLength={24} value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" /></label>
            <label>Grade<select value={grade} onChange={event => setGrade(event.target.value)}>{[6,7,8,9].map(value => <option key={value} value={value}>Grade {value}</option>)}</select></label>
          </>}
        </>}
        {accountType === "teacher" && <label>Email address<input required type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" /></label>}
        {mode === "signin" && <label>{accountType === "student" ? "Username" : "Email address"}<input required value={accountType === "student" ? username : email} onChange={event => accountType === "student" ? setUsername(event.target.value) : setEmail(event.target.value)} autoComplete={accountType === "student" ? "username" : "email"} /></label>}
        <label>Password<input required type="password" minLength={8} value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} /></label>
        {accountType === "student" && <p className="auth-note">Students use username and password only. No recovery email is collected. Forgotten passwords require administrator assistance.</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-message" role="status">{message}</p>}
        <button className="primary-button auth-submit" disabled={busy} type="submit">{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
      </form>
      <button className="auth-mode-switch" type="button" onClick={() => {setMode(mode === "signin" ? "signup" : "signin");setError("");setMessage("");}}>
        {mode === "signin" ? "New to Darasani? Create an account" : "Already registered? Sign in"}
      </button>
    </section>
  </div>;
}
