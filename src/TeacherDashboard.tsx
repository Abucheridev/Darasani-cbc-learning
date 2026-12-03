import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Activity, BookOpen, Brain, Bell, Check, ChevronRight, ClipboardList, GraduationCap, CreditCard,
  LayoutDashboard, LogOut, Plus, RefreshCw, Sparkles, Users, Settings, Moon, Sun
} from "lucide-react";
import { supabase } from "./lib/supabase";
import CommunityWorkspace from "./CommunityWorkspace";
import SubscriptionCheckout from "./SubscriptionCheckout";

type Tab = "overview" | "classes" | "assignments" | "resources" | "progress" | "assistant" | "membership" | "community" | "settings";
type ClassGroup = { id: string; name: string; description: string | null; grade: number | null; class_code: string; learning_area_id: string | null; created_at: string };
type Member = { id: string; group_id: string; student_id: string; status: string; joined_at: string };
type Area = { id: string; name: string; grade: number; is_published: boolean };
type Topic = { id: string; title: string; learning_area_id: string; is_published: boolean };
type Resource = { id: string; topic_id: string; title: string; content: string | null; resource_type: string; resource_url: string | null; is_published: boolean; created_at: string };
type Assessment = { id: string; title: string; description: string | null; learning_area_id: string; time_limit_minutes: number | null; is_published: boolean; created_at: string };
type Progress = { attempt_id?: string | null; class_id: string; class_name: string; grade: number; student_id: string; student_name: string; student_username: string | null; assessment_title: string; due_at: string | null; assigned_at: string; score: number | null; total_questions: number; completed_at: string | null; submission_status: string };

const tabs: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "classes", label: "My classes", icon: Users },
  { id: "assignments", label: "Assignments", icon: ClipboardList },
  { id: "resources", label: "Learning resources", icon: BookOpen },
  { id: "progress", label: "Student progress", icon: Activity },
  { id: "assistant", label: "AI teaching assistant", icon: Brain },
  { id: "membership", label: "Membership", icon: CreditCard },
  { id: "community", label: "Community", icon: Users },
  { id: "settings", label: "Profile & settings", icon: Settings },
];

const messageOf = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Please try again.";

export default function TeacherDashboard({ user, fullName, onSignOut }: { user: User; fullName: string; onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [communityNotificationsRequest, setCommunityNotificationsRequest] = useState(0);
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [resourceTopics, setResourceTopics] = useState<Topic[]>([]);
  const [aiTopics, setAiTopics] = useState<Topic[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [displayName, setDisplayName] = useState(fullName);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem("darasani-teacher-theme");
      return saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch { return false; }
  });

  useEffect(() => {
    try { window.localStorage.setItem("darasani-teacher-theme", darkMode ? "dark" : "light"); } catch { /* Theme still works for this session. */ }
  }, [darkMode]);

  const [className, setClassName] = useState("");
  const [classDescription, setClassDescription] = useState("");
  const [classGrade, setClassGrade] = useState("6");
  const [classArea, setClassArea] = useState("");

  const [assignmentClass, setAssignmentClass] = useState("");
  const [assignmentAssessment, setAssignmentAssessment] = useState("");
  const [assignmentDue, setAssignmentDue] = useState("");

  const [resourceArea, setResourceArea] = useState("");
  const [resourceTopic, setResourceTopic] = useState("");
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceType, setResourceType] = useState("notes");
  const [resourceContent, setResourceContent] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");

  const [aiAction, setAiAction] = useState<"notes" | "questions" | "improve">("notes");
  const [aiArea, setAiArea] = useState("");
  const [aiTopic, setAiTopic] = useState("");
  const [aiTitle, setAiTitle] = useState("");
  const [aiLanguage, setAiLanguage] = useState<"en" | "sw">("en");
  const [aiDifficulty, setAiDifficulty] = useState("Mixed");
  const [aiCount, setAiCount] = useState("10");
  const [aiDraft, setAiDraft] = useState("");
  const [aiGenerated, setAiGenerated] = useState("");
  const [aiClass, setAiClass] = useState("");
  const [aiTimeLimit, setAiTimeLimit] = useState("30");

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Database is not configured."); setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const [classResult, areaResult, resourceResult, assessmentResult] = await Promise.all([
        supabase.from("class_groups").select("id,name,description,grade,class_code,learning_area_id,created_at").eq("teacher_id", user.id).order("created_at", { ascending: false }),
        supabase.from("learning_areas").select("id,name,grade,is_published").eq("is_published", true).order("grade").order("name"),
        supabase.from("learning_resources").select("id,topic_id,title,content,resource_type,resource_url,is_published,created_at").eq("author_id", user.id).order("created_at", { ascending: false }).limit(100),
        supabase.from("assessments").select("id,title,description,learning_area_id,time_limit_minutes,is_published,created_at").eq("creator_id", user.id).order("created_at", { ascending: false }).limit(100),
      ]);
      if (classResult.error) throw classResult.error;
      if (areaResult.error) throw areaResult.error;
      if (resourceResult.error) throw resourceResult.error;
      if (assessmentResult.error) throw assessmentResult.error;
      const nextClasses = (classResult.data ?? []) as ClassGroup[];
      setClasses(nextClasses);
      setAreas((areaResult.data ?? []) as Area[]);
      setResources((resourceResult.data ?? []) as Resource[]);
      setAssessments((assessmentResult.data ?? []) as Assessment[]);
      const ids = nextClasses.map(item => item.id);
      if (ids.length) {
        const memberResult = await supabase.from("class_group_members").select("id,group_id,student_id,status,joined_at").in("group_id", ids).order("joined_at", { ascending: false });
        if (memberResult.error) throw memberResult.error;
        setMembers((memberResult.data ?? []) as Member[]);
      } else setMembers([]);
      const progressResult = await supabase.rpc("get_teacher_student_progress");
      if (progressResult.error) throw progressResult.error;
      setProgress((progressResult.data ?? []) as Progress[]);
    } catch (e) { setError(messageOf(e)); }
    finally { setLoading(false); }
  }, [user.id]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    if (!supabase || !resourceArea) { setResourceTopics([]); return; }
    let active = true;
    void supabase.from("topics").select("id,title,learning_area_id,is_published")
      .eq("learning_area_id", resourceArea).eq("is_published", true).order("sort_order")
      .then(({ data, error: topicError }) => {
        if (!active) return;
        if (topicError) setError(topicError.message);
        setResourceTopics((data ?? []) as Topic[]);
      });
    return () => { active = false; };
  }, [resourceArea]);

  useEffect(() => {
    if (!supabase || !aiArea) return;
    let active = true;
    void supabase.from("topics").select("id,title,learning_area_id,is_published")
      .eq("learning_area_id", aiArea).eq("is_published", true).order("sort_order")
      .then(({ data, error: topicError }) => {
        if (!active) return;
        if (topicError) setError(topicError.message);
        setAiTopics((data ?? []) as Topic[]);
      });
    return () => { active = false; };
  }, [aiArea]);

  const membersByClass = useMemo(() => classes.map(group => ({
    ...group,
    people: members.filter(member => member.group_id === group.id),
  })), [classes, members]);

  const createClass = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !className.trim()) return;
    setBusy(true); setError(""); setNotice("");
    const classCode = Math.random().toString(36).slice(2, 8).toUpperCase();
    const { error: insertError } = await supabase.from("class_groups").insert({
      teacher_id: user.id, name: className.trim(), description: classDescription.trim() || null,
      grade: Number(classGrade), learning_area_id: classArea || null, class_code: classCode,
    });
    setBusy(false);
    if (insertError) { setError(insertError.message); return; }
    setClassName(""); setClassDescription(""); setClassArea("");
    setNotice("Class created. Share its class code with your learners.");
    await loadData();
  };

  const updateMember = async (member: Member) => {
    if (!supabase) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("class_group_members").update({ status }).eq("id", member.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else { setNotice("Student approved."); await loadData(); }
  };

  const removeMember = async (member: Member) => {
    if (!supabase || !window.confirm("Remove this learner from the class? They will lose access to its assigned work.")) return;
    setBusy(true); setError("");
    const { error: deleteError } = await supabase.from("class_group_members").delete().eq("id", member.id);
    setBusy(false);
    if (deleteError) setError(deleteError.message);
    else { setNotice("Learner removed from the class."); await loadData(); }
  };

  const removeClass = async (group: ClassGroup) => {
    if (!supabase || !window.confirm("Delete this class? Its class assignments and membership records will also be deleted.")) return;
    setBusy(true); setError("");
    const { error: deleteError } = await supabase.from("class_groups").delete().eq("id", group.id);
    setBusy(false);
    if (deleteError) setError(deleteError.message);
    else { setNotice("Class deleted."); await loadData(); }
  };

  const createAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !assignmentClass || !assignmentAssessment) return;
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("class_assignments").insert({
      group_id: assignmentClass, assessment_id: assignmentAssessment, assigned_by: user.id,
      due_at: assignmentDue ? new Date(assignmentDue).toISOString() : null,
    });
    setBusy(false);
    if (insertError) setError(insertError.message);
    else { setNotice("Assessment assigned to the selected class."); setAssignmentDue(""); await loadData(); }
  };

  const saveResource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !resourceTopic || !resourceTitle.trim()) return;
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("learning_resources").insert({
      topic_id: resourceTopic, title: resourceTitle.trim(), content: resourceContent.trim() || null,
      resource_type: resourceType, resource_url: resourceUrl.trim() || null, author_id: user.id, is_published: true,
    });
    setBusy(false);
    if (insertError) setError(insertError.message);
    else { setNotice("Learning resource published."); setResourceTitle(""); setResourceContent(""); setResourceUrl(""); await loadData(); }
  };

  const editResource = async (resource: Resource) => {
    if (!supabase) return;
    const title = window.prompt("Edit resource title", resource.title);
    if (title === null || !title.trim()) return;
    const content = window.prompt("Edit resource content", resource.content ?? "");
    if (content === null) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("learning_resources").update({ title: title.trim(), content }).eq("id", resource.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else { setNotice("Resource updated."); await loadData(); }
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !displayName.trim()) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("profiles").update({ full_name: displayName.trim() }).eq("id", user.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else setNotice("Your teacher profile has been updated.");
  };

  const toggleResource = async (resource: Resource) => {
    if (!supabase) return;
    setBusy(true); setError("");
    const { error: updateError } = await supabase.from("learning_resources").update({ is_published: !resource.is_published }).eq("id", resource.id);
    setBusy(false);
    if (updateError) setError(updateError.message); else await loadData();
  };

  const runAssistant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !aiTopic) return;
    setBusy(true); setError(""); setNotice(""); setAiGenerated("");
    const { data, error: invokeError } = await supabase.functions.invoke("teacher-ai", {
      body: {
        action: aiAction, topic_id: aiTopic, grade: Number(areas.find(a => a.id === aiArea)?.grade ?? classGrade),
        language: aiLanguage, title: aiTitle, content: aiDraft,
        difficulty: aiDifficulty, question_count: Number(aiCount),
      },
    });
    if (invokeError || !data?.generated) {
      setBusy(false); setError(typeof data?.error === "string" ? data.error : invokeError?.message ?? "The AI assistant could not generate content.");
      return;
    }
    const generated = String(data.generated);
    setAiGenerated(generated);
    if (aiAction === "notes") {
      const { error: saveError } = await supabase.from("learning_resources").insert({
        topic_id: aiTopic, title: aiTitle.trim() || String(data.topic ?? "AI-assisted lesson notes"),
        content: generated, resource_type: "notes", author_id: user.id, is_published: true,
      });
      if (saveError) setError("Notes generated but could not be published: " + saveError.message);
      else { setNotice("AI lesson notes generated and published."); await loadData(); }
    } else if (aiAction === "questions") {
      try {
        const parsed = JSON.parse(generated.replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, ""));
        if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("The AI did not return a valid question list.");
        const questionRows = parsed.map((item: Record<string, unknown>) => ({
          topic_id: aiTopic, author_id: user.id, question_text: String(item.question_text ?? ""),
          question_type: String(item.question_type ?? "mcq"), options: Array.isArray(item.options) ? item.options : null,
          correct_answer: String(item.correct_answer ?? ""), explanation: String(item.explanation ?? ""),
          difficulty: ["Beginner","Easy","Intermediate","Advanced"].includes(String(item.difficulty)) ? String(item.difficulty) : (["Beginner","Easy","Intermediate","Advanced"].includes(aiDifficulty) ? aiDifficulty : "Easy"), is_published: true,
        }));
        const { data: insertedQuestions, error: questionError } = await supabase.from("questions").insert(questionRows).select("id");
        if (questionError || !insertedQuestions?.length) throw questionError ?? new Error("Questions could not be saved.");
        const { data: assessment, error: assessmentError } = await supabase.from("assessments").insert({
          learning_area_id: aiArea, creator_id: user.id, title: aiTitle.trim() || String(data.topic ?? "AI-generated assessment"),
          description: "AI-assisted CBC assessment. Review the questions before assigning.", is_published: true,
          time_limit_minutes: Number(aiTimeLimit) || null,
        }).select("id").single();
        if (assessmentError || !assessment) throw assessmentError ?? new Error("Assessment could not be created.");
        const links = insertedQuestions.map((question: { id: string }, index: number) => ({
          assessment_id: assessment.id, question_id: question.id, position: index + 1, points: 1,
        }));
        const { error: linkError } = await supabase.from("assessment_questions").insert(links);
        if (linkError) throw linkError;
        if (aiClass) {
          const { error: assignError } = await supabase.from("class_assignments").insert({
            group_id: aiClass, assessment_id: assessment.id, assigned_by: user.id,
          });
          if (assignError) setError("Assessment created, but assignment failed: " + assignError.message);
          else setNotice("Assessment generated, published and assigned to your selected class.");
        } else setNotice("Assessment and questions generated and published. Assign it to a class when ready.");
        await loadData();
      } catch (e) { setError("Questions were generated but could not be saved completely: " + messageOf(e)); }
    }
    setBusy(false);
  };

  const copyText = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setNotice("Copied to clipboard."); }
    catch { setNotice("Select and copy the class code manually."); }
  };

  const submittedCount = progress.filter(item => item.submission_status === "Submitted").length;

  return <div className={`app teacher-app${darkMode ? " dark" : ""}`} data-theme={darkMode ? "dark" : "light"}>
    <aside className="sidebar teacher-sidebar">
      <div className="brand"><div className="brand-mark"><GraduationCap size={22}/></div><div><strong>Darasani</strong><span>Teacher workspace</span></div></div>
      <div className="nav-label">TEACHING SPACE</div>
      <nav>{tabs.map(({ id, label, icon: Icon }) => <button key={id} className={tab === id ? "nav-item active" : "nav-item"} onClick={() => { setTab(id); setNotice(""); setError(""); }}><Icon size={18}/><span>{label}</span>{tab === id && <i/>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><Sparkles size={18}/><strong>Teach. Inspire. Grow.</strong><p>Support every learner's progress.</p></div><div className="profile-row"><div className="avatar">{displayName.slice(0,1).toUpperCase()}</div><div><strong>{displayName}</strong><span>Teacher account</span></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><span className="eyebrow">DARASANI TEACHER WORKSPACE</span><h1>{tabs.find(item => item.id === tab)?.label}</h1></div><div className="top-actions"><button className="icon-button" onClick={() => setDarkMode(value => !value)} aria-label={darkMode ? "Switch to light theme" : "Switch to dark theme"} title={darkMode ? "Switch to light theme" : "Switch to dark theme"}>{darkMode ? <Sun size={18}/> : <Moon size={18}/>}</button><button className="icon-button" onClick={() => { setCommunityNotificationsRequest(value => value + 1); setTab("community"); }} aria-label="Notifications" title="Community notifications"><Bell size={18}/></button><button className="icon-button" onClick={() => void loadData()} aria-label="Refresh dashboard" title="Refresh dashboard"><RefreshCw size={18}/></button><button className="sign-in" onClick={onSignOut}><LogOut size={15}/> Sign out</button></div></header>
      <div className="content teacher-content">
        {error && <div className="teacher-alert error" role="alert">{error}</div>}
        {notice && <div className="teacher-alert success" role="status"><Check size={16}/>{notice}</div>}
        {loading ? <div className="teacher-loading">Loading your teaching workspace…</div> : <>
          {tab === "overview" && <>
            <div className="teacher-welcome"><div><span className="eyebrow">WELCOME BACK</span><h2>{displayName}</h2><p>Manage your classes, prepare learning materials and follow your learners' progress.</p></div><GraduationCap size={58}/></div>
            <div className="teacher-stat-grid">
              <article><span>My classes</span><strong>{classes.length}</strong><small>Classes you manage</small></article>
              <article><span>Enrolled learners</span><strong>{members.filter(m => m.status === "approved").length}</strong><small>Approved class members</small></article>
              <article><span>Class memberships</span><strong>{members.length}</strong><small>Learners linked to your classes</small></article>
              <article><span>Published resources</span><strong>{resources.filter(r => r.is_published).length}</strong><small>Lesson materials available</small></article>
            </div>
            <div className="teacher-panel"><div className="teacher-panel-heading"><div><span className="eyebrow">QUICK ACCESS</span><h3>Teaching tools</h3></div></div><div className="teacher-quick-grid">
              <button onClick={() => setTab("classes")}><Users/><strong>Manage classes</strong><span>Create classes and manage enrolled learners</span></button>
              <button onClick={() => setTab("assignments")}><ClipboardList/><strong>Assign assessments</strong><span>Set work and due dates</span></button>
              <button onClick={() => setTab("resources")}><BookOpen/><strong>Publish resources</strong><span>Share lesson notes and links</span></button>
              <button onClick={() => setTab("assistant")}><Brain/><strong>AI teaching assistant</strong><span>Draft notes and assessment questions</span></button>
            </div></div>
            <div className="teacher-panel"><div className="teacher-panel-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h3>Latest student submissions</h3></div><button className="text-button" onClick={() => setTab("progress")}>View progress <ChevronRight size={15}/></button></div>
              {progress.length ? <div className="teacher-table-wrap"><table className="teacher-table"><thead><tr><th>Student</th><th>Class</th><th>Assessment</th><th>Status</th></tr></thead><tbody>{progress.slice(0,6).map((row,index)=><tr key={row.attempt_id ?? row.student_id+index}><td>{row.student_name}</td><td>{row.class_name}</td><td>{row.assessment_title}</td><td>{row.submission_status}</td></tr>)}</tbody></table></div> : <p className="teacher-muted">No class assessment activity yet. Create a class and assign an assessment to get started.</p>}
            </div>
          </>}
          {tab === "classes" && <div className="teacher-columns">
            <section className="teacher-panel"><span className="eyebrow">NEW CLASS</span><h3>Create a class group</h3><form className="teacher-form" onSubmit={createClass}>
              <label>Class name<input value={className} onChange={e=>setClassName(e.target.value)} required maxLength={80} placeholder="e.g. Grade 7 Blue"/></label>
              <label>Grade<select value={classGrade} onChange={e=>setClassGrade(e.target.value)}>{[6,7,8,9].map(g=><option key={g} value={g}>Grade {g}</option>)}</select></label>
              <label>Learning area (optional)<select value={classArea} onChange={e=>setClassArea(e.target.value)}><option value="">All learning areas</option>{areas.filter(a=>a.grade===Number(classGrade)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
              <label>Description<textarea value={classDescription} onChange={e=>setClassDescription(e.target.value)} rows={3} maxLength={300} placeholder="A short description for this class"/></label>
              <button className="primary-button" disabled={busy}><Plus size={16}/> Create class</button>
            </form></section>
            <section className="teacher-panel"><span className="eyebrow">YOUR CLASSES</span><h3>Class groups</h3>
              {!membersByClass.length ? <p className="teacher-muted">You have not created any classes yet.</p> : membersByClass.map(group=><article className="teacher-class-card" key={group.id}>
                <div><strong>{group.name}</strong><span>Grade {group.grade ?? "—"} · {group.people.filter(p=>p.status==="approved").length} learners</span></div>
                <div className="teacher-class-code"><span>CLASS CODE</span><strong>{group.class_code}</strong><button className="text-button" onClick={()=>void copyText(group.class_code)}>Copy code</button></div>
                {group.description && <p>{group.description}</p>}
                <div className="teacher-member-list">{group.people.map(person=><div key={person.id}><span>{person.student_id.slice(0,8)}… · {person.status}</span><span className="teacher-inline-actions">{person.status==="pending"&&<button onClick={()=>void updateMember(person)} disabled={busy}>Approve</button>}<button onClick={()=>void removeMember(person)} disabled={busy}>Remove</button></span></div>)}</div>
                <button className="teacher-danger-link" onClick={()=>void removeClass(group)}>Delete class</button>
              </article>)}
            </section>
          </div>}
          {tab === "assignments" && <div className="teacher-columns">
            <section className="teacher-panel"><span className="eyebrow">ASSIGN WORK</span><h3>Assign an assessment</h3><form className="teacher-form" onSubmit={createAssignment}>
              <label>Class<select required value={assignmentClass} onChange={e=>setAssignmentClass(e.target.value)}><option value="">Choose a class</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name} · Grade {c.grade}</option>)}</select></label>
              <label>Assessment<select required value={assignmentAssessment} onChange={e=>setAssignmentAssessment(e.target.value)}><option value="">Choose an assessment</option>{assessments.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
              <label>Due date (optional)<input type="datetime-local" value={assignmentDue} onChange={e=>setAssignmentDue(e.target.value)}/></label>
              <button className="primary-button" disabled={busy||!classes.length||!assessments.length}>Assign to class <ChevronRight size={16}/></button>
            </form><p className="teacher-muted">Create assessments using the AI teaching assistant. Assignments are visible to approved learners in the selected class.</p></section>
            <section className="teacher-panel"><span className="eyebrow">ASSIGNMENT RECORDS</span><h3>Assigned assessments</h3>
              {progress.length ? <div className="teacher-record-list">{Array.from(new Map(progress.map(row=>[row.class_id+row.assessment_title,row])).values()).map(row=><article key={row.class_id+row.assessment_title}><strong>{row.assessment_title}</strong><span>{row.class_name} · Grade {row.grade}</span><small>Due {row.due_at ? new Date(row.due_at).toLocaleString() : "No due date"}</small></article>)}</div> : <p className="teacher-muted">No assessments have been assigned yet.</p>}
            </section>
          </div>}
          {tab === "resources" && <div className="teacher-columns">
            <section className="teacher-panel"><span className="eyebrow">PUBLISH MATERIAL</span><h3>Add a learning resource</h3><form className="teacher-form" onSubmit={saveResource}>
              <label>Learning area<select required value={resourceArea} onChange={e=>{setResourceArea(e.target.value);setResourceTopic("");}}><option value="">Choose a learning area</option>{areas.map(a=><option key={a.id} value={a.id}>Grade {a.grade} · {a.name}</option>)}</select></label>
              <label>Topic<select required value={resourceTopic} onChange={e=>setResourceTopic(e.target.value)}><option value="">Choose a topic</option>{resourceTopics.filter(t=>t.learning_area_id===resourceArea).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
              <label>Title<input required value={resourceTitle} onChange={e=>setResourceTitle(e.target.value)} maxLength={180} placeholder="Resource title"/></label>
              <label>Resource type<select value={resourceType} onChange={e=>setResourceType(e.target.value)}><option value="notes">Lesson notes</option><option value="example">Worked example</option><option value="document">Document</option><option value="image">Image</option><option value="link">External link</option></select></label>
              <label>Content<textarea value={resourceContent} onChange={e=>setResourceContent(e.target.value)} rows={7} placeholder="Write lesson notes or paste resource content"/></label>
              <label>Resource URL (optional)<input type="url" value={resourceUrl} onChange={e=>setResourceUrl(e.target.value)} placeholder="https://…"/></label>
              <button className="primary-button" disabled={busy||!resourceTopic}>Publish resource</button>
            </form></section>
            <section className="teacher-panel"><span className="eyebrow">YOUR MATERIALS</span><h3>Published resources</h3>
              {!resources.length ? <p className="teacher-muted">You have not published any resources yet.</p> : <div className="teacher-record-list">{resources.map(resource=><article key={resource.id}><div><strong>{resource.title}</strong><span>{resource.resource_type} · {resource.is_published?"Published":"Unpublished"}</span></div><span className="teacher-inline-actions"><button onClick={()=>void editResource(resource)} disabled={busy}>Edit</button><button onClick={()=>void toggleResource(resource)} disabled={busy}>{resource.is_published?"Unpublish":"Publish"}</button></span></article>)}</div>}
            </section>
          </div>}
          {tab === "progress" && <section className="teacher-panel"><span className="eyebrow">LEARNER REPORTS</span><h3>Student assessment progress</h3><div className="teacher-progress-summary"><div><strong>{progress.length}</strong><span>Assignment learner records</span></div><div><strong>{submittedCount}</strong><span>Submissions</span></div><div><strong>{progress.filter(p=>p.submission_status==="Not submitted").length}</strong><span>Not submitted</span></div></div>
            {!progress.length ? <p className="teacher-muted">Progress will appear here after you create a class, share its code with learners, create an assessment and assign it.</p> : <div className="teacher-table-wrap"><table className="teacher-table"><thead><tr><th>Student</th><th>Class</th><th>Assessment</th><th>Score</th><th>Status</th><th>Submitted</th></tr></thead><tbody>{progress.map((row,index)=><tr key={row.attempt_id??row.student_id+row.class_id+index}><td>{row.student_name}<small>{row.student_username??row.student_id.slice(0,8)}</small></td><td>{row.class_name}</td><td>{row.assessment_title}</td><td>{row.score===null?"—":row.score+" / "+row.total_questions}</td><td>{row.submission_status}</td><td>{row.completed_at?new Date(row.completed_at).toLocaleDateString():"—"}</td></tr>)}</tbody></table></div>}
          </section>}
          {tab === "membership" && <SubscriptionCheckout user={user} fullName={displayName} />}
          {tab === "community" && <CommunityWorkspace user={user} profile={{ id: user.id, full_name: displayName, username: null, role: "teacher", grade: null }} classes={classes.map(item => ({ id: item.id, name: item.name, grade: item.grade }))} showNotifications={communityNotificationsRequest} />}
          {tab === "settings" && <div className="teacher-columns">
            <section className="teacher-panel"><span className="eyebrow">TEACHER PROFILE</span><h3>Account details</h3><form className="teacher-form" onSubmit={saveProfile}>
              <label>Full name<input required value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={120}/></label>
              <label>Email address<input value={user.email ?? ""} readOnly/></label>
              <label>Account role<input value="Teacher" readOnly/></label>
              <button className="primary-button" disabled={busy||!displayName.trim()}>Save profile</button>
            </form></section>
            <section className="teacher-panel"><span className="eyebrow">ACCOUNT SECURITY</span><h3>Session and access</h3>
              <p className="teacher-muted">Your teacher workspace uses your authenticated Darasani account. Class, assignment and resource actions are restricted by the existing teacher role and database access policies.</p>
              <p className="teacher-muted">To end this session on the current device, sign out below.</p>
              <button className="primary-button" onClick={onSignOut}><LogOut size={16}/> Sign out</button>
            </section>
          </div>}
          {tab === "assistant" && <div className="teacher-columns">
            <section className="teacher-panel"><span className="eyebrow">DARASANI AI</span><h3>Prepare teaching material</h3><form className="teacher-form" onSubmit={runAssistant}>
              <label>What do you need?<select value={aiAction} onChange={e=>{setAiAction(e.target.value as typeof aiAction);setAiGenerated("");}}><option value="notes">Generate lesson notes</option><option value="questions">Generate assessment questions</option><option value="improve">Improve my draft</option></select></label>
              <label>Learning area<select required value={aiArea} onChange={e=>{setAiArea(e.target.value);setAiTopic("");}}><option value="">Choose a learning area</option>{areas.map(a=><option key={a.id} value={a.id}>Grade {a.grade} · {a.name}</option>)}</select></label>
              <label>Topic<select required value={aiTopic} onChange={e=>setAiTopic(e.target.value)}><option value="">Choose a topic</option>{aiTopics.filter(t=>t.learning_area_id===aiArea).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
              <label>Language<select value={aiLanguage} onChange={e=>setAiLanguage(e.target.value as "en"|"sw")}><option value="en">English</option><option value="sw">Kiswahili</option></select></label>
              {aiAction!=="improve"&&<label>Title or context<input value={aiTitle} onChange={e=>setAiTitle(e.target.value)} maxLength={180} placeholder="Optional title"/></label>}
              {aiAction==="questions"&&<><label>Number of questions<select value={aiCount} onChange={e=>setAiCount(e.target.value)}>{[5,10,15,20].map(n=><option key={n}>{n}</option>)}</select></label><label>Difficulty<select value={aiDifficulty} onChange={e=>setAiDifficulty(e.target.value)}><option>Mixed</option><option>Beginner</option><option>Easy</option><option>Intermediate</option><option>Advanced</option></select></label><label>Time limit (minutes)<input type="number" min="1" max="180" value={aiTimeLimit} onChange={e=>setAiTimeLimit(e.target.value)}/></label><label>Assign to class (optional)<select value={aiClass} onChange={e=>setAiClass(e.target.value)}><option value="">Do not assign yet</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></>}
              {aiAction==="improve"&&<label>Draft to improve<textarea required minLength={20} rows={8} value={aiDraft} onChange={e=>setAiDraft(e.target.value)} placeholder="Paste your lesson notes or assessment instructions"/></label>}
              <button className="primary-button" disabled={busy||!aiTopic}>{busy?"Working…":aiAction==="notes"?"Generate and publish notes":aiAction==="questions"?"Generate assessment":"Improve draft"} <Sparkles size={16}/></button>
            </form><p className="teacher-muted">AI-generated material is saved under your teacher account. Review it for accuracy and suitability before using it with learners.</p></section>
            <section className="teacher-panel"><span className="eyebrow">GENERATED OUTPUT</span><h3>AI result</h3>{aiGenerated?<div className="teacher-ai-output"><pre>{aiGenerated}</pre><button className="text-button" onClick={()=>void copyText(aiGenerated)}>Copy output</button></div>:<p className="teacher-muted">Your generated lesson notes, questions or improved draft will appear here.</p>}</section>
          </div>}
        </>}
      </div>
      <footer><span>© {new Date().getFullYear()} Darasani</span><span>Teacher workspace · Your Learning Companion</span></footer>
    </main>
  </div>;
}
