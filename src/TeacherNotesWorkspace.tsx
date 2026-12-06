import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Bold, Eye, Heading1, Heading2, Italic, List, ListOrdered, Pencil, Plus, Save, Trash2, Underline, X } from "lucide-react";
import { supabase } from "./lib/supabase";

type Area = { id: string; name: string; grade: number; is_published: boolean };
type Topic = { id: string; title: string; learning_area_id: string; is_published: boolean };
type Resource = { id: string; topic_id: string; title: string; content: string | null; resource_type: string; resource_url: string | null; is_published: boolean; created_at: string; author_id: string | null };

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
  const [editing, setEditing] = useState<Resource | null>(null);
  const [preview, setPreview] = useState<Resource | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const ownResources = useMemo(() => resources.filter(item => item.resource_type === "notes" && item.author_id === user.id), [resources, user.id]);
  const sharedResources = useMemo(() => resources.filter(item => item.resource_type === "notes" && item.author_id !== user.id && item.is_published), [resources, user.id]);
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
    setEditing(null); setAreaId(""); setTopicId(""); setTitle(""); setContent(""); setPreview(null);
    setMessage(""); setError("");
  };

  const beginNew = () => {
    resetEditor();
    setPreview(null);
    setMessage("");
  };

  const beginEdit = async (resource: Resource) => {
    if (resource.author_id !== user.id) {
      setPreview(resource);
      return;
    }
    const topic = topics.find(item => item.id === resource.topic_id);
    setEditing(resource); setTitle(resource.title); setContent(resource.content ?? "");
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
    const insertion = linePrefix ? (lineStart ? linePrefix : "") + selected.split("\n").join("\n" + linePrefix) : prefix + selected + suffix;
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
      setError("Choose a learning area, topic, title and add your lesson content before saving.");
      return;
    }
    if (editing && editing.author_id !== user.id) {
      setError("You can only edit notes that you created.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    const payload = {
      topic_id: topicId, title: title.trim(), content: content.trim(),
      resource_type: "notes", resource_url: null, author_id: user.id, is_published: publish,
    };
    const result = editing
      ? await supabase.from("learning_resources").update(payload).eq("id", editing.id).eq("author_id", user.id)
      : await supabase.from("learning_resources").insert(payload);
    setBusy(false);
    if (result.error) { setError(result.error.message); return; }
    setMessage(publish ? "Lesson notes published successfully." : "Draft saved privately.");
    resetEditor();
    await onRefresh();
  };

  const deleteNote = async (resource: Resource) => {
    if (!supabase || resource.author_id !== user.id) return;
    if (!window.confirm("Delete this note permanently? This cannot be undone.")) return;
    setBusy(true); setError(""); setMessage("");
    const { error: deleteError } = await supabase.from("learning_resources").delete().eq("id", resource.id).eq("author_id", user.id);
    setBusy(false);
    if (deleteError) setError(deleteError.message);
    else { setMessage("Your note was deleted."); if (editing?.id === resource.id) resetEditor(); await onRefresh(); }
  };

  const changePublication = async (resource: Resource) => {
    if (!supabase || resource.author_id !== user.id) return;
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("learning_resources").update({ is_published: !resource.is_published })
      .eq("id", resource.id).eq("author_id", user.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else { setMessage(resource.is_published ? "Your note is now a private draft." : "Your note is published."); await onRefresh(); }
  };

  const areaForTopic = (id: string) => {
    const topic = topics.find(item => item.id === id);
    return areas.find(item => item.id === topic?.learning_area_id);
  };

  return <div className="teacher-notes-workspace">
    <div className="tn-intro">
      <div><span className="eyebrow">LESSON NOTES STUDIO</span><h3>Create and manage lesson notes</h3><p>Write structured CBC notes, save private drafts and publish them to the grade linked to the selected learning area.</p></div>
      <button className="primary-button" onClick={beginNew}><Plus size={16}/> New lesson notes</button>
    </div>
    {(message || error) && <div className={error ? "teacher-alert error" : "teacher-alert success"} role={error ? "alert" : "status"}>{error || message}</div>}

    <div className="tn-layout">
      <section className="teacher-panel tn-editor-panel">
        <div className="teacher-panel-heading"><div><span className="eyebrow">{editing ? "EDIT YOUR NOTES" : "DOCUMENT EDITOR"}</span><h3>{editing ? "Continue writing" : "New lesson document"}</h3></div>{(editing || title || content) && <button className="tn-icon-button" onClick={resetEditor} title="Close editor"><X size={17}/></button>}</div>
        <div className="tn-meta-grid">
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
        <label className="tn-content-label">Lesson body
          <textarea ref={editorRef} value={content} onChange={event => setContent(event.target.value)} rows={15} placeholder={"Start writing your lesson notes…\n\nUse the toolbar to add headings, subheadings, emphasis and lists. Separate paragraphs with a blank line."}/>
        </label>
        <div className="tn-editor-footer"><span>{content.trim() ? content.trim().split(/\s+/).length : 0} words · {content.length} characters</span><div><button className="secondary-button" disabled={busy} onClick={() => void save(false)}><Save size={15}/> Save draft</button><button className="primary-button" disabled={busy} onClick={() => void save(true)}>{busy ? "Saving…" : "Publish notes"}</button></div></div>
        <p className="tn-private-hint">Drafts are visible only to you. Published notes can be viewed by other teachers and learners in the selected grade.</p>
      </section>

      <section className="teacher-panel tn-library-panel">
        <div className="teacher-panel-heading"><div><span className="eyebrow">NOTES LIBRARY</span><h3>Teacher notes</h3></div><span className="tn-count">{visibleResources.length}</span></div>
        <div className="tn-library-group"><strong>My notes</strong><span>Only you can edit or delete these.</span></div>
        {ownResources.length === 0 ? <p className="teacher-muted">Your notes and private drafts will appear here.</p> : ownResources.map(resource => {
          const area = areaForTopic(resource.topic_id);
          const topic = topics.find(item => item.id === resource.topic_id);
          return <article className="tn-resource-card" key={resource.id}>
            <div className="tn-resource-copy"><strong>{resource.title}</strong><span>{area ? `Grade ${area.grade} · ${area.name}` : "Learning resource"}{topic ? ` · ${topic.title}` : ""}</span><small>{resource.is_published ? "Published" : "Private draft"}</small></div>
            <div className="tn-resource-actions"><button onClick={() => void beginEdit(resource)} disabled={busy}><Pencil size={14}/> Edit</button><button onClick={() => void changePublication(resource)} disabled={busy}>{resource.is_published ? "Unpublish" : "Publish"}</button><button className="danger" onClick={() => void deleteNote(resource)} disabled={busy} aria-label="Delete note"><Trash2 size={14}/></button></div>
          </article>;
        })}
        <div className="tn-library-group tn-shared-group"><strong>Published by other teachers</strong><span>Read and preview only. Editing and deletion are disabled.</span></div>
        {sharedResources.length === 0 ? <p className="teacher-muted">No other teachers' published notes are available yet.</p> : sharedResources.map(resource => {
          const area = areaForTopic(resource.topic_id);
          const topic = topics.find(item => item.id === resource.topic_id);
          return <article className="tn-resource-card shared" key={resource.id}>
            <div className="tn-resource-copy"><strong>{resource.title}</strong><span>{area ? `Grade ${area.grade} · ${area.name}` : "Learning resource"}{topic ? ` · ${topic.title}` : ""}</span><small>Published · View only</small></div>
            <div className="tn-resource-actions"><button onClick={() => setPreview(resource)}><Eye size={14}/> View</button></div>
          </article>;
        })}
      </section>
    </div>
    {preview && <div className="tn-preview-overlay" role="presentation" onClick={event => { if (event.target === event.currentTarget) setPreview(null); }}>
      <section className="tn-preview-dialog" role="dialog" aria-modal="true" aria-label="Lesson notes preview">
        <div className="tn-preview-heading"><div><span className="eyebrow">STUDENT VIEW PREVIEW</span><h3>{preview.title}</h3></div><button className="tn-icon-button" onClick={() => setPreview(null)} aria-label="Close preview"><X size={18}/></button></div>
        <div className="tn-preview-meta">{areaForTopic(preview.topic_id)?.name ?? "Learning area"} · {areaForTopic(preview.topic_id) ? `Grade ${areaForTopic(preview.topic_id)?.grade}` : "Grade not found"}</div>
        <NotesPreview content={preview.content ?? ""}/>
      </section>
    </div>}
  </div>;
}
