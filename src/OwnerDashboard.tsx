import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, BookOpen, CreditCard, GraduationCap, LogOut, RefreshCw, ShieldCheck, Users, Wallet } from "lucide-react";
import { supabase } from "./lib/supabase";
import "./OwnerDashboard.css";

type Tab = "overview" | "users" | "payments" | "subscriptions" | "activity";
type UserRow = { id: string; full_name: string | null; username: string | null; email: string | null; role: string | null; grade: number | null; created_at: string };
type PaymentRow = { id: string; user_id: string; full_name: string | null; email: string | null; amount_kes: number; provider: string | null; transaction_reference: string | null; status: string; created_at: string };
type SubscriptionRow = { id: string; user_id: string; full_name: string | null; email: string | null; status: string; starts_at: string | null; expires_at: string | null; created_at: string };
type ActivityRow = { id: string; actor_id: string | null; action: string; target_type: string | null; target_id: string | null; details: Record<string, unknown> | null; created_at: string };
type DashboardData = {
  overview: Record<string, number>;
  recent_users: UserRow[];
  recent_payments: PaymentRow[];
  recent_subscriptions: SubscriptionRow[];
  recent_activity: ActivityRow[];
};

const tabs: { id: Tab; label: string; icon: typeof Activity }[] = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "users", label: "Users", icon: Users },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "subscriptions", label: "Subscriptions", icon: Wallet },
  { id: "activity", label: "Audit activity", icon: ShieldCheck },
];
const number = (value: unknown) => Number(value ?? 0).toLocaleString("en-KE");
const kes = (value: unknown) => new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 2 }).format(Number(value ?? 0));
const date = (value?: string | null) => value ? new Date(value).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function OwnerDashboard({ fullName, onSignOut }: { fullName: string; onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    if (!supabase) { setError("The database connection is not configured."); setLoading(false); return; }
    setLoading(true); setError(null);
    const { data: result, error: requestError } = await supabase.rpc("darasani_owner_dashboard");
    if (requestError) {
      setError(requestError.message);
      setData(null);
    } else {
      setData(result as DashboardData);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const users = useMemo(() => (data?.recent_users ?? []).filter(row =>
    [row.full_name, row.username, row.email, row.role, row.grade ? `Grade ${row.grade}` : ""].join(" ").toLowerCase().includes(filter.toLowerCase())
  ), [data, filter]);
  const payments = useMemo(() => (data?.recent_payments ?? []).filter(row =>
    [row.full_name, row.email, row.transaction_reference, row.provider, row.status].join(" ").toLowerCase().includes(filter.toLowerCase())
  ), [data, filter]);
  const subscriptions = useMemo(() => (data?.recent_subscriptions ?? []).filter(row =>
    [row.full_name, row.email, row.status].join(" ").toLowerCase().includes(filter.toLowerCase())
  ), [data, filter]);
  const overview = data?.overview ?? {};
  const cards = [
    { label: "Registered users", value: number(overview.total_users), detail: `+${number(overview.new_users_7d)} in 7 days`, icon: Users },
    { label: "Confirmed revenue", value: kes(overview.revenue_kes), detail: `${number(overview.successful_payments)} successful payments`, icon: Wallet },
    { label: "Active subscriptions", value: number(overview.active_subscriptions), detail: `${number(overview.expired_subscriptions)} expired`, icon: CreditCard },
    { label: "Learning resources", value: number(overview.learning_resources), detail: `${number(overview.published_questions)} published questions`, icon: BookOpen },
  ];

  return <div className="owner-shell">
    <aside className="owner-sidebar">
      <div className="owner-brand"><span className="owner-brand-mark"><ShieldCheck size={22}/></span><div><strong>Darasani</strong><small>Owner Console</small></div></div>
      <div className="owner-access"><span className="owner-live-dot"/> SUPER ADMIN <small>Private owner access</small></div>
      <nav aria-label="Owner dashboard navigation">
        {tabs.map(item => { const Icon = item.icon; return <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => { setTab(item.id); setFilter(""); }}><Icon size={18}/>{item.label}</button>; })}
      </nav>
      <div className="owner-sidebar-bottom"><span>{fullName}</span><small>Master administrator</small><button onClick={onSignOut}><LogOut size={16}/> Sign out</button></div>
    </aside>
    <main className="owner-main">
      <header className="owner-topbar"><div><span className="owner-kicker">DARASANI CBC · PRIVATE ADMINISTRATION</span><h1>{tabs.find(item => item.id === tab)?.label}</h1><p>Monitor platform operations and account activity.</p></div><button className="owner-refresh" onClick={() => void load()} disabled={loading}><RefreshCw size={16} className={loading ? "owner-spin" : ""}/> Refresh data</button></header>
      {error && <div className="owner-error" role="alert"><strong>Dashboard data could not be loaded.</strong><span>{error}</span><button onClick={() => void load()}>Try again</button></div>}
      {loading && !data ? <div className="owner-loading">Loading secure owner dashboard…</div> : data && <>
        {tab === "overview" && <>
          <section className="owner-stat-grid">{cards.map(card => { const Icon = card.icon; return <article className="owner-stat-card" key={card.label}><span><Icon size={19}/></span><small>{card.label}</small><strong>{card.value}</strong><p>{card.detail}</p></article>; })}</section>
          <section className="owner-overview-grid">
            <article className="owner-panel"><div className="owner-panel-heading"><div><span className="owner-kicker">ACCOUNTS</span><h2>User breakdown</h2></div><button onClick={() => setTab("users")}>View users →</button></div>
              <div className="owner-breakdown"><div><span>Students</span><strong>{number(overview.students)}</strong></div><div><span>Teachers</span><strong>{number(overview.teachers)}</strong></div><div><span>Parents</span><strong>{number(overview.parents)}</strong></div></div>
              <p className="owner-muted">{number(overview.new_users_30d)} new accounts in the last 30 days.</p>
            </article>
            <article className="owner-panel"><div className="owner-panel-heading"><div><span className="owner-kicker">PAYMENT HEALTH</span><h2>Transaction summary</h2></div><button onClick={() => setTab("payments")}>View payments →</button></div>
              <div className="owner-breakdown"><div><span>Successful</span><strong>{number(overview.successful_payments)}</strong></div><div><span>Pending</span><strong>{number(overview.pending_payments)}</strong></div><div><span>Failed</span><strong>{number(overview.failed_payments)}</strong></div></div>
              <p className="owner-muted">Revenue includes confirmed successful payments only.</p>
            </article>
          </section>
          <section className="owner-panel owner-content-panel"><div className="owner-panel-heading"><div><span className="owner-kicker">LEARNING PLATFORM</span><h2>Content and engagement</h2></div><GraduationCap size={21}/></div>
            <div className="owner-metric-list"><span>Learning areas <b>{number(overview.published_learning_areas)} published / {number(overview.learning_areas)} total</b></span><span>Topics <b>{number(overview.published_topics)} published / {number(overview.topics)} total</b></span><span>Questions <b>{number(overview.published_questions)} published / {number(overview.questions)} total</b></span><span>Student practice attempts <b>{number(overview.practice_attempts)}</b></span><span>Assessments <b>{number(overview.assessments)}</b></span><span>AI tutor usage records <b>{number(overview.ai_usage_records)}</b></span></div>
          </section>
        </>}
        {tab === "users" && <section className="owner-panel"><div className="owner-panel-heading"><div><span className="owner-kicker">ACCOUNT DIRECTORY</span><h2>Latest registered users</h2></div><span>{number(overview.total_users)} total accounts</span></div><input className="owner-search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Search name, email, username or role…"/><div className="owner-table-wrap"><table><thead><tr><th>Name</th><th>Email / username</th><th>Role</th><th>Grade</th><th>Registered</th></tr></thead><tbody>{users.map(row => <tr key={row.id}><td>{row.full_name || "—"}</td><td>{row.email || (row.username ? `@${row.username}` : "—")}</td><td><span className="owner-status">{row.role || "unknown"}</span></td><td>{row.grade ? `Grade ${row.grade}` : "—"}</td><td>{date(row.created_at)}</td></tr>)}{users.length === 0 && <tr><td colSpan={5}>No matching accounts.</td></tr>}</tbody></table></div><p className="owner-muted">Showing the 25 most recently registered accounts. Passwords and login credentials are never displayed.</p></section>}
        {tab === "payments" && <section className="owner-panel"><div className="owner-panel-heading"><div><span className="owner-kicker">FINANCIAL RECORDS</span><h2>Payment transactions</h2></div><strong>{kes(overview.revenue_kes)} confirmed revenue</strong></div><input className="owner-search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Search user, reference, provider or status…"/><div className="owner-table-wrap"><table><thead><tr><th>User</th><th>Amount</th><th>Provider</th><th>Reference</th><th>Status</th><th>Date</th></tr></thead><tbody>{payments.map(row => <tr key={row.id}><td>{row.full_name || row.email || row.user_id}</td><td>{kes(row.amount_kes)}</td><td>{row.provider || "—"}</td><td>{row.transaction_reference || "—"}</td><td><span className={`owner-status ${row.status.toLowerCase()}`}>{row.status}</span></td><td>{date(row.created_at)}</td></tr>)}{payments.length === 0 && <tr><td colSpan={6}>No payment records found.</td></tr>}</tbody></table></div><p className="owner-muted">Revenue is calculated from successful, succeeded, completed or paid transactions only.</p></section>}
        {tab === "subscriptions" && <section className="owner-panel"><div className="owner-panel-heading"><div><span className="owner-kicker">ACCESS CONTROL</span><h2>Subscriptions</h2></div><span>{number(overview.active_subscriptions)} currently active</span></div><input className="owner-search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Search user or status…"/><div className="owner-table-wrap"><table><thead><tr><th>User</th><th>Status</th><th>Starts</th><th>Expires</th><th>Created</th></tr></thead><tbody>{subscriptions.map(row => <tr key={row.id}><td>{row.full_name || row.email || row.user_id}</td><td><span className={`owner-status ${row.status.toLowerCase()}`}>{row.status}</span></td><td>{date(row.starts_at)}</td><td>{date(row.expires_at)}</td><td>{date(row.created_at)}</td></tr>)}{subscriptions.length === 0 && <tr><td colSpan={5}>No subscription records found.</td></tr>}</tbody></table></div></section>}
        {tab === "activity" && <section className="owner-panel"><div className="owner-panel-heading"><div><span className="owner-kicker">SECURITY AND ADMINISTRATION</span><h2>Audit log</h2></div><span>{number(data.recent_activity.length)} recent records</span></div><div className="owner-activity-list">{data.recent_activity.map(item => <article key={item.id}><span className="owner-activity-icon"><Activity size={17}/></span><div><strong>{item.action}</strong><p>{item.target_type || "System"}{item.target_id ? ` · ${item.target_id}` : ""}</p><small>{date(item.created_at)} · Actor: {item.actor_id || "System"}</small></div></article>)}{data.recent_activity.length === 0 && <p className="owner-muted">No audit events have been recorded yet.</p>}</div></section>}
      </>}
      <footer className="owner-footer"><ShieldCheck size={15}/> Private owner console · All privileged data is verified server-side.</footer>
    </main>
  </div>;
}
