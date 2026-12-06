import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Bold, Eye, Heading1, Heading2, Italic, List, ListOrdered, Pencil, Plus, Save, Trash2, Underline, X } from "lucide-react";
import { supabase } from "./lib/supabase";

type Area = { id: string; name: string; grade: number; is_published: boolean };
type Topic = { id: string; title: string; learning_area_id: string; is_published: boolean };
type Resource = { id: string; topic_id: string; title: string; content: string | null; resource_type: string; resource_url: string | null; is_published: boolean; created_at: string; author_id: string | null };
type ResourceType = "notes" | "example";
const workedExampleTemplate = "# Problem\nWrite the question or real-life task here.\n\n# What we need to find\nState exactly what the learner is being asked to find or explain.\n\n# Step-by-step solution\n1. **Step 1:** Show the first action and explain why it is needed.\n2. **Step 2:** Show the next action, including the working or evidence.\n3. **Step 3:** Complete the reasoning and show the result.\n\n# Final answer\nState the answer clearly, including units where needed.\n\n# Check your answer\nShow how the answer can be checked or verified.";

function InlinePreview({ value }: { value: string }) {
  const parts = value.split(/(\*\*[^*]+\*\*|\*[^*]+\*|__[^_]+__)/g);
  return <>{parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.startsWith("__") && part.endsWith("__")) return <u key={index}>{part.slice(2, -2)}</u>;
    return part;
  })}</>;
}

function NotesPreview({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  return <div className="tn-preview-content">{lines.map((raw, index) => {
    const line = raw.trim();
    if (!line) return <div className="tn-preview-space" key={index}/>;
    const heading = line.match(/^(#{1,2})\s+(.+)$/);
    if (heading) return heading[1].length === 1
      ? <h2 key={index}><InlinePreview value={heading[2]}/></h2>
      : <h3 key={index}><InlinePreview value={heading[2]}/></h3>;
    if (/^[-•]\s+/.test(line)) return <div className="tn-preview-list" key={index}>• <InlinePreview value={line.replace(/^[-•]\s+/, "")}/></div>;
    if (/^\d+[.)]\s+/.test(line)) return <div className="tn-preview-list" key={index}><InlinePreview value={line}/></div>;
    return <p key={index}><InlinePreview value={line}/></p>;
  })}</div>;
}

export default function TeacherNotesWorkspace({ user, areas, resources, onRefresh }: {
  user: User; areas: Area[]; resources: Resource[]; onRefresh: () => Promise<void>;
}) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [areaId, setAreaId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [resourceType, setResourceType] = useState<ResourceType>("notes");
  const [editing, setEditing] = useState<Resource | null>(null);
  const [preview, setPreview] = useState<Resource | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const ownResources = useMemo(() => resources.filter(item => (item.resource_type === "notes" || item.resource_type === "example") && item.author_id === user.id), [resources, user.id]);
  const sharedResources = useMemo(() => resources.filter(item => (item.resource_type === "notes" || item.resource_type === "example") && item.author_id !== user.id && item.is_published), [resources, user.id]);
  const visibleResources = useMemo(() => [...ownResources, ...sharedResources]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()), [ownResources, sharedResources]);
  const selectedArea = areas.find(item => item.id === areaId);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.from("topics").select("id,title,learning_area_id,is_published")
      .eq("is_published", true).order("sort_order").limit(1500)
      .then(({ data, error: topicError }) => {
        if (!active) return;
        if (topicError) setError(topicError.message);
        setTopics((data ?? []) as Topic[]);
      });
    return () => { active = false; };
  }, []);

  const resetEditor = () => {
    setEditing(null); setAreaId(""); setTopicId(""); setTitle(""); setContent(""); setResourceType("notes"); setPreview(null);
  };

  const beginNew = (type: ResourceType = "notes") => {
    resetEditor();
    setResourceType(type);
    if (type === "example") setContent(workedExampleTemplate);
    setPreview(null);
    setMessage(""); setError("");
  };

  const beginEdit = async (resource: Resource) => {
    if (resource.author_id !== user.id) {
      setPreview(resource);
      return;
    }
    const topic = topics.find(item => item.id === resource.topic_id);
    setEditing(resource); setTitle(resource.title); setContent(resource.content ?? "");
    setResourceType(resource.resource_type === "example" ? "example" : "notes");
    setTopicId(resource.topic_id); setAreaId(topic?.learning_area_id ?? "");
    setPreview(null); setMessage(""); setError("");
    if (!topic && supabase) {
      const { data } = await supabase.from("topics").select("id,title,learning_area_id,is_published").eq("id", resource.topic_id).maybeSingle();
      if (data) {
        setTopics(current => current.some(item => item.id === data.id) ? current : [...current, data as Topic]);
        setAreaId(data.learning_area_id);
      }
    }
  };

  const insertMarkup = (prefix: string, suffix = "", linePrefix = "") => {
    const element = editorRef.current;
    if (!element) return;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const selected = content.slice(start, end) || "your text";
    const before = content.slice(0, start);
    const after = content.slice(end);
    const lineStart = start === 0 || content[start - 1] === "\n";
    const insertion = linePrefix ? (lineStart ? "" : "\n") + linePrefix + selected.split("\n").join("\n" + linePrefix) : prefix + selected + suffix;
    const next = before + insertion + after;
    setContent(next);
    requestAnimationFrame(() => {
      element.focus();
      const cursor = before.length + insertion.length;
      element.setSelectionRange(cursor, cursor);
    });
  };

  const save = async (publish: boolean) => {
    if (!supabase || !topicId || !title.trim() || !content.trim()) {
      setError("Choose a learning area, topic, title and add the learning content before saving.");
      return;
    }
    if (editing && editing.author_id !== user.id) {
      setError("You can only edit learning materials that you created.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    const payload = {
      topic_id: topicId, title: title.trim(), content: content.trim(),
      resource_type: resourceType, resource_url: null, author_id: user.id, is_published: publish,
    };
    const result = editing
      ? await supabase.from("learning_resources").update(payload).eq("id", editing.id).eq("author_id", user.id)
      : await supabase.from("learning_resources").insert(payload);
    setBusy(false);
    if (result.error) { setError(result.error.message); return; }
    resetEditor();
    setMessage(publish
      ? (resourceType === "example" ? "Worked example published successfully." : "Lesson notes published successfully.")
      : "Draft saved privately.");
    await onRefresh();
  };

  const deleteNote = async (resource: Resource) => {
    if (!supabase || resource.author_id !== user.id) return;
    if (!window.confirm(`Delete this ${resource.resource_type === "example" ? "worked example" : "lesson note"} permanently? This cannot be undone.`)) return;
    setBusy(true); setError(""); setMessage("");
    const { error: deleteError } = await supabase.from("learning_resources").delete().eq("id", resource.id).eq("author_id", user.id);
    setBusy(false);
    if (deleteError) setError(deleteError.message);
    else { if (editing?.id === resource.id) resetEditor(); setMessage(resource.resource_type === "example" ? "Your worked example was deleted." : "Your lesson note was deleted."); await onRefresh(); }
  };

  const changePublication = async (resource: Resource) => {
    if (!supabase || resource.author_id !== user.id) return;
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("learning_resources").update({ is_published: !resource.is_published })
      .eq("id", resource.id).eq("author_id", user.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else { setMessage(resource.is_published ? "This learning material is now a private draft." : "This learning material is published."); await onRefresh(); }
  };

  const areaForTopic = (id: string) => {
    const topic = topics.find(item => item.id === id);
    return areas.find(item => item.id === topic?.learning_area_id);
  };

  return <div className="teacher-notes-workspace">
    <div className="tn-intro">
      <div><span className="eyebrow">LEARNING MATERIALS STUDIO</span><h3>Create lesson notes and worked examples</h3><p>Publish topic-linked learning materials for Grades 6–9. Save private drafts and share approved content with learners.</p></div>
      <div className="tn-create-actions">
        <button className="secondary-button" onClick={() => beginNew("notes")}><Plus size={16}/> New lesson notes</button>
        <button className="primary-button" onClick={() => beginNew("example")}><Plus size={16}/> New worked example</button>
      </div>
    </div>
    {(message || error) && <div className={error ? "teacher-alert error" : "teacher-alert success"} role={error ? "alert" : "status"}>{error || message}</div>}

    <div className="tn-layout">
      <section className="teacher-panel tn-editor-panel">
        <div className="teacher-panel-heading"><div><span className="eyebrow">{editing ? "EDIT LEARNING MATERIAL" : "DOCUMENT EDITOR"}</span><h3>{editing ? "Continue editing" : resourceType === "example" ? "New worked example" : "New lesson notes"}</h3></div>{(editing || title || content) && <button className="tn-icon-button" onClick={resetEditor} title="Close editor"><X size={17}/></button>}</div>
        <div className="tn-meta-grid">
          <label>Material type
            <select value={resourceType} onChange={event => {
              const nextType = event.target.value as ResourceType;
              setResourceType(nextType);
              if (nextType === "example" && !content.trim()) setContent(workedExampleTemplate);
              if (nextType === "notes" && content === workedExampleTemplate) setContent("");
            }}>
              <option value="notes">Lesson notes</option>
              <option value="example">Worked example</option>
            </select>
          </label>
          <label>Target grade and learning area
            <select value={areaId} onChange={event => { setAreaId(event.target.value); setTopicId(""); }} required>
              <option value="">Choose a grade and learning area</option>
              {areas.filter(area => area.is_published && area.grade >= 6 && area.grade <= 9).map(area => <option key={area.id} value={area.id}>Grade {area.grade} · {area.name}</option>)}
            </select>
          </label>
          <label>Topic
            <select value={topicId} onChange={event => setTopicId(event.target.value)} disabled={!areaId} required>
              <option value="">Choose a topic</option>
              {topics.filter(topic => topic.learning_area_id === areaId).map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
            </select>
          </label>
        </div>
        {selectedArea && <div className="tn-grade-note">These notes will be published under <strong>Grade {selectedArea.grade} · {selectedArea.name}</strong>.</div>}
        <label className="tn-title-field">Document title<input value={title} onChange={event => setTitle(event.target.value)} maxLength={180} placeholder="e.g. Introduction to fractions" /></label>
        <div className="tn-toolbar" role="toolbar" aria-label="Lesson formatting tools">
          <button type="button" onClick={() => insertMarkup("", "", "# ")} title="Main heading"><Heading1 size={17}/></button>
          <button type="button" onClick={() => insertMarkup("", "", "## ")} title="Subheading"><Heading2 size={17}/></button>
          <span/>
          <button type="button" onClick={() => insertMarkup("**", "**")} title="Bold"><Bold size={17}/></button>
          <button type="button" onClick={() => insertMarkup("*", "*")} title="Italic"><Italic size={17}/></button>
          <button type="button" onClick={() => insertMarkup("__", "__")} title="Underline"><Underline size={17}/></button>
          <span/>
          <button type="button" onClick={() => insertMarkup("", "", "- ")} title="Bullet list"><List size={17}/></button>
          <button type="button" onClick={() => insertMarkup("", "", "1. ")} title="Numbered list"><ListOrdered size={17}/></button>
          <span/>
          <button type="button" onClick={() => setPreview({ id: "preview", topic_id: topicId, title: title || "Lesson preview", content, resource_type: "notes", resource_url: null, is_published: false, created_at: new Date().toISOString(), author_id: user.id })} title="Preview notes"><Eye size={17}/></button>
        </div>
        <label className="tn-content-label">{resourceType === "example" ? "Worked example content" : "Lesson body"}
          <textarea ref={editorRef} value={content} onChange={event => setContent(event.target.value)} rows={15} placeholder={resourceType === "example"
            ? "Describe the problem, explain each step, show the final answer and verify it."
            : "Start writing your lesson notes…\n\nUse the toolbar to add headings, subheadings, emphasis and lists. Separate paragraphs with a blank line."}/>
        </label>
        {resourceType === "example" && <p className="tn-private-hint">Recommended structure: Problem → What we need to find → Step-by-step solution → Final answer → Check your answer.</p>}
        <div className="tn-editor-footer"><span>{content.trim() ? content.trim().split(/\s+/).length : 0} words · {content.length} characters</span><div><button className="secondary-button" disabled={busy} onClick={() => void save(false)}><Save size={15}/> Save draft</button><button className="primary-button" disabled={busy} onClick={() => void save(true)}>{busy ? "Publishing…" : resourceType === "example" ? "Publish worked example" : "Publish notes"}</button></div></div>
        <p className="tn-private-hint">Drafts are visible only to you. Published notes can be viewed by other teachers and learners in the selected grade.</p>
      </section>

      <section className="teacher-panel tn-library-panel">
        <div className="teacher-panel-heading"><div><span className="eyebrow">NOTES LIBRARY</span><h3>Teacher notes</h3></div><span className="tn-count">{visibleResources.length}</span></div>
        <div className="tn-library-group"><strong>My learning materials</strong><span>Lesson notes and worked examples. Only you can edit or delete your materials.</span></div>
        {ownResources.length === 0 ? <p className="teacher-muted">Your notes and private drafts will appear here.</p> : ownResources.map(resource => {
          const area = areaForTopic(resource.topic_id);
          const topic = topics.find(item => item.id === resource.topic_id);
          return <article className="tn-resource-card" key={resource.id}>
            <div className="tn-resource-copy"><strong>{resource.title}</strong><span>{area ? `Grade ${area.grade} · ${area.name}` : "Learning resource"}{topic ? ` · ${topic.title}` : ""}</span><small>{resource.resource_type === "example" ? "Worked example" : "Lesson notes"} · {resource.is_published ? "Published" : "Private draft"}</small></div>
            <div className="tn-resource-actions"><button onClick={() => void beginEdit(resource)} disabled={busy}><Pencil size={14}/> Edit</button><button onClick={() => void changePublication(resource)} disabled={busy}>{resource.is_published ? "Unpublish" : "Publish"}</button><button className="danger" onClick={() => void deleteNote(resource)} disabled={busy} aria-label="Delete note"><Trash2 size={14}/></button></div>
          </article>;
        })}
        <div className="tn-library-group tn-shared-group"><strong>Published by other teachers</strong><span>Read and preview only. Editing and deletion are disabled.</span></div>
        {sharedResources.length === 0 ? <p className="teacher-muted">No other teachers' published notes are available yet.</p> : sharedResources.map(resource => {
          const area = areaForTopic(resource.topic_id);
          const topic = topics.find(item => item.id === resource.topic_id);
          return <article className="tn-resource-card shared" key={resource.id}>
            <div className="tn-resource-copy"><strong>{resource.title}</strong><span>{area ? `Grade ${area.grade} · ${area.name}` : "Learning resource"}{topic ? ` · ${topic.title}` : ""}</span><small>{resource.resource_type === "example" ? "Worked example" : "Lesson notes"} · Published · View only</small></div>
            <div className="tn-resource-actions"><button onClick={() => setPreview(resource)}><Eye size={14}/> View</button></div>
          </article>;
        })}
      </section>
    </div>
    {preview && <div className="tn-preview-overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget) setPreview(null); }}>
      <section className="tn-preview-dialog" role="dialog" aria-modal="true" aria-label="Learning material preview">
        <div className="tn-preview-heading"><div><span className="eyebrow">{preview.resource_type === "example" ? "WORKED EXAMPLE PREVIEW" : "LESSON NOTES PREVIEW"}</span><h3>{preview.title}</h3></div><button className="tn-icon-button" onClick={() => setPreview(null)} aria-label="Close preview"><X size={18}/></button></div>
        <div className="tn-preview-meta">{areaForTopic(preview.topic_id)?.name ?? "Learning area"} · {areaForTopic(preview.topic_id) ? `Grade ${areaForTopic(preview.topic_id)?.grade}` : "Grade not found"}</div>
        <NotesPreview content={preview.content ?? ""}/>
      </section>
    </div>}
  </div>;
}
