import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BookOpen, ClipboardList, GraduationCap, Plus, Users, Copy, Trash2, CheckCircle2, Sparkles, TrendingUp } from "lucide-react";
import { supabase } from "../lib/supabase";
import TeacherAIAssistant from "./TeacherAIAssistant";

type Props = { teacherId: string; learningAreas: Record<string, unknown>[] };
type ClassRow = { id: string; name: string; description: string | null; grade: number | null; class_code: string; learning_area_id: string | null; created_at: string };
type TopicRow = { id: string; title: string; learning_area_id: string };
type QuestionRow = { id: string; question_text: string; question_type: string; difficulty: string; topic_id: string };
type ProgressRow = { class_id: string; class_name: string; grade: number | null; student_id: string; student_name: string; student_username: string | null; assignment_id: string; assessment_id: string; assessment_title: string; due_at: string | null; assigned_at: string; attempt_id: string | null; score: number | null; total_questions: number | null; started_at: string | null; completed_at: string | null; submission_status: string };

export default function TeacherDashboard({ teacherId, learningAreas }: Props) {
  const [tab, setTab] = useState<"overview"|"classes"|"notes"|"questions"|"assignments"|"progress"|"ai">("overview");
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [topics, setTopics] = useState<TopicRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [progressRows, setProgressRows] = useState<ProgressRow[]>([]);
  const [notesCount, setNotesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [className, setClassName] = useState("");
  const [classDescription, setClassDescription] = useState("");
  const [classGrade, setClassGrade] = useState("6");
  const [classArea, setClassArea] = useState("");
  const [noteArea, setNoteArea] = useState("");
  const [noteTopic, setNoteTopic] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [questionArea, setQuestionArea] = useState("");
  const [questionTopic, setQuestionTopic] = useState("");
  const [questionText, setQuestionText] = useState("");
  const [questionType, setQuestionType] = useState("mcq");
  const [questionOptions, setQuestionOptions] = useState(["","","",""]);
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [explanation, setExplanation] = useState("");
  const [difficulty, setDifficulty] = useState("Beginner");
  const [assignmentClass, setAssignmentClass] = useState("");
  const [assignmentArea, setAssignmentArea] = useState("");
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [assignmentQuestionIds, setAssignmentQuestionIds] = useState<string[]>([]);
  const [timeLimit, setTimeLimit] = useState("30");
  const [dueAt, setDueAt] = useState("");

  const areaName = (id: string) => String(learningAreas.find(a => String(a.id) === id)?.name ?? "Learning area");
  const areasForGrade = useMemo(() => learningAreas.filter(a => Number(a.grade) === Number(classGrade)), [learningAreas, classGrade]);
  const topicsForArea = (areaId: string) => topics.filter(t => t.learning_area_id === areaId);

  const refresh = async () => {
    if (!supabase) return;
    setLoading(true); setError("");
    const [classResult, topicResult, noteResult, questionResult, progressResult] = await Promise.all([
      supabase.from("class_groups").select("id,name,description,grade,class_code,learning_area_id,created_at").eq("teacher_id", teacherId).order("created_at",{ascending:false}),
      supabase.from("topics").select("id,title,learning_area_id").eq("is_published",true).order("title"),
      supabase.from("learning_resources").select("id",{count:"exact",head:true}).eq("author_id",teacherId),
      supabase.from("questions").select("id,question_text,question_type,difficulty,topic_id").eq("author_id",teacherId).order("created_at",{ascending:false}),
      supabase.rpc("get_teacher_student_progress")
    ]);
    if (classResult.error) setError(classResult.error.message);
    else setClasses((classResult.data ?? []) as ClassRow[]);
    if (topicResult.error) setError(topicResult.error.message);
    else setTopics((topicResult.data ?? []) as TopicRow[]);
    if (noteResult.error) setError(noteResult.error.message); else setNotesCount(noteResult.count ?? 0);
    if (questionResult.error) setError(questionResult.error.message); else setQuestions((questionResult.data ?? []) as QuestionRow[]);
    if (progressResult.error) setError(progressResult.error.message); else setProgressRows((progressResult.data ?? []) as ProgressRow[]);
    setLoading(false);
  };

  useEffect(() => { void refresh(); }, [teacherId]);

  const submit = async (event: FormEvent, action: () => Promise<void>) => {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await action(); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  };

  const createClass = async () => {
    if (!supabase) throw new Error("Database is not configured.");
    if (!className.trim()) throw new Error("Enter a class name.");
    const { error } = await supabase.from("class_groups").insert({
      teacher_id: teacherId, name: className.trim(), description: classDescription.trim() || null,
      grade: Number(classGrade), learning_area_id: classArea || null
    });
    if (error) throw error;
    setClassName(""); setClassDescription(""); setClassArea("");
    setNotice("Class created. Share its class code with your students.");
  };

  const saveNote = async () => {
    if (!supabase) throw new Error("Database is not configured.");
    if (!noteTopic || !noteTitle.trim() || !noteContent.trim()) throw new Error("Choose a topic and enter a title and note content.");
    const { error } = await supabase.from("learning_resources").insert({
      topic_id: noteTopic, author_id: teacherId, title: noteTitle.trim(), content: noteContent.trim(),
      resource_type: "notes", is_published: true
    });
    if (error) throw error;
    setNoteTitle(""); setNoteContent(""); setNotice("Lesson notes published successfully.");
  };

  const saveQuestion = async () => {
    if (!supabase) throw new Error("Database is not configured.");
    if (!questionTopic || !questionText.trim() || !correctAnswer.trim()) throw new Error("Complete the topic, question and correct answer.");
    const options = questionType === "mcq" ? questionOptions.map(v=>v.trim()).filter(Boolean) : questionType === "true_false" ? ["True","False"] : null;
    if (questionType === "mcq" && (!options || options.length < 2 || !options.includes(correctAnswer.trim()))) throw new Error("For multiple choice, enter at least two options and make the correct answer match one option exactly.");
    const { error } = await supabase.from("questions").insert({
      topic_id: questionTopic, author_id: teacherId, question_text: questionText.trim(),
      question_type: questionType, options, correct_answer: correctAnswer.trim(),
      explanation: explanation.trim() || null, difficulty, is_published: true
    });
    if (error) throw error;
    setQuestionText(""); setQuestionOptions(["","","",""]); setCorrectAnswer(""); setExplanation("");
    setNotice("Question published and added to the question bank.");
  };

  const createAssignment = async () => {
    if (!supabase) throw new Error("Database is not configured.");
    if (!assignmentClass || !assignmentArea || !assignmentTitle.trim() || assignmentQuestionIds.length === 0) throw new Error("Choose a class, learning area, title and at least one question.");
    const { data: assessment, error: assessmentError } = await supabase.from("assessments").insert({
      learning_area_id: assignmentArea, creator_id: teacherId, title: assignmentTitle.trim(),
      description: "Assigned by your Darasani teacher.", time_limit_minutes: Number(timeLimit) || null, is_published: true
    }).select("id").single();
    if (assessmentError) throw assessmentError;
    const links = assignmentQuestionIds.map((questionId,index)=>({assessment_id:assessment.id,question_id:questionId,position:index,points:1}));
    const { error: linkError } = await supabase.from("assessment_questions").insert(links);
    if (linkError) throw linkError;
    const { error: assignError } = await supabase.from("class_assignments").insert({
      group_id: assignmentClass, assessment_id: assessment.id, assigned_by: teacherId,
      due_at: dueAt ? new Date(dueAt).toISOString() : null
    });
    if (assignError) throw assignError;
    setAssignmentTitle(""); setAssignmentQuestionIds([]); setDueAt("");
    setNotice("Assessment published and assigned to the selected class.");
  };

  const deleteClass = async (id: string) => {
    if (!supabase || !window.confirm("Delete this class? Its membership and assignments will also be removed.")) return;
    const { error } = await supabase.from("class_groups").delete().eq("id",id).eq("teacher_id",teacherId);
    if (error) setError(error.message); else { setNotice("Class deleted."); await refresh(); }
  };

  const copyCode = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setNotice("Class code copied."); }
    catch { setNotice("Class code: " + code); }
  };

  const navItems = [
    {id:"overview",label:"Overview",icon:GraduationCap},{id:"classes",label:"My classes",icon:Users},
    {id:"notes",label:"Lesson notes",icon:BookOpen},{id:"questions",label:"Question bank",icon:ClipboardList},
    {id:"assignments",label:"Assessments",icon:CheckCircle2},{id:"progress",label:"My Progress",icon:TrendingUp},{id:"ai",label:"AI assistant",icon:Sparkles}
  ] as const;

  return <section className="teacher-dashboard">
    <div className="teacher-layout">
      <aside className="teacher-sidebar" aria-label="Teacher workspace navigation">
        <div className="teacher-sidebar-brand"><span className="teacher-sidebar-mark"><GraduationCap size={21}/></span><div><strong>Darasani</strong><small>TEACHER WORKSPACE</small></div></div>
        <span className="teacher-nav-label">WORKSPACE</span>
        <nav className="teacher-tabs" aria-label="Workspace menu">{navItems.filter(item=>item.id!=="ai").map(item=><button type="button" key={item.id} className={tab===item.id?"active":""} aria-current={tab===item.id?"page":undefined} onClick={()=>setTab(item.id)}><item.icon size={18}/><span>{item.label}</span></button>)}</nav>
        <div className="teacher-sidebar-bottom"><span className="teacher-nav-label">ASSISTANT</span><button type="button" className={`teacher-ai-nav ${tab==="ai"?"active":""}`} aria-current={tab==="ai"?"page":undefined} onClick={()=>setTab("ai")}><Sparkles size={18}/><span>Darasani AI</span><small>Teaching assistant</small></button></div>
      </aside>
      <main className="teacher-main">
        <div className="teacher-heading"><div><span className="eyebrow">TEACHER WORKSPACE</span><h2>{navItems.find(item=>item.id===tab)?.label ?? "Teaching dashboard"}</h2><p>{tab==="overview"?"Plan lessons, organise your classes and help learners make progress.":tab==="progress"?"Track learner submissions and assessment results across your classes.":tab==="ai"?"Create teaching materials with your AI assistant.":"Manage your teaching activities in one place."}</p></div>{tab!=="ai"&&<button className="primary-button" onClick={()=>setTab("classes")}><Plus size={17}/> Create a class</button>}</div>
    {error&&<p className="teacher-alert error" role="alert">{error}</p>}
    {notice&&<p className="teacher-alert success" role="status">{notice}</p>}
    {loading?<p className="teacher-muted">Loading your teaching workspace…</p>:<>
      {tab==="overview"&&<>
        <div className="teacher-stats">
          <article><span>My classes</span><strong>{classes.length}</strong><small>Classes you manage</small></article>
          <article><span>Published notes</span><strong>{notesCount}</strong><small>Resources you created</small></article>
          <article><span>My questions</span><strong>{questions.length}</strong><small>Published question bank</small></article>
        </div>
        <div className="teacher-panel"><div className="teacher-panel-title"><div><h3>Quick actions</h3><p>Common teaching tasks, one click away.</p></div></div><div className="teacher-quick-actions">
          <button onClick={()=>setTab("classes")}><Users/><strong>Create or manage a class</strong><span>Set up a class and share its join code.</span></button>
          <button onClick={()=>setTab("notes")}><BookOpen/><strong>Publish lesson notes</strong><span>Add topic notes for learners.</span></button>
          <button onClick={()=>setTab("questions")}><ClipboardList/><strong>Create questions</strong><span>Build your own revision questions.</span></button>
          <button onClick={()=>setTab("assignments")}><CheckCircle2/><strong>Assign an assessment</strong><span>Set class work with a due date.</span></button>
          <button onClick={()=>setTab("progress")}><TrendingUp/><strong>View student progress</strong><span>Track submissions and scores.</span></button>
        </div></div>
        <div className="teacher-panel"><div className="teacher-panel-title"><div><h3>Your classes</h3><p>Share a class code so learners can join.</p></div><button className="text-button" onClick={()=>setTab("classes")}>View all</button></div>
          {classes.length===0?<p className="teacher-muted">You have not created a class yet.</p>:<div className="teacher-class-grid">{classes.slice(0,4).map(c=><article key={c.id}><span>GRADE {c.grade ?? "—"}</span><h4>{c.name}</h4><p>{c.description||"No class description"}</p><button className="teacher-code" onClick={()=>void copyCode(c.class_code)}>{c.class_code}<Copy size={14}/></button></article>)}</div>}
        </div>
      </>}
      {tab==="classes"&&<div className="teacher-columns">
        <form className="teacher-panel teacher-form" onSubmit={e=>void submit(e,createClass)}><h3>Create a class</h3><p>Classes are private to you and their enrolled students.</p>
          <label>Class name<input required value={className} onChange={e=>setClassName(e.target.value)} placeholder="e.g. Grade 7 Blue"/></label>
          <label>Grade<select value={classGrade} onChange={e=>{setClassGrade(e.target.value);setClassArea("");}}>{[6,7,8,9].map(g=><option key={g} value={g}>Grade {g}</option>)}</select></label>
          <label>Learning area (optional)<select value={classArea} onChange={e=>setClassArea(e.target.value)}><option value="">General class</option>{areasForGrade.map(a=><option key={String(a.id)} value={String(a.id)}>{String(a.name)}</option>)}</select></label>
          <label>Description<textarea rows={3} value={classDescription} onChange={e=>setClassDescription(e.target.value)} placeholder="A short description of this class"/></label>
          <button className="primary-button" disabled={busy}><Plus size={16}/> {busy?"Saving…":"Create class"}</button>
        </form>
        <div className="teacher-panel"><h3>Your classes ({classes.length})</h3><p>Students can join with the class code below. They must be signed in to a matching grade.</p>
          {classes.length===0?<p className="teacher-muted">No classes yet. Create your first class.</p>:classes.map(c=><article className="teacher-class-row" key={c.id}><div><span>GRADE {c.grade??"—"} · {c.learning_area_id?areaName(c.learning_area_id):"GENERAL"}</span><h4>{c.name}</h4><p>{c.description||"No description"}</p><button className="teacher-code" onClick={()=>void copyCode(c.class_code)}>{c.class_code}<Copy size={14}/></button></div><button className="teacher-icon-danger" title="Delete class" onClick={()=>void deleteClass(c.id)}><Trash2 size={17}/></button></article>)}
        </div>
      </div>}
      {tab==="notes"&&<div className="teacher-panel teacher-form teacher-editor"><h3>Publish lesson notes</h3><p>Notes are linked to an official Darasani topic and become available to learners once published.</p>
        <form onSubmit={e=>void submit(e,saveNote)}>
          <label>Learning area<select required value={noteArea} onChange={e=>{setNoteArea(e.target.value);setNoteTopic("");}}><option value="">Choose learning area</option>{learningAreas.map(a=><option key={String(a.id)} value={String(a.id)}>Grade {String(a.grade)} · {String(a.name)}</option>)}</select></label>
          <label>Topic<select required value={noteTopic} onChange={e=>setNoteTopic(e.target.value)} disabled={!noteArea}><option value="">Choose topic</option>{topicsForArea(noteArea).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label>Note title<input required value={noteTitle} onChange={e=>setNoteTitle(e.target.value)} placeholder="e.g. Key concepts and examples"/></label>
          <label>Lesson content<textarea required rows={12} value={noteContent} onChange={e=>setNoteContent(e.target.value)} placeholder="Write clear lesson notes. You can use headings, numbered steps and bullet points."/></label>
          <button className="primary-button" disabled={busy}>{busy?"Publishing…":"Publish notes"} <BookOpen size={16}/></button>
        </form>
      </div>}
      {tab==="questions"&&<div className="teacher-columns">
        <form className="teacher-panel teacher-form" onSubmit={e=>void submit(e,saveQuestion)}><h3>Create a question</h3><p>Published questions can appear in the shared revision bank and your assessments.</p>
          <label>Learning area<select required value={questionArea} onChange={e=>{setQuestionArea(e.target.value);setQuestionTopic("");}}><option value="">Choose learning area</option>{learningAreas.map(a=><option key={String(a.id)} value={String(a.id)}>Grade {String(a.grade)} · {String(a.name)}</option>)}</select></label>
          <label>Topic<select required value={questionTopic} onChange={e=>setQuestionTopic(e.target.value)} disabled={!questionArea}><option value="">Choose topic</option>{topicsForArea(questionArea).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          <label>Question type<select value={questionType} onChange={e=>{setQuestionType(e.target.value);setCorrectAnswer("");}}><option value="mcq">Multiple choice</option><option value="true_false">True / False</option><option value="fill_blank">Fill in the blank</option><option value="short_answer">Short answer</option></select></label>
          <label>Question<textarea required rows={3} value={questionText} onChange={e=>setQuestionText(e.target.value)} placeholder="Write the question"/></label>
          {questionType==="mcq"&&questionOptions.map((option,i)=><label key={i}>Option {String.fromCharCode(65+i)}<input value={option} onChange={e=>setQuestionOptions(old=>old.map((v,j)=>j===i?e.target.value:v))}/></label>)}
          {questionType==="true_false"&&<label>Correct answer<select value={correctAnswer} onChange={e=>setCorrectAnswer(e.target.value)}><option value="">Choose answer</option><option>True</option><option>False</option></select></label>}
          {questionType!=="true_false"&&<label>Correct answer<input required value={correctAnswer} onChange={e=>setCorrectAnswer(e.target.value)} placeholder="Enter the expected answer"/></label>}
          <label>Difficulty<select value={difficulty} onChange={e=>setDifficulty(e.target.value)}>{["Beginner","Easy","Intermediate","Advanced"].map(d=><option key={d}>{d}</option>)}</select></label>
          <label>Explanation (optional)<textarea rows={3} value={explanation} onChange={e=>setExplanation(e.target.value)} placeholder="Explain why this answer is correct"/></label>
          <button className="primary-button" disabled={busy}>{busy?"Publishing…":"Publish question"} <Plus size={16}/></button>
        </form>
        <div className="teacher-panel"><h3>Your question bank ({questions.length})</h3>{questions.length===0?<p className="teacher-muted">Your questions will appear here.</p>:questions.slice(0,30).map(q=><article className="teacher-question-row" key={q.id}><span>{q.difficulty} · {q.question_type.replace("_"," ")}</span><p>{q.question_text}</p></article>)}</div>
      </div>}

      {tab==="progress"&&<div className="teacher-progress">
        <div className="teacher-stats">
          <article><span>Enrolled learners assigned work</span><strong>{new Set(progressRows.map(r=>r.student_id)).size}</strong><small>Across your classes</small></article>
          <article><span>Submitted assessments</span><strong>{progressRows.filter(r=>r.submission_status==="Submitted").length}</strong><small>Completed submissions</small></article>
          <article><span>Not yet submitted</span><strong>{progressRows.filter(r=>r.submission_status==="Not submitted").length}</strong><small>Outstanding assigned work</small></article>
        </div>
        <div className="teacher-panel">
          <div className="teacher-panel-title"><div><h3>Student assessment progress</h3><p>Each row shows a learner's latest attempt for an assessment assigned to their class.</p></div><button type="button" className="text-button" onClick={()=>void refresh()}>Refresh</button></div>
          {progressRows.length===0?<p className="teacher-muted">No student progress to display yet. Create a class, approve student membership and assign an assessment to start tracking results here.</p>:
          <div className="teacher-progress-table-wrap"><table className="teacher-progress-table"><thead><tr><th>Student</th><th>Class</th><th>Assessment</th><th>Score</th><th>Status</th><th>Submitted</th></tr></thead><tbody>
            {progressRows.map((r,i)=>{const pct=r.score!==null&&r.total_questions?Math.round((Number(r.score)/r.total_questions)*100):null;return <tr key={r.assignment_id+":"+r.student_id+":"+i}><td><strong>{r.student_name}</strong>{r.student_username&&<small>@{r.student_username}</small>}</td><td>{r.class_name}<small>Grade {r.grade??"—"}</small></td><td>{r.assessment_title}</td><td>{r.submission_status==="Submitted"&&r.score!==null?String(r.score)+"/"+String(r.total_questions??"—")+" ("+pct+"%)":"—"}</td><td><span className={"teacher-progress-status "+r.submission_status.toLowerCase().replaceAll(" ","-")}>{r.submission_status}</span></td><td>{r.completed_at?new Date(r.completed_at).toLocaleString():"—"}</td></tr>})}
          </tbody></table></div>}
        </div>
      </div>}
      {tab==="ai"&&<TeacherAIAssistant teacherId={teacherId} learningAreas={learningAreas} topics={topics} onSaved={()=>void refresh()}/>}
      {tab==="assignments"&&<div className="teacher-columns">
        <form className="teacher-panel teacher-form" onSubmit={e=>void submit(e,createAssignment)}><h3>Create an assessment</h3><p>Choose questions you have created and assign the assessment to one of your classes.</p>
          <label>Class<select required value={assignmentClass} onChange={e=>setAssignmentClass(e.target.value)}><option value="">Choose class</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name} · Grade {c.grade}</option>)}</select></label>
          <label>Learning area<select required value={assignmentArea} onChange={e=>{setAssignmentArea(e.target.value);setAssignmentQuestionIds([]);}}><option value="">Choose learning area</option>{learningAreas.map(a=><option key={String(a.id)} value={String(a.id)}>{String(a.name)} · Grade {String(a.grade)}</option>)}</select></label>
          <label>Assessment title<input required value={assignmentTitle} onChange={e=>setAssignmentTitle(e.target.value)} placeholder="e.g. End of topic assessment"/></label>
          <label>Time limit (minutes)<input type="number" min="1" max="240" value={timeLimit} onChange={e=>setTimeLimit(e.target.value)}/></label>
          <label>Due date (optional)<input type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)}/></label>
          <div className="teacher-checklist"><strong>Select questions ({assignmentQuestionIds.length})</strong>{questions.filter(q=>topics.some(t=>t.id===q.topic_id&&t.learning_area_id===assignmentArea)).map(q=><label key={q.id}><input type="checkbox" checked={assignmentQuestionIds.includes(q.id)} onChange={e=>setAssignmentQuestionIds(old=>e.target.checked?[...old,q.id]:old.filter(id=>id!==q.id))}/><span>{q.question_text}</span></label>)}</div>
          <button className="primary-button" disabled={busy||classes.length===0}>{busy?"Assigning…":"Publish and assign"} <ClipboardList size={16}/></button>
        </form>
        <div className="teacher-panel"><h3>Assessment guidance</h3><ul className="teacher-guidance"><li>Use questions that match the selected learning area and grade.</li><li>Set a due date when the work should be completed by a particular time.</li><li>Only learners enrolled in the selected class can see its assignment.</li><li>Review learner results after they submit their attempts.</li></ul></div>
      </div>}
    </>}
      </main>
    </div>
  </section>;
}
