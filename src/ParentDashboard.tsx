import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { FormEvent } from "react";
import { Activity, ArrowLeft, BookOpen, CheckCircle2, GraduationCap, Link2, LogOut, RefreshCw, Search, Users, MessageCircle } from "lucide-react";
import CommunityWorkspace from "./CommunityWorkspace";
import { supabase } from "./lib/supabase";

type ParentProfile = { id: string; full_name: string; username: string | null; role: string; grade: number | null; student_code?: string | null };
type Student = { student_id: string; full_name: string; grade: number | null; student_code: string; linked_at: string | null };
type LinkRequest = { student_name: string; grade: number | null; status: string; requested_at: string };
type Attempt = { id: string; student_id: string; grade: number; mode: string; score: number; total_questions: number; completed_at: string; learning_areas: { name: string } | null };

export default function ParentDashboard({ fullName, user, profile, onSignOut }: { fullName: string; user: User; profile: ParentProfile; onSignOut: () => void }) {
  const [activeTab, setActiveTab] = useState<"overview" | "community">("overview");
  const [studentCode, setStudentCode] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [requests, setRequests] = useState<LinkRequest[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [selectedStudent, setSelectedStudent] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Database is not configured."); setLoading(false); return; }
    setLoading(true); setError("");
    const [studentResult, requestResult] = await Promise.all([
      supabase.rpc("get_parent_students"),
      supabase.rpc("get_parent_link_requests"),
    ]);
    if (studentResult.error) { setError(studentResult.error.message); setStudents([]); setLoading(false); return; }
    if (requestResult.error) { setError(requestResult.error.message); setLoading(false); return; }
    const nextStudents = (studentResult.data ?? []) as Student[];
    setStudents(nextStudents);
    setRequests((requestResult.data ?? []) as LinkRequest[]);
    if (nextStudents.length) {
      const { data, error: attemptError } = await supabase.from("student_practice_attempts")
        .select("id,student_id,grade,mode,score,total_questions,completed_at,learning_areas(name)")
        .in("student_id", nextStudents.map(s => s.student_id))
        .order("completed_at", { ascending: false }).limit(200);
      if (attemptError) setError(attemptError.message);
      else setAttempts((data ?? []) as unknown as Attempt[]);
    } else setAttempts([]);
    setLastUpdated(new Date());
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const requestLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !studentCode.trim()) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: requestError } = await supabase.rpc("request_student_link", { p_student_code: studentCode.trim().toUpperCase() });
    setBusy(false);
    if (requestError) { setError(requestError.message); return; }
    const result = data as { student_name?: string; grade?: number; status?: string } | null;
    setNotice(result?.status === "approved"
      ? `${result.student_name ?? "Student"} is already linked to your account.`
      : `Connection request sent for ${result?.student_name ?? "the student"} (Grade ${result?.grade ?? "—"}). The student must approve the request before you can view reports.`);
    setStudentCode("");
    await loadData();
  };

  const visibleStudents = selectedStudent === "all" ? students : students.filter(s => s.student_id === selectedStudent);
  const visibleIds = new Set(visibleStudents.map(s => s.student_id));
  const visibleAttempts = attempts.filter(a => visibleIds.has(a.student_id));
  const average = visibleAttempts.length
    ? Math.round(visibleAttempts.reduce((sum, a) => sum + (a.score / Math.max(a.total_questions, 1)) * 100, 0) / visibleAttempts.length)
    : 0;

  return <div className="parent-dashboard">
    <header className="parent-header">
      <div><span className="eyebrow">DARASANI CBC · FAMILY ACCESS</span><h1>Parent portal</h1><p>Welcome, {fullName}. Follow your children's learning progress.</p></div>
      <div className="parent-header-actions" style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}><button className="top-action-button" onClick={() => void loadData()} disabled={loading} aria-label="Refresh parent portal data"><RefreshCw size={16} className={loading ? "refresh-spinning" : ""}/><span>{loading ? "Refreshing…" : "Refresh"}</span></button><button className="top-action-button" onClick={onSignOut} aria-label="Back to account selection"><ArrowLeft size={16}/> <span>Back</span></button><button className="top-action-button" onClick={onSignOut}><LogOut size={16}/> <span>Sign out</span></button></div>
    </header>

    <nav className="parent-tabs" aria-label="Parent portal sections"><button type="button" className={activeTab === "overview" ? "active" : ""} onClick={() => setActiveTab("overview")}><Activity size={17}/> Learning overview</button><button type="button" className={activeTab === "community" ? "active" : ""} onClick={() => setActiveTab("community")}><MessageCircle size={17}/> Community</button></nav>

    {activeTab === "community" ? <section className="parent-community-section"><CommunityWorkspace user={user} profile={profile} /></section> : <>
    <section className="parent-link-card">
      <div className="parent-card-icon"><Link2 size={22}/></div>
      <div className="parent-link-copy"><h2>Connect a student</h2><p>Enter the unique Darasani Student ID shared by your child. A connection request must be approved before reports become visible.</p></div>
      <form onSubmit={requestLink}>
        <label htmlFor="parent-student-code">Student ID</label>
        <div className="parent-code-input"><input id="parent-student-code" value={studentCode} onChange={e => setStudentCode(e.target.value.toUpperCase())} placeholder="e.g. DRS-12AB34CD" maxLength={12} required/><button className="primary-button" type="submit" disabled={busy || !studentCode.trim()}><Search size={16}/>{busy ? "Sending…" : "Find student"}</button></div>
      </form>
      {error && <p className="parent-error" role="alert">{error}</p>}
      {notice && <p className="parent-notice" role="status">{notice}</p>}
    </section>

    <section className="parent-section">
      <div className="section-heading"><div><span className="eyebrow">FAMILY OVERVIEW</span><h2>Connected students</h2></div>{lastUpdated && <span className="parent-refresh-time">Updated {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}</div>
      {loading ? <p>Loading parent portal…</p> : students.length === 0 ? <div className="parent-empty"><Users size={28}/><strong>No students linked yet</strong><span>Enter a student's unique ID above. Their reports will appear here after approval.</span></div> : <>
        <div className="parent-student-picker">
          <button className={selectedStudent === "all" ? "active" : ""} onClick={() => setSelectedStudent("all")}>All students</button>
          {students.map(student => <button key={student.student_id} className={selectedStudent === student.student_id ? "active" : ""} onClick={() => setSelectedStudent(student.student_id)}>{student.full_name}</button>)}
        </div>
        <div className="parent-stats">
          <article><Users/><strong>{visibleStudents.length}</strong><span>Connected students</span></article>
          <article><Activity/><strong>{visibleAttempts.length}</strong><span>Recorded assessments</span></article>
          <article><CheckCircle2/><strong>{average}%</strong><span>Average score</span></article>
        </div>
        <div className="parent-student-grid">
          {visibleStudents.map(student => {
            const rows = attempts.filter(a => a.student_id === student.student_id);
            const avg = rows.length ? Math.round(rows.reduce((sum, a) => sum + (a.score / Math.max(a.total_questions, 1)) * 100, 0) / rows.length) : 0;
            return <article className="parent-student-card" key={student.student_id}>
              <div className="parent-student-avatar"><GraduationCap size={21}/></div>
              <div><strong>{student.full_name}</strong><span>Grade {student.grade ?? "—"} · {student.student_code}</span></div>
              <div className="parent-student-result"><b>{rows.length}</b><span>Assessments</span><b>{avg}%</b><span>Average</span></div>
            </article>;
          })}
        </div>
        <div className="section-heading"><div><span className="eyebrow">LEARNING RECORD</span><h2>Recent assessment results</h2></div></div>
        {visibleAttempts.length ? <div className="progress-history">{visibleAttempts.slice(0, 40).map(row => <article key={row.id}><div><strong>{students.find(s => s.student_id === row.student_id)?.full_name} · {row.learning_areas?.name ?? "Learning area"}</strong><span>{row.mode === "quiz" ? "Quiz" : "Practice"} · Grade {row.grade} · {new Date(row.completed_at).toLocaleDateString()}</span></div><b>{row.score}/{row.total_questions} ({Math.round(row.score / Math.max(row.total_questions, 1) * 100)}%)</b></article>)}</div> : <div className="parent-empty"><BookOpen size={26}/><strong>No assessment results yet</strong><span>Results will appear after a connected student completes a practice session or quiz.</span></div>}
      </>}
    </section>

    <section className="parent-section">
      <div className="section-heading"><div><span className="eyebrow">CONNECTION STATUS</span><h2>Student requests</h2></div></div>
      {requests.length ? <div className="parent-request-list">{requests.map((request, index) => <article key={request.student_name + request.requested_at + index}><div><strong>{request.student_name}</strong><span>Grade {request.grade ?? "—"} · {new Date(request.requested_at).toLocaleDateString()}</span></div><span className={request.status === "approved" ? "parent-status approved" : "parent-status"}>{request.status}</span></article>)}</div> : <p className="parent-muted">No connection requests yet.</p>}
    </section>
    <p className="parent-privacy-note">Student reports remain private until the student approves your connection request. Parent access is free.</p>
    </>}
  </div>;
}
