import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { CreditCard, RefreshCw, ShieldCheck, Smartphone, Clock3, CheckCircle2, AlertCircle } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";

type Subscription = {
  status: string;
  starts_at: string | null;
  expires_at: string | null;
};

type Payment = {
  id: string;
  amount_kes: number;
  status: string;
  transaction_reference: string | null;
  result_description: string | null;
  created_at: string;
};

type Props = { user: User; fullName?: string };

export default function SubscriptionCheckout({ user, fullName }: Props) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkoutId, setCheckoutId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshAccount = useCallback(async () => {
    if (!supabase) return;
    const [subscriptionResult, paymentResult] = await Promise.all([
      supabase.from("subscriptions")
        .select("status, starts_at, expires_at")
        .eq("user_id", user.id)
        .order("expires_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("payments")
        .select("id, amount_kes, status, transaction_reference, result_description, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(5)
    ]);
    if (!subscriptionResult.error) setSubscription(subscriptionResult.data as Subscription | null);
    if (!paymentResult.error) setPayments((paymentResult.data ?? []) as Payment[]);
    setLoading(false);
  }, [user.id]);

  useEffect(() => { void refreshAccount(); }, [refreshAccount]);

  const checkPayment = useCallback(async (id: string) => {
    if (!supabase) return;
    setChecking(true);
    const { data, error: queryError } = await supabase.from("payments")
      .select("status, transaction_reference, result_description")
      .eq("user_id", user.id)
      .eq("checkout_request_id", id)
      .maybeSingle();
    setChecking(false);
    if (queryError) {
      setError("Could not check payment status. Please try again.");
      return;
    }
    if (!data) {
      setMessage("Your payment request is being registered. Check again shortly.");
      return;
    }
    if (data.status === "successful") {
      setMessage(data.transaction_reference
        ? `Payment confirmed. M-Pesa receipt: ${data.transaction_reference}. Your 30-day access is active.`
        : "Payment confirmed. Your 30-day access is active.");
      setCheckoutId(null);
      await refreshAccount();
    } else if (data.status === "failed" || data.status === "reversed") {
      setError(data.result_description || "The payment was not completed. You can try again.");
      setCheckoutId(null);
      await refreshAccount();
    } else {
      setMessage("Payment is still pending. Complete the M-Pesa prompt on your phone, then check again.");
    }
  }, [refreshAccount, user.id]);

  useEffect(() => {
    if (!checkoutId) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      void checkPayment(checkoutId);
      if (attempts >= 30) {
        window.clearInterval(timer);
        setMessage("We have not received confirmation yet. You can check the payment status again below.");
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [checkoutId, checkPayment]);

  const startPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const { data, error: invokeError } = await supabase.functions.invoke("darasani-mpesa", {
      body: { phone }
    });
    setBusy(false);
    if (invokeError || data?.error) {
      setError(data?.error || invokeError?.message || "Could not start your M-Pesa payment.");
      return;
    }
    if (!data?.checkoutRequestId) {
      setError("The payment service did not return a checkout reference. Please contact support before retrying.");
      return;
    }
    setCheckoutId(String(data.checkoutRequestId));
    setMessage(data.message || "M-Pesa prompt sent. Enter your PIN on your phone to continue.");
    await refreshAccount();
  };

  const active = subscription?.status === "active" && !!subscription.expires_at &&
    new Date(subscription.expires_at).getTime() > Date.now();

  return <section className="subscription-workspace">
    <div className="page-intro">
      <span className="eyebrow">DARASANI MEMBERSHIP</span>
      <h2>Keep your learning journey going</h2>
      <p>One simple subscription gives you continued access to Darasani's learning tools and resources.</p>
    </div>

    <div className="subscription-grid">
      <article className="subscription-plan">
        <div className="subscription-plan-icon"><CreditCard size={23}/></div>
        <span className="eyebrow">STUDENT & TEACHER SUBSCRIPTION</span>
        <div className="subscription-price">KSh 100 <span>/ 30 days</span></div>
        <p>Full access to Darasani learning resources, practice and progress features.</p>
        <ul>
          <li><CheckCircle2 size={16}/> CBC learning areas and lesson resources</li>
          <li><CheckCircle2 size={16}/> Practice questions and quizzes</li>
          <li><CheckCircle2 size={16}/> AI learning tutor</li>
          <li><CheckCircle2 size={16}/> Saved learning progress</li>
        </ul>
        <div className="subscription-security"><ShieldCheck size={17}/> Payments are processed through Safaricom Daraja</div>
      </article>

      <article className="subscription-payment-card">
        <h3>{active ? "Your membership" : "Pay with M-Pesa"}</h3>
        {loading ? <p>Checking your membership…</p> : active ? <>
          <div className="subscription-status active"><CheckCircle2 size={18}/> Active</div>
          <p>Your Darasani membership is active until <strong>{new Date(subscription!.expires_at!).toLocaleDateString()}</strong>.</p>
          <button className="secondary-button" type="button" onClick={() => void refreshAccount()}><RefreshCw size={15}/> Refresh membership</button>
        </> : <>
          <div className="subscription-status"><Clock3 size={18}/> {subscription?.status === "grace_period" ? "Grace period" : "No active membership"}</div>
          <p>Enter the Kenyan M-Pesa number that should receive the payment prompt.</p>
          <form onSubmit={startPayment} className="subscription-form">
            <label htmlFor="mpesa-phone">M-Pesa phone number</label>
            <div className="phone-input"><Smartphone size={18}/><input id="mpesa-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0712345678" value={phone} onChange={event => setPhone(event.target.value)} required minLength={10} maxLength={13}/></div>
            <button className="primary-button" type="submit" disabled={busy || !!checkoutId}>{busy ? "Sending prompt…" : checkoutId ? "Payment awaiting confirmation" : "Pay KSh 100"} </button>
          </form>
        </>}
        {message && <p className="subscription-message" role="status">{message}</p>}
        {error && <p className="subscription-error" role="alert"><AlertCircle size={16}/> {error}</p>}
        {checkoutId && <button className="secondary-button" type="button" disabled={checking} onClick={() => void checkPayment(checkoutId)}>{checking ? "Checking…" : "Check payment status"}</button>}
        <p className="subscription-note">This checkout is currently connected to the Daraja sandbox. Sandbox prompts and payments are tests, not live charges.</p>
      </article>
    </div>

    <div className="subscription-history">
      <div className="section-heading"><div><span className="eyebrow">ACCOUNT</span><h2>Recent payments</h2></div><button className="text-button" onClick={() => void refreshAccount()}><RefreshCw size={14}/> Refresh</button></div>
      {loading ? <p>Loading payment history…</p> : payments.length ? payments.map(payment => <article key={payment.id}>
        <div><strong>KSh {Number(payment.amount_kes).toLocaleString()}</strong><span>{new Date(payment.created_at).toLocaleString()}</span></div>
        <div className="payment-history-status"><span className={payment.status === "successful" ? "successful" : payment.status === "failed" ? "failed" : ""}>{payment.status.replace("_", " ")}</span>{payment.transaction_reference && <small>{payment.transaction_reference}</small>}</div>
      </article>) : <p>No payments have been recorded yet.</p>}
    </div>
    <p className="subscription-greeting">Signed in as {fullName || user.email || "Darasani learner"}.</p>
  </section>;
}
