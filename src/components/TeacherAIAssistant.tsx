import { useMemo, useState } from "react";
import { BookOpen, ClipboardList, Sparkles, WandSparkles } from "lucide-react";
import { supabase } from "../lib/supabase";

type Area = Record<string, unknown>;
type Topic = { id: string; title: string; learning_area_id: string };
type Action = "notes" | "questions" | "improve";
type GeneratedQuestion = { question_text: string; question_type: string; options: string[] | null; correct_answer: string; explanation: string; difficulty: string };

export default function TeacherAIAssistant({ teacherId, learningAreas, topics, onSaved }: { teacherId: string; learningAreas: Area[]; topics: Topic[]; onSaved: () => void }) {
  const [areaId, setAreaId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [action, setAction] = useState<Action>("notes");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [questionCount, setQuestionCount] = useState("10");
  const [difficulty, setDifficulty] = useState("Mixed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [generated, setGenerated] = useState("");
  const [generatedTitle, setGeneratedTitle] = useState("");

  const selectedArea = learningAreas.find(a => String(a.id) === areaId);
  const grade = Number(selectedArea?.grade ?? 0);
  const subjectName = String(selectedArea?.name ?? "");
  const selectedTopic = topics.find(t => t.id === topicId);
  const availableTopics = useMemo(() => topics.filter(t => t.learning_area_id === areaId), [topics, areaId]);
  const language = subjectName.toLowerCase().includes("kiswahili") ? "sw" : "en";

  const generate = async () => {
    if (!supabase || !topicId || ![6,7,8,9].includes(grade)) { setError("Choose a learning area and topic first."); return; }
    if (action === "improve" && content.trim().length < 20) { setError("Paste at least 20 characters of your draft to improve."); return; }
    setBusy(true); setError(""); setNotice(""); setGenerated("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("teacher-ai", {
        body: { action, topic_id: topicId, grade, language, title, content, question_count: Number(questionCount), difficulty }
      });
      if (invokeError) {
        const response = (invokeError as unknown as {context?:Response}).context;
        if (response) {
          try { const detail = await response.clone().json(); throw new Error(detail?.error || invokeError.message); }
          catch (cause) { if (cause instanceof Error && cause.message !== "Unexpected end of JSON input") throw cause; }
        }
        throw invokeError;
      }
      if (data?.error) throw new Error(String(data.error));
      if (typeof data?.generated !== "string" || !data.generated.trim()) throw new Error("No content was generated. Please try again.");
      setGenerated(data.generated);
      setGeneratedTitle(title.trim() || selectedTopic?.title || "Lesson notes");
      setNotice("Draft generated. Review and edit it before saving or publishing.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The AI assistant is unavailable. Please try again.");
    } finally { setBusy(false); }
  };

  const saveNotes = async () => {
    if (!supabase || !generated.trim()) return;
    setBusy(true); setError(""); setNotice("");
    const { error: saveError } = await supabase.from("learning_resources").insert({
      topic_id: topicId, author_id: teacherId, title: generatedTitle.trim() || selectedTopic?.title || "Lesson notes",
      content: generated.trim(), resource_type: "notes", is_published: true
    });
    if (saveError) setError(saveError.message);
    else { setNotice("Reviewed lesson notes published successfully."); onSaved(); }
    setBusy(false);
  };

  const saveQuestions = async () => {
    if (!supabase || !generated.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const clean = generated.trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/i, "");
      const parsed = JSON.parse(clean) as GeneratedQuestion[];
      if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("The generated questions could not be read. Regenerate them and try again.");
      const rows = parsed.map(q => {
        if (!q.question_text || !q.correct_answer || !["mcq","true_false","fill_blank","short_answer"].includes(q.question_type)) throw new Error("A generated question is missing required fields. Review or regenerate the draft.");
        if (q.question_type === "mcq" && (!Array.isArray(q.options) || q.options.length < 2 || !q.options.includes(q.correct_answer))) throw new Error("A multiple-choice answer does not match its options. Review or regenerate the draft.");
        return { topic_id: topicId, author_id: teacherId, question_text: q.question_text, question_type: q.question_type, options: q.options ?? null, correct_answer: q.correct_answer, explanation: q.explanation ?? null, difficulty: ["Beginner","Easy","Intermediate","Advanced"].includes(q.difficulty) ? q.difficulty : "Intermediate", is_published: true };
      });
      const { error: saveError } = await supabase.from("questions").insert(rows);
      if (saveError) throw saveError;
      setNotice(rows.length + " reviewed questions published to your question bank.");
      onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save generated questions."); }
    finally { setBusy(false); }
  };

  return <div className="teacher-columns">
    <div className="teacher-panel teacher-form">
      <h3><Sparkles size={19}/> AI Teaching Assistant</h3>
      <p>Prepare CBC-aligned lesson notes and question drafts. Check all AI-generated content before publishing.</p>
      <label>Learning area<select value={areaId} onChange={e=>{setAreaId(e.target.value);setTopicId("");setGenerated("");}}><option value="">Choose learning area</option>{learningAreas.map(a=><option key={String(a.id)} value={String(a.id)}>Grade {String(a.grade)} · {String(a.name)}</option>)}</select></label>
      <label>Topic<select value={topicId} onChange={e=>{setTopicId(e.target.value);setGenerated("");}} disabled={!areaId}><option value="">Choose topic</option>{availableTopics.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      <label>What would you like AI to help with?<select value={action} onChange={e=>{setAction(e.target.value as Action);setGenerated("");setError("");}}><option value="notes">Write lesson notes</option><option value="questions">Generate quiz questions</option><option value="improve">Improve my existing content</option></select></label>
      {action === "notes" && <label>Lesson title (optional)<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Introduction to fractions"/></label>}
      {action === "questions" && <>
        <label>Number of questions<select value={questionCount} onChange={e=>setQuestionCount(e.target.value)}>{[5,10,15,20].map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Difficulty<select value={difficulty} onChange={e=>setDifficulty(e.target.value)}>{["Mixed","Beginner","Easy","Intermediate","Advanced"].map(d=><option key={d}>{d}</option>)}</select></label>
      </>}
      {action === "improve" && <label>Your existing draft<textarea rows={8} value={content} onChange={e=>setContent(e.target.value)} placeholder="Paste lesson notes, instructions or questions you want improved."/></label>}
      <button className="primary-button" type="button" disabled={busy || !topicId} onClick={()=>void generate()}><WandSparkles size={17}/>{busy?"Generating…":action==="notes"?"Generate lesson notes":action==="questions"?"Generate questions":"Improve content"}</button>
      <p className="teacher-muted">The assistant uses the selected Darasani topic and published notes as context. Kiswahili learning-area content is generated in Kiswahili; other areas use English.</p>
    </div>
    <div className="teacher-panel teacher-form">
      <h3>Review your AI draft</h3>
      {error && <p className="teacher-alert error" role="alert">{error}</p>}
      {notice && <p className="teacher-alert success" role="status">{notice}</p>}
      {!generated && <p className="teacher-muted">Your generated content will appear here. You can edit it before publishing.</p>}
      {generated && <>
        {action === "notes" && <label>Published note title<input value={generatedTitle} onChange={e=>setGeneratedTitle(e.target.value)}/></label>}
        <label>Generated draft<textarea className="teacher-ai-draft" rows={22} value={generated} onChange={e=>setGenerated(e.target.value)} /></label>
        {action === "notes" && <button className="primary-button" type="button" disabled={busy} onClick={()=>void saveNotes()}><BookOpen size={16}/> Publish reviewed notes</button>}
        {action === "questions" && <button className="primary-button" type="button" disabled={busy} onClick={()=>void saveQuestions()}><ClipboardList size={16}/> Publish reviewed questions</button>}
        {action === "improve" && <button className="primary-button" type="button" onClick={()=>setContent(generated)}>Use improved version in my draft</button>}
      </>}
    </div>
  </div>;
}
