import { useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { AlertCircle, CheckCircle2, Clock3, CreditCard, LoaderCircle, Smartphone } from "lucide-react";
import { supabase } from "./lib/supabase";

type Props = { user: User | null; onSignIn: () => void };
type PaymentState = "idle" | "starting" | "pending" | "success" | "failed";
type Subscription = { status: string; starts_at: string | null; expires_at: string | null };

function formatDate(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium" }).format(date);
}

export default function BillingWorkspace({ user, onSignIn }: Props) {
  const [phone, setPhone] = useState("");
  const [paymentState, setPaymentState] = useState<PaymentState>("idle");
  const [checkoutRequestId, setCheckoutRequestId] = useState<string | null>(null);
  const [paymentMessage, setPaymentMessage] = useState("");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);

  const loadSubscription = async () => {
    if (!supabase || !user) return;
    setSubscriptionLoading(true);
    setSubscriptionError(null);
    const { data, error } = await supabase.from("subscriptions")
      .select("status, starts_at, expires_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      setSubscriptionError("We could not load your subscription status. Please refresh and try again.");
    } else {
      setSubscription(data as Subscription | null);
    }
    setSubscriptionLoading(false);
  };

  useEffect(() => {
    void loadSubscription();
    // Refresh the subscription whenever the signed-in account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    const client = supabase;
    if (!client || !user || !checkoutRequestId || paymentState !== "pending") return;
    let active = true;
    const checkPayment = async () => {
      const { data, error } = await client.from("payments")
        .select("status, transaction_reference, result_description")
        .eq("checkout_request_id", checkoutRequestId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!active || error || !data) return;
      if (data.status === "successful") {
        setPaymentState("success");
        setPaymentMessage(data.transaction_reference
          ? `Payment confirmed. M-Pesa receipt: ${data.transaction_reference}`
          : "Payment confirmed. Your subscription is now active.");
        await loadSubscription();
      } else if (data.status === "failed" || data.status === "reversed") {
        setPaymentState("failed");
        setPaymentMessage(data.result_description || "The payment was not completed. You can try again.");
      }
    };
    void checkPayment();
    const interval = window.setInterval(() => { void checkPayment(); }, 4000);
    return () => { active = false; window.clearInterval(interval); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, checkoutRequestId, paymentState]);

  const startPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user || paymentState === "starting" || paymentState === "pending") return;
    const normalized = phone.replace(/[\s-]/g, "");
    if (!/^(?:0[17]\d{8}|\+?254[17]\d{8})$/.test(normalized)) {
      setPaymentState("failed");
      setPaymentMessage("Enter a valid Kenyan M-Pesa number, such as 0712345678 or 254712345678.");
      return;
    }
    setPaymentState("starting");
    setPaymentMessage("");
    setCheckoutRequestId(null);
    try {
      const { data, error } = await supabase.functions.invoke("darasani-mpesa", {
        body: { phone: normalized },
      });
      if (error) {
        const context = (error as unknown as { context?: Response }).context;
        if (context) {
          const details = await context.clone().json().catch(() => null);
          throw new Error(details?.error || error.message);
        }
        throw error;
      }
      if (!data?.ok || typeof data.checkoutRequestId !== "string") {
        throw new Error(typeof data?.error === "string" ? data.error : "Darasani could not start the payment. Please try again.");
      }
      setCheckoutRequestId(data.checkoutRequestId);
      setPaymentState("pending");
      setPaymentMessage(data.message || "Payment prompt sent. Check your phone and enter your M-Pesa PIN to complete the sandbox payment.");
    } catch (cause) {
      setPaymentState("failed");
      setPaymentMessage(cause instanceof Error ? cause.message : "We could not start the payment. Please try again.");
    }
  };

  const active = (subscription?.status === "active" || subscription?.status === "grace_period") && (!subscription.expires_at || new Date(subscription.expires_at).getTime() > Date.now());
  const pending = paymentState === "pending";

  return <section className="billing-workspace">
    <div className="page-intro">
      <span className="eyebrow">DARASANI MEMBERSHIP</span>
      <h2>Subscription & payments</h2>
      <p>One simple monthly plan gives students and teachers full access to Darasani.</p>
    </div>

    <div className="billing-layout">
      <article className="billing-plan">
        <div className="billing-plan-top">
          <span className="billing-plan-icon"><CreditCard size={21}/></span>
          <span className="billing-plan-label">MONTHLY ACCESS</span>
        </div>
        <h3>Darasani Full Access</h3>
        <p>Learning areas, lesson resources, practice questions, quizzes, progress tracking and learning tools.</p>
        <div className="billing-price"><strong>KSh 100</strong><span>/ 30 days</span></div>
        <ul>
          <li><CheckCircle2 size={16}/> All available learning areas</li>
          <li><CheckCircle2 size={16}/> Practice and revision quizzes</li>
          <li><CheckCircle2 size={16}/> AI learning tutor and progress tracking</li>
          <li><CheckCircle2 size={16}/> Darasani Community features</li>
        </ul>
        {user ? <div className={active ? "billing-current active" : "billing-current"}>
          <strong>{subscriptionLoading ? "Checking subscription…" : active ? "Subscription active" : "No active subscription"}</strong>
          {subscription?.expires_at && <span> {active ? "Renews / expires" : "Last expiry"}: {formatDate(subscription.expires_at)}</span>}
        </div> : <div className="billing-current"><strong>Sign in to subscribe</strong><span>Your subscription is linked to your Darasani account.</span></div>}
        {subscriptionError && <p className="billing-error" role="alert">{subscriptionError}</p>}
      </article>

      <article className="billing-payment">
        <div className="billing-payment-heading">
          <span className="billing-plan-icon"><Smartphone size={21}/></span>
          <div><h3>Pay with M-Pesa</h3><p>Secure STK Push to your phone</p></div>
        </div>
        {!user ? <div className="billing-login">
          <p>Sign in to your Darasani account before starting a subscription payment.</p>
          <button className="primary-button" onClick={onSignIn}>Sign in to continue</button>
        </div> : <>
          <form className="billing-form" onSubmit={startPayment}>
            <label htmlFor="billing-phone">M-Pesa phone number</label>
            <input id="billing-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={event => setPhone(event.target.value)} placeholder="0712 345 678" required disabled={pending || paymentState === "starting"}/>
            <span className="billing-field-hint">Use the number that should receive the M-Pesa payment prompt.</span>
            <button className="primary-button" type="submit" disabled={paymentState === "starting" || pending || subscriptionLoading}>
              {paymentState === "starting" ? <><LoaderCircle size={16} className="billing-spin"/> Starting payment…</> : pending ? <><LoaderCircle size={16} className="billing-spin"/> Waiting for M-Pesa…</> : "Pay KSh 100"}
            </button>
          </form>
          {paymentState === "pending" && <div className="billing-alert waiting" role="status"><Clock3 size={18}/><div><strong>Payment request sent</strong><p>{paymentMessage}</p><small>Keep this page open. Darasani checks for confirmation automatically.</small></div></div>}
          {paymentState === "success" && <div className="billing-alert success" role="status"><CheckCircle2 size={18}/><div><strong>Payment successful</strong><p>{paymentMessage}</p><small>Your 30-day subscription has been activated.</small></div></div>}
          {paymentState === "failed" && <div className="billing-alert error" role="alert"><AlertCircle size={18}/><div><strong>Payment not completed</strong><p>{paymentMessage}</p><button type="button" className="text-button" onClick={() => {setPaymentState("idle");setPaymentMessage("");setCheckoutRequestId(null);}}>Try again</button></div></div>}
        </>}
        <div className="billing-sandbox-note"><strong>Sandbox testing is enabled.</strong> This currently uses Safaricom's test environment. It does not charge real money or send funds to your I&amp;M Bank account. Live payments require Daraja production approval and live credentials.</div>
      </article>
    </div>
    <p className="billing-support-note">Parents and guardians can access their linked child's learning reports free of charge. The monthly plan applies to student and teacher accounts.</p>
  </section>;
}
