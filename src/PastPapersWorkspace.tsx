import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { BookOpen, Download, Eye, EyeOff, FileText, RefreshCw, Search, Trash2, UploadCloud } from "lucide-react";
import { supabase } from "./lib/supabase";

type Area = { id: string; name: string; grade: number };
type Topic = { id: string; title: string; learning_area_id: string; is_published: boolean };
type Paper = {
  id: string; title: string; description: string | null; grade: number;
  learning_area_id: string; topic_id: string | null; exam_year: number;
  term: string | null; paper_type: string; related_paper_id: string | null;
  storage_path: string; original_filename: string; file_size_bytes: number;
  uploaded_by: string; is_published: boolean; created_at: string;
  assessment_type: "KPSEA" | "KJSEA" | "General"; source_type: "knec_official" | "independent";
  source_verified: boolean; source_reference: string | null;
  learning_areas?: { name: string } | null;
  topics?: { title: string } | null;
};

const paperTypes = ["Question Paper", "Marking Scheme", "Mock Examination", "Revision Paper", "Sample Assessment"];
const terms = ["Term 1", "Term 2", "Term 3", "Annual", "Other"];
const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export default function PastPapersWorkspace({ user, grade = "Grade 6", isTeacher = false, isAdmin = false }: { user: User | null; grade?: string; isTeacher?: boolean; isAdmin?: boolean }) {
  const initialGrade = Number(grade.match(/\d+/)?.[0] ?? 6);
  const [selectedGrade, setSelectedGrade] = useState(String(initialGrade));
  const [areas, setAreas] = useState<Area[]>([]);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [subject, setSubject] = useState("");
  const [topicFilter, setTopicFilter] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState("");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadGrade, setUploadGrade] = useState(String(initialGrade));
  const [uploadArea, setUploadArea] = useState("");
  const [uploadTopic, setUploadTopic] = useState("");
  const [uploadYear, setUploadYear] = useState(String(new Date().getFullYear()));
  const [uploadTerm, setUploadTerm] = useState("Term 1");
  const [uploadType, setUploadType] = useState("Question Paper");
  const [relatedPaper, setRelatedPaper] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadData = useCallback(async () => {
    if (!supabase) { setError("Database services are not configured."); setLoading(false); return; }
    setLoading(true); setError("");
    const [areaResult, paperResult, topicResult] = await Promise.all([
      supabase.from("learning_areas").select("id,name,grade").eq("is_published", true).order("grade").order("name"),
      (() => { const query = supabase.from("past_papers").select("id,title,description,grade,learning_area_id,topic_id,exam_year,term,paper_type,related_paper_id,storage_path,original_filename,file_size_bytes,uploaded_by,is_published,created_at,assessment_type,source_type,source_verified,source_reference,learning_areas(name),topics(title)"); return (isAdmin ? query : query.eq("is_published", true)).order("exam_year", { ascending: false }).order("created_at", { ascending: false }).limit(500); })(),
      supabase.from("topics").select("id,title,learning_area_id,is_published").eq("is_published", true).order("title")
    ]);
    if (areaResult.error) setError(areaResult.error.message);
    else setAreas((areaResult.data ?? []) as Area[]);
    if (paperResult.error) setError(paperResult.error.message);
    else setPapers((paperResult.data ?? []) as unknown as Paper[]);
    if (topicResult.error) setError(topicResult.error.message);
    else setTopics((topicResult.data ?? []) as Topic[]);
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => { setSelectedGrade(String(initialGrade)); }, [initialGrade]);

  const visiblePapers = useMemo(() => papers.filter(paper =>
    paper.grade === Number(selectedGrade) &&
    (!subject || paper.learning_area_id === subject) &&
    (!topicFilter || paper.topic_id === topicFilter) &&
    (!year || String(paper.exam_year) === year) &&
    (!term || paper.term === term) &&
    (!kind || paper.paper_type === kind) &&
    `${paper.title} ${paper.description ?? ""} ${paper.learning_areas?.name ?? ""} ${paper.exam_year}`.toLowerCase().includes(search.trim().toLowerCase())
  ), [papers, selectedGrade, subject, topicFilter, year, term, kind, search]);

  const availableTopics = useMemo(() => topics.filter(t => (!subject || t.learning_area_id === subject) && areas.some(a => a.id === t.learning_area_id && a.grade === Number(selectedGrade))), [topics, areas, subject, selectedGrade]);

  const availableYears = useMemo(() => [...new Set(papers.filter(p => p.grade === Number(selectedGrade)).map(p => p.exam_year))].sort((a,b)=>b-a), [papers, selectedGrade]);

  const openPaper = async (paper: Paper, download = false) => {
    if (!supabase) return;
    if (!user) { setError("Sign in to preview or download past papers."); return; }
    const { data, error: signedError } = await supabase.storage.from("past-papers").createSignedUrl(paper.storage_path, 300, download ? { download: paper.original_filename } : undefined);
    if (signedError || !data?.signedUrl) { setError(signedError?.message ?? "Could not create a secure paper link."); return; }
    window.location.assign(data.signedUrl);
  };

  const togglePublished = async (paper: Paper) => {
    if (!supabase || !isAdmin) return;
    const { error: updateError } = await supabase.from("past_papers").update({ is_published: !paper.is_published }).eq("id", paper.id);
    if (updateError) { setError(updateError.message); return; }
    setNotice(paper.is_published ? "Paper unpublished." : "Paper published.");
    await loadData();
  };

  const verifyKnecSource = async (paper: Paper) => {
    if (!supabase || !isAdmin) return;
    if (paper.source_type === "knec_official" && paper.source_verified) {
      const { error: updateError } = await supabase.from("past_papers").update({ source_type: "independent", source_verified: false, source_reference: null }).eq("id", paper.id);
      if (updateError) { setError(updateError.message); return; }
      setNotice("KNEC verification removed; paper is now labelled independent.");
    } else {
      const evidence = window.prompt("Enter the official KNEC source URL or publication/reference that verifies this material:");
      if (!evidence?.trim()) return;
      const { error: updateError } = await supabase.from("past_papers").update({ source_type: "knec_official", source_verified: true, source_reference: evidence.trim() }).eq("id", paper.id);
      if (updateError) { setError(updateError.message); return; }
      setNotice("Paper verified and labelled as official KNEC material.");
    }
    await loadData();
  };

  const deletePaper = async (paper: Paper) => {
    if (!supabase || !isAdmin || !window.confirm(`Permanently delete “${paper.title}” and its PDF?`)) return;
    const { error: storageError } = await supabase.storage.from("past-papers").remove([paper.storage_path]);
    if (storageError) { setError(storageError.message); return; }
    const { error: deleteError } = await supabase.from("past_papers").delete().eq("id", paper.id);
    if (deleteError) { setError(deleteError.message); return; }
    setNotice("Paper and PDF deleted.");
    await loadData();
  };

  const uploadPaper = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user || !isTeacher || !file || !uploadArea) return;
    setError(""); setNotice("");
    if (file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) { setError("Only PDF files are accepted."); return; }
    if (file.size <= 0 || file.size > 15 * 1024 * 1024) { setError("The PDF must be smaller than 15 MB."); return; }
    if (Number(uploadYear) < 2000 || Number(uploadYear) > new Date().getFullYear() + 1) { setError("Enter a valid examination year."); return; }
    setUploading(true);
    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-100);
    const uploadToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    const storagePath = `${user.id}/${uploadToken}-${safeName}`;
    const { error: storageError } = await supabase.storage.from("past-papers").upload(storagePath, file, { contentType: "application/pdf", upsert: false });
    if (storageError) { setUploading(false); setError(storageError.message); return; }
    const { error: insertError } = await supabase.from("past_papers").insert({
      title: uploadTitle.trim(), description: uploadDescription.trim() || null,
      grade: Number(uploadGrade), learning_area_id: uploadArea, topic_id: uploadTopic || null,
      exam_year: Number(uploadYear), term: uploadTerm, paper_type: uploadType,
      related_paper_id: uploadType === "Marking Scheme" ? relatedPaper || null : null,
      storage_path: storagePath, original_filename: file.name,
      file_size_bytes: file.size, uploaded_by: user.id, is_published: true
    });
    if (insertError) {
      await supabase.storage.from("past-papers").remove([storagePath]);
      setUploading(false); setError(insertError.message); return;
    }
    setUploadTitle(""); setUploadDescription(""); setFile(null); setRelatedPaper(""); setUploadTopic("");
    setNotice("Paper uploaded and published successfully.");
    setUploading(false);
    await loadData();
  };

  return <section className="past-papers-workspace">
    <div className="page-intro"><span className="eyebrow">REVISION LIBRARY</span><h2>Past Papers Library</h2><p>Find examination papers, mock examinations, revision papers and marking schemes for your CBC grade.</p></div>
    {error && <p className="past-papers-alert" role="alert">{error}</p>}
    {notice && <p className="past-papers-notice" role="status">{notice}</p>}
    <section className="national-exam-collections" aria-label="National assessment collections"><div className="national-exam-heading"><span className="eyebrow">NATIONAL ASSESSMENTS</span><h3>Prepare for KPSEA and KJSEA</h3><p>Dedicated national assessment collections for Grade 6 and Grade 9.</p></div><div className="national-exam-cards"><button type="button" className={selectedGrade === "6" ? "national-exam-card active" : "national-exam-card"} onClick={()=>{setSelectedGrade("6");setSubject("");setTopicFilter("");setYear("");setTerm("");setKind("");}}><span>GRADE 6</span><strong>KPSEA</strong><small>Kenya Primary School Education Assessment</small></button><button type="button" className={selectedGrade === "9" ? "national-exam-card active" : "national-exam-card"} onClick={()=>{setSelectedGrade("9");setSubject("");setTopicFilter("");setYear("");setTerm("");setKind("");}}><span>GRADE 9</span><strong>KJSEA</strong><small>Kenya Junior School Education Assessment</small></button></div></section>
    {(selectedGrade === "6" || selectedGrade === "9") && <div className="national-exam-info"><strong>{selectedGrade === "6" ? "KPSEA · Grade 6" : "KJSEA · Grade 9"}</strong><p>{selectedGrade === "6" ? "KPSEA assesses learning covered across Grades 4, 5 and 6." : "KJSEA assesses learning covered across Grades 7, 8 and 9."} Browse sample assessments, authorised past papers, practice papers and available marking schemes. KNEC-official materials are visibly distinguished from independent revision resources.</p></div>}
    <div className="past-papers-toolbar">
      <label>Grade<select value={selectedGrade} onChange={e=>{setSelectedGrade(e.target.value);setSubject("");setTopicFilter("");setYear("");}}>{[6,7,8,9].map(g=><option key={g} value={g}>Grade {g}</option>)}</select></label>
      <label>Learning area<select value={subject} onChange={e=>{setSubject(e.target.value);setTopicFilter("");}}><option value="">All learning areas</option>{areas.filter(a=>a.grade===Number(selectedGrade)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Topic<select value={topicFilter} onChange={e=>setTopicFilter(e.target.value)}><option value="">All topics</option>{availableTopics.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      <label>Year<select value={year} onChange={e=>setYear(e.target.value)}><option value="">All years</option>{availableYears.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
      <label>Term<select value={term} onChange={e=>setTerm(e.target.value)}><option value="">All terms</option>{terms.map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Paper type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{paperTypes.map(t=><option key={t}>{t}</option>)}</select></label>
    </div>
    <div className="past-papers-search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search papers, subjects or years…"/><button className="icon-button" onClick={()=>void loadData()} aria-label="Refresh papers"><RefreshCw size={16}/></button></div>
    {loading ? <p>Loading past papers…</p> : visiblePapers.length === 0 ? <div className="past-papers-empty"><div className="empty-icon"><BookOpen size={28}/></div><h3>No papers found</h3><p>{papers.length === 0 ? "The library is ready, but no papers have been published yet. Teachers can upload authorised examination resources." : "Try changing the grade or filters to see available papers."}</p></div> :
      <div className="past-papers-list">{visiblePapers.map(paper=><article className="past-paper-card" key={paper.id}>
        <div className="past-paper-icon"><FileText size={23}/></div>
        <div className="past-paper-details"><div className="past-paper-meta"><span>{paper.paper_type}</span><span>{paper.assessment_type}</span><span>Grade {paper.grade}</span><span>{paper.exam_year}</span>{paper.term&&<span>{paper.term}</span>}<span className={paper.source_type === "knec_official" && paper.source_verified ? "source-official" : "source-independent"}>{paper.source_type === "knec_official" && paper.source_verified ? "KNEC official · verified" : "Independent revision"}</span>}</div><h3>{paper.title}</h3><p>{paper.learning_areas?.name ?? "Learning area"}{paper.topics?.title ? ` · ${paper.topics.title}` : ""}{paper.description ? ` · ${paper.description}` : ""}</p><small>{formatSize(paper.file_size_bytes)} · PDF</small></div>
        <div className="past-paper-actions"><button className="text-button" onClick={()=>void openPaper(paper)}><Eye size={15}/> Preview</button><button className="primary-button" onClick={()=>void openPaper(paper,true)}><Download size={15}/> Download</button>{isAdmin&&<><button className="text-button" onClick={()=>void verifyKnecSource(paper)}>{paper.source_type === "knec_official" && paper.source_verified ? "Remove KNEC verification" : "Verify KNEC source"}</button><button className="text-button" onClick={()=>void togglePublished(paper)}>{paper.is_published?<><EyeOff size={15}/> Unpublish</>:<><Eye size={15}/> Publish</>}</button><button className="text-button" onClick={()=>void deletePaper(paper)}><Trash2 size={15}/> Delete</button></>}</div>
      </article>)}</div>}
    {isTeacher && user && <section className="past-paper-upload">
      <div className="past-paper-upload-heading"><UploadCloud size={22}/><div><span className="eyebrow">TEACHER TOOLS</span><h3>Upload a past paper</h3><p>Upload PDFs you have permission to share. Published papers become visible in the student library immediately. Teacher uploads are labelled independent revision material unless an administrator verifies the original KNEC source.</p></div></div>
      <form className="past-paper-form" onSubmit={uploadPaper}>
        <label>Paper title<input required minLength={3} maxLength={180} value={uploadTitle} onChange={e=>setUploadTitle(e.target.value)} placeholder="e.g. KPSEA Mathematics Sample Assessment"/></label>
        <label>Grade<select value={uploadGrade} onChange={e=>{setUploadGrade(e.target.value);setUploadArea("");}}>{[6,7,8,9].map(g=><option key={g} value={g}>Grade {g}</option>)}</select></label>
        <label>Learning area<select required value={uploadArea} onChange={e=>setUploadArea(e.target.value)}><option value="">Choose learning area</option>{areas.filter(a=>a.grade===Number(uploadGrade)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>Topic (optional)<select value={uploadTopic} onChange={e=>setUploadTopic(e.target.value)}><option value="">No specific topic</option>{topics.filter(t=>t.learning_area_id===uploadArea).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
        <label>Examination year<input type="number" min="2000" max={new Date().getFullYear()+1} required value={uploadYear} onChange={e=>setUploadYear(e.target.value)}/></label>
        <label>Term<select value={uploadTerm} onChange={e=>setUploadTerm(e.target.value)}>{terms.map(t=><option key={t}>{t}</option>)}</select></label>
        <label>Paper type<select value={uploadType} onChange={e=>{setUploadType(e.target.value);setRelatedPaper("");}}>{paperTypes.map(t=><option key={t}>{t}</option>)}</select></label>
        {uploadType==="Marking Scheme"&&<label>Related question paper (optional)<select value={relatedPaper} onChange={e=>setRelatedPaper(e.target.value)}><option value="">Not linked</option>{papers.filter(p=>p.grade===Number(uploadGrade)&&p.learning_area_id===uploadArea&&["Question Paper","Mock Examination"].includes(p.paper_type)).map(p=><option key={p.id} value={p.id}>{p.title} · {p.exam_year}</option>)}</select></label>}
        <label className="past-paper-description">Description (optional)<textarea rows={3} maxLength={500} value={uploadDescription} onChange={e=>setUploadDescription(e.target.value)} placeholder="Add useful context for learners"/></label>
        <label className="past-paper-file">PDF file<input required type="file" accept="application/pdf,.pdf" onChange={e=>setFile(e.target.files?.[0]??null)}/><small>PDF only · Maximum 15 MB</small></label>
        <button className="primary-button" disabled={uploading||!file||!uploadArea}>{uploading?"Uploading…":"Upload and publish"} <UploadCloud size={16}/></button>
      </form>
    </section>}
  </section>;
}
