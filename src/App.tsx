import { useEffect, useMemo, useState } from "react";
import {
  BookOpen, GraduationCap, Users, Brain, ClipboardCheck, Trophy, Menu, X,
  Search, Bell, ChevronRight, Sparkles, BookMarked, CalendarDays, Target,
  Languages, Moon, Sun
} from "lucide-react";
import { supabase } from "./lib/supabase";
import AuthModal from "./components/AuthModal";

type Page = "home" | "learn" | "practice" | "tutor" | "progress" | "community";
type BackendStatus = "checking" | "connected" | "error" | "not-configured";
type AccountProfile = { id: string; full_name: string; username: string | null; role: string; grade: number | null };
type PracticeQuestion = {
  id: string; topic_id: string; question_text: string; question_type: string;
  options: string[] | null; correct_answer: string; explanation: string | null;
  difficulty: string; topic_title: string; subject_id: string; subject_name: string;
};

type LessonBlock =
  | { kind: "heading"; text: string }
  | { kind: "subheading"; text: string }
  | { kind: "bullets" | "numbers"; lines: string[] }
  | { kind: "paragraph" | "dialogue"; lines: string[] };

function renderInlineFormatting(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part
  );
}

function renderLessonContent(content: string) {
  const normalized = content
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+(?=#{1,6}\s)/g, "\n");
  const knownHeadings = [
    "Learning objectives", "Introduction", "Key concepts", "Key terms",
    "Language focus", "Topic-specific concepts and examples", "Applying the knowledge",
    "Guided learning activities", "Guided practice", "Common errors to avoid",
    "Summary and self-assessment", "Worked examples", "Examples",
    "Practice activities", "Assessment", "Revision questions",
    "Learning activities", "Conclusion", "Kenyan context and assessment"
  ];
  const blocks: LessonBlock[] = [];
  normalized.split("\n").forEach(rawLine => {
    const line = rawLine.trim();
    if (!line) return;
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const headingText = heading[2].trim();
      const known = knownHeadings.find(label =>
        headingText === label || headingText.startsWith(label + " ")
      );
      if (known) {
        blocks.push({ kind: level <= 2 ? "heading" : "subheading", text: known });
        const remainder = headingText.slice(known.length).trim();
        if (remainder) blocks.push({ kind: "paragraph", lines: [remainder] });
      } else {
        blocks.push({ kind: level <= 2 ? "heading" : "subheading", text: headingText });
      }
      return;
    }
    if (/^(?:•|[-–])\s+/.test(line)) {
      blocks.push({ kind: "bullets", lines: [line.replace(/^(?:•|[-–])\s+/, "")] });
      return;
    }
    if (/^\d+[.)]\s+/.test(line)) {
      blocks.push({ kind: "numbers", lines: [line.replace(/^\d+[.)]\s+/, "")] });
      return;
    }
    blocks.push({ kind: "paragraph", lines: [line] });
  });

  return blocks.map((block, index) => {
    if (block.kind === "heading") {
      return <h4 className="lesson-section-heading" key={index}>{renderInlineFormatting(block.text)}</h4>;
    }
    if (block.kind === "subheading") {
      return <h5 className="lesson-subheading" key={index}>{renderInlineFormatting(block.text)}</h5>;
    }
    if (block.kind === "bullets" || block.kind === "numbers") {
      const List = block.kind === "bullets" ? "ul" : "ol";
      return <List className="lesson-list-items" key={index}>
        {block.lines.map((line, itemIndex) => <li key={itemIndex}>{renderInlineFormatting(line)}</li>)}
      </List>;
    }
    if (block.kind === "dialogue") {
      return <div className="lesson-dialogue" key={index}>
        {block.lines.map((line, lineIndex) => <p key={lineIndex}>{renderInlineFormatting(line)}</p>)}
      </div>;
    }
    return <p className="lesson-paragraph" key={index}>
      {block.lines.map((line, lineIndex) => <span key={lineIndex}>{lineIndex > 0 ? " " : ""}{renderInlineFormatting(line)}</span>)}
    </p>;
  });
}

const nav: { id: Page; label: string; icon: typeof BookOpen }[] = [
  { id: "home", label: "Overview", icon: BookOpen },
  { id: "learn", label: "Learning areas", icon: GraduationCap },
  { id: "practice", label: "Practice & quizzes", icon: ClipboardCheck },
  { id: "tutor", label: "AI learning tutor", icon: Brain },
  { id: "progress", label: "My progress", icon: Trophy },
  { id: "community", label: "Community", icon: Users },
];


export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [grade, setGrade] = useState("Grade 6");
  const [search, setSearch] = useState("");
  const [dark, setDark] = useState(false);
  const [menu, setMenu] = useState(false);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("checking");
  const [learningAreas, setLearningAreas] = useState<Record<string, unknown>[]>([]);
  const [areasLoading, setAreasLoading] = useState(false);
  const [areasError, setAreasError] = useState<string | null>(null);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [selectedAreaName, setSelectedAreaName] = useState("");
  const [topics, setTopics] = useState<Record<string, unknown>[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [topicsError, setTopicsError] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [selectedTopicName, setSelectedTopicName] = useState("");
  const [resources, setResources] = useState<Record<string, unknown>[]>([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [resourcesError, setResourcesError] = useState<string | null>(null);
  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [practiceSubjectId, setPracticeSubjectId] = useState("");
  const [practiceTopicId, setPracticeTopicId] = useState("");
  const [practiceMode, setPracticeMode] = useState<"practice" | "quiz">("practice");
  const [sessionQuestions, setSessionQuestions] = useState<PracticeQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerValue, setAnswerValue] = useState("");
  const [answerChecked, setAnswerChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [accountProfile, setAccountProfile] = useState<AccountProfile | null>(null);
  const [subscriptionActive, setSubscriptionActive] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) { setAccessLoading(false); return; }
    let active = true;
    const loadAccount = async (userId: string | null) => {
      if (!userId) {
        if (active) { setAuthUserId(null); setAccountProfile(null); setSubscriptionActive(false); setAccessError(null); setAccessLoading(false); }
        return;
      }
      if (active) { setAuthUserId(userId); setAccessLoading(true); setAccessError(null); }
      const { data: profile, error: profileError } = await client
        .from("profiles").select("id, full_name, username, role, grade").eq("id", userId).maybeSingle();
      if (!active) return;
      if (profileError || !profile) {
        setAccountProfile(null);
        setSubscriptionActive(false);
        setAccessError(profileError?.message ?? "Your account profile could not be loaded.");
        setAccessLoading(false);
        return;
      }
      setAccountProfile(profile as AccountProfile);
      if (profile.grade) setGrade(`Grade ${profile.grade}`);
      const { data: subscription, error: subscriptionError } = await client
        .from("subscriptions").select("status, expires_at").eq("user_id", userId)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (subscriptionError) {
        setSubscriptionActive(false);
        setAccessError("We could not verify your subscription. Please try again.");
      } else {
        const validStatus = subscription?.status === "active" || subscription?.status === "grace_period";
        const notExpired = !subscription?.expires_at || new Date(subscription.expires_at).getTime() > Date.now();
        setSubscriptionActive(Boolean(validStatus && notExpired));
      }
      setAccessLoading(false);
    };
    void client.auth.getSession().then(({ data }) => loadAccount(data.session?.user.id ?? null));
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      void loadAccount(session?.user.id ?? null);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    const client = supabase;

    if (client === null) {
      setBackendStatus("not-configured");
      setAreasError("The database is not configured.");
      return;
    }

    let isMounted = true;

    const loadLearningAreas = async (db: NonNullable<typeof supabase>) => {
      setAreasLoading(true);
      const { data, error } = await db
        .from("learning_areas")
        .select("*");

      if (!isMounted) return;

      if (error) {
        setBackendStatus("error");
        setAreasError(error.message);
      } else {
        setBackendStatus("connected");
        setLearningAreas((data ?? []) as Record<string, unknown>[]);
        setAreasError(null);
      }

      setAreasLoading(false);
    };

    void loadLearningAreas(client);

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedAreaId) {
      setTopics([]);
      setTopicsError(null);
      return;
    }

    const client = supabase;
    if (!client) {
      setTopicsError("The database is not configured.");
      return;
    }

    let isMounted = true;
    const loadTopics = async () => {
      setTopicsLoading(true);
      setTopicsError(null);
      const { data, error } = await client
        .from("topics")
        .select("*")
        .eq("learning_area_id", selectedAreaId)
        .order("title", { ascending: true });

      if (!isMounted) return;
      if (error) {
        setTopicsError(error.message);
        setTopics([]);
      } else {
        setTopics((data ?? []) as Record<string, unknown>[]);
      }
      setTopicsLoading(false);
    };

    void loadTopics();
    return () => {
      isMounted = false;
    };
  }, [selectedAreaId]);

  useEffect(() => {
    if (!selectedTopicId) {
      setResources([]);
      setResourcesError(null);
      return;
    }

    const client = supabase;
    if (!client) {
      setResourcesError("The database is not configured.");
      return;
    }

    let isMounted = true;
    const loadResources = async () => {
      setResourcesLoading(true);
      setResourcesError(null);
      const { data, error } = await client
        .from("learning_resources")
        .select("id, title, content, resource_type, resource_url, created_at")
        .eq("topic_id", selectedTopicId)
        .eq("is_published", true)
        .order("created_at", { ascending: true });

      if (!isMounted) return;
      if (error) {
        setResourcesError(error.message);
        setResources([]);
      } else {
        setResources((data ?? []) as Record<string, unknown>[]);
      }
      setResourcesLoading(false);
    };

    void loadResources();
    return () => {
      isMounted = false;
    };
  }, [selectedTopicId]);

  useEffect(() => {
    if (page !== "practice") return;
    const client = supabase;
    if (!client) {
      setPracticeError("The database is not configured.");
      return;
    }
    let isMounted = true;
    const loadPracticeQuestions = async () => {
      setPracticeLoading(true);
      setPracticeError(null);
      const gradeNumber = Number(grade.match(/\d+/)?.[0] ?? 6);
      const { data: topicRows, error: topicError } = await client
        .from("topics")
        .select("id, title, learning_area_id, learning_areas!inner(id, name, grade, is_published)")
        .eq("is_published", true)
        .eq("learning_areas.grade", gradeNumber)
        .eq("learning_areas.is_published", true);
      if (!isMounted) return;
      if (topicError) {
        setPracticeError(topicError.message);
        setPracticeQuestions([]);
        setPracticeLoading(false);
        return;
      }
      const topicsForGrade = (topicRows ?? []) as unknown as Array<{
        id: string; title: string; learning_area_id: string;
        learning_areas: { id: string; name: string; grade: number; is_published: boolean };
      }>;
      const topicIds = topicsForGrade.map(topic => topic.id);
      if (topicIds.length === 0) {
        setPracticeQuestions([]);
        setPracticeLoading(false);
        return;
      }
      // Supabase/PostgREST can cap a response at the configured maximum row count.
      // Fetch in pages so larger grade question banks are not silently truncated.
      const pageSize = 500;
      const questionRows: Omit<PracticeQuestion, "topic_title" | "subject_id" | "subject_name">[] = [];
      let questionError: { message: string } | null = null;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await client
          .from("questions")
          .select("id, topic_id, question_text, question_type, options, correct_answer, explanation, difficulty")
          .in("topic_id", topicIds)
          .eq("is_published", true)
          .order("created_at", { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (!isMounted) return;
        if (error) {
          questionError = error;
          break;
        }
        const batch = (data ?? []) as unknown as Omit<PracticeQuestion, "topic_title" | "subject_id" | "subject_name">[];
        questionRows.push(...batch);
        if (batch.length < pageSize) break;
      }
      if (!isMounted) return;
      if (questionError) {
        setPracticeError(questionError.message);
        setPracticeQuestions([]);
      } else {
        const topicMap = new Map(topicsForGrade.map(topic => [topic.id, topic]));
        const enriched = questionRows
          .map(question => {
            const topic = topicMap.get(question.topic_id);
            return topic ? {
              ...question, topic_title: topic.title,
              subject_id: topic.learning_areas.id, subject_name: topic.learning_areas.name
            } : null;
          }).filter((question): question is PracticeQuestion => question !== null);
        setPracticeQuestions(enriched);
        setPracticeSubjectId(current => enriched.some(question => question.subject_id === current) ? current : (enriched[0]?.subject_id || ""));
      }
      setPracticeLoading(false);
    };
    void loadPracticeQuestions();
    return () => { isMounted = false; };
  }, [page, grade]);

  const filtered = useMemo(
    () => learningAreas.filter(area => {
      const name = String(area.name ?? area.title ?? area.learning_area ?? "");
      const detail = String(area.description ?? area.detail ?? "");
      const gradeFields = [
        area.grade, area.grade_level, area.grades, area.grade_range,
        area.applicable_grades, area.grade_levels,
      ].filter(value => value !== null && value !== undefined && value !== "");
      const selectedGrade = Number(grade.match(/\d+/)?.[0]);
      const supportsGrade = (value: unknown): boolean => {
        if (Array.isArray(value)) return value.some(supportsGrade);
        if (typeof value === "number") return value === selectedGrade;
        if (typeof value !== "string") return false;
        const numbers = value.match(/\d+/g)?.map(Number) ?? [];
        if (numbers.length === 0) return true;
        if (/[-–—]|\\bto\\b/i.test(value) && numbers.length >= 2) {
          return selectedGrade >= Math.min(numbers[0], numbers[1]) &&
            selectedGrade <= Math.max(numbers[0], numbers[1]);
        }
        return numbers.includes(selectedGrade);
      };
      const gradeMatches = gradeFields.length === 0 || gradeFields.some(supportsGrade);
      const searchMatches = `${name} ${detail}`.toLowerCase().includes(search.trim().toLowerCase());
      return gradeMatches && searchMatches;
    }),
    [learningAreas, search, grade]
  );
  const title = nav.find(n => n.id === page)?.label ?? "Overview";

  return <div className={dark ? "app dark" : "app"}>
    <aside className={menu ? "sidebar open" : "sidebar"}>
      <div className="brand"><div className="brand-mark"><BookOpen size={22}/></div><div><strong>Darasani</strong><span>Your Learning Companion</span></div><button className="icon-button mobile-close" onClick={() => setMenu(false)} aria-label="Close menu"><X/></button></div>
      <div className="nav-label">LEARNING SPACE</div>
      <nav>{nav.map(({id,label,icon:Icon}) => <button key={id} className={page===id?"nav-item active":"nav-item"} onClick={() => {setPage(id);setMenu(false)}}><Icon size={19}/><span>{label}</span>{page===id&&<i/>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><Sparkles size={18}/><strong>Small steps. Big growth.</strong><p>Keep learning a little every day.</p></div><div className="profile-row"><div className="avatar">{accountProfile?.full_name?.charAt(0)?.toUpperCase() || "S"}</div><div><strong>{accountProfile?.full_name || "Welcome, learner"}</strong><span>{accountProfile ? accountProfile.role.replace("_", " ") : "Guest preview"}</span></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="topbar-left"><button className="icon-button menu-toggle" onClick={() => setMenu(true)} aria-label="Open menu"><Menu/></button><div><span className="eyebrow">DARASANI LEARNING SPACE</span><h1>{title}</h1></div></div>
        <div className="top-actions"><label className="grade-select"><GraduationCap size={17}/><select value={grade} onChange={e=>setGrade(e.target.value)} aria-label="Select grade">{[6,7,8,9].map(g=><option key={g}>Grade {g}</option>)}</select></label><button className="icon-button" onClick={()=>setDark(!dark)} aria-label="Toggle theme">{dark?<Sun size={19}/>:<Moon size={19}/>}</button><button className="icon-button notification" aria-label="Notifications"><Bell size={19}/></button><button className="sign-in" onClick={() => authUserId ? void supabase?.auth.signOut() : setAuthOpen(true)}>{authUserId ? "Sign out" : "Sign in"} <ChevronRight size={16}/></button></div>
      </header>
      <div className="content">
        {page==="home"&&<><section className="welcome-panel"><div className="welcome-copy"><span className="pill"><Sparkles size={14}/> YOUR LEARNING JOURNEY</span><h2>Discover. Learn.<br/><em>Grow every day.</em></h2><p>Build your knowledge, practise what you've learned and become confident in every subject.</p><button className="primary-button" onClick={()=>setPage("learn")}>Explore learning areas <ChevronRight size={17}/></button></div><div className="welcome-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="book-illustration"><BookOpen size={76}/></div><span className="float-card card-one"><Target size={17}/> Keep improving</span><span className="float-card card-two"><Trophy size={17}/> Every step counts</span></div></section>
          <div className="section-heading"><div><span className="eyebrow">GET STARTED</span><h2>Your learning space</h2></div><button className="text-button" onClick={()=>setPage("learn")}>View all <ChevronRight size={16}/></button></div>
          <div className="quick-grid"><button className="quick-card" onClick={()=>setPage("learn")}><div className="quick-icon green"><BookMarked/></div><strong>Explore lessons</strong><span>Notes and examples for your grade</span><ChevronRight className="quick-arrow"/></button><button className="quick-card" onClick={()=>setPage("practice")}><div className="quick-icon orange"><ClipboardCheck/></div><strong>Test your knowledge</strong><span>Practise with subject assessments</span><ChevronRight className="quick-arrow"/></button><button className="quick-card" onClick={()=>setPage("tutor")}><div className="quick-icon purple"><Brain/></div><strong>Ask the AI tutor</strong><span>Get concepts explained simply</span><ChevronRight className="quick-arrow"/></button></div>
          <div className="section-heading"><div><span className="eyebrow">BUILT FOR CBC</span><h2>Learn at your own pace</h2></div></div><div className="feature-strip"><div><CalendarDays/><strong>Learn every day</strong><span>Build a steady study habit</span></div><div><Target/><strong>Know your progress</strong><span>See where you're improving</span></div><div><Languages/><strong>English & Kiswahili</strong><span>Learn in your preferred language</span></div></div></>}
        {page==="learn"&&<>{selectedTopicId ? <>
          <div className="page-intro">
            <button className="text-button" onClick={() => setSelectedTopicId(null)}>← Back to topics</button>
            <span className="eyebrow">{selectedAreaName.toUpperCase()} · LESSONS</span>
            <h2>{selectedTopicName}</h2>
            <p>Published learning materials for this topic.</p>
          </div>
          {resourcesLoading && <p>Loading lessons…</p>}
          {resourcesError && <p role="alert">Could not load lessons: {resourcesError}</p>}
          {!resourcesLoading && !resourcesError && resources.length === 0 && <div className="empty-state">
            <div className="empty-icon"><BookOpen size={32}/></div>
            <h2>No lessons published yet</h2>
            <p>There are no published lesson notes for this topic yet. Please check back later.</p>
          </div>}
          <div className="lesson-list">
            {resources.map((resource, index) => {
              const resourceTitle = String(resource.title ?? "Learning resource");
              const resourceType = String(resource.resource_type ?? "Lesson");
              const resourceContent = String(resource.content ?? "");
              const resourceUrl = String(resource.resource_url ?? "");
              return <article className="lesson-card" key={String(resource.id ?? resourceTitle + index)}>
                <div className="lesson-card-heading">
                  <span className="eyebrow">{resourceType.replace(/_/g, " ")}</span>
                  <h3>{resourceTitle}</h3>
                </div>
                {resourceContent && <div className="lesson-content">{renderLessonContent(resourceContent)}</div>}
                {resourceUrl && <a className="area-link" href={resourceUrl} target="_blank" rel="noreferrer">Open learning material <ChevronRight size={15}/></a>}
                {!resourceContent && !resourceUrl && <p>This resource does not have reading content yet.</p>}
              </article>;
            })}
          </div>
        </> : selectedAreaId ? <>
          <div className="page-intro">
            <button className="text-button" onClick={() => { setSelectedTopicId(null); setSelectedAreaId(null); }}>← Back to learning areas</button>
            <span className="eyebrow">TOPICS</span>
            <h2>{selectedAreaName}</h2>
            <p>Topics available for {grade}.</p>
          </div>
          {topicsLoading && <p>Loading topics…</p>}
          {topicsError && <p role="alert">Could not load topics: {topicsError}</p>}
          {!topicsLoading && !topicsError && topics.length === 0 && <div className="empty-state">
            <div className="empty-icon"><BookOpen size={32}/></div>
            <h2>No topics added yet</h2>
            <p>This learning area is connected to Darasani, but its topics have not been added to the database yet.</p>
          </div>}
          <div className="area-grid">
            {topics.map((topic, index) => {
              const topicTitle = String(topic.title ?? topic.name ?? "Topic");
              const detail = String(topic.description ?? topic.summary ?? "");
              return <button className="area-card" key={String(topic.id ?? topicTitle + index)} onClick={() => {
                const topicId = topic.id == null ? null : String(topic.id);
                if (!topicId) {
                  setTopicsError("This topic has no database ID, so its lessons cannot be loaded.");
                  return;
                }
                setSelectedTopicName(topicTitle);
                setSelectedTopicId(topicId);
              }}>
                <span className="area-emoji">📘</span>
                <strong>{topicTitle}</strong>
                <p>{detail || "Open this topic to explore its learning materials."}</p>
                <span className="area-link">Explore topic <ChevronRight size={15}/></span>
              </button>;
            })}
          </div>
        </> : <>
          <div className="page-intro"><span className="eyebrow">EXPLORE THE CURRICULUM</span><h2>Learning areas for {grade}</h2><p>Choose a learning area to explore notes, examples and revision resources.</p></div><div className="search-box"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search learning areas..."/></div><div className="area-grid">
          {areasLoading && <p>Loading learning areas…</p>}
          {areasError && <p role="alert">Could not load learning areas: {areasError}</p>}
          {!areasLoading && !areasError && filtered.length === 0 && <p>No learning areas have been added yet.</p>}
          {filtered.map((area, index) => {
            const name = String(area.name ?? area.title ?? area.learning_area ?? "Learning area");
            const detail = String(area.description ?? area.detail ?? "Explore learning resources for this area.");
            const gradeLabel = String(area.grade ?? area.grade_level ?? area.grades ?? area.grade_range ?? "All grades");
            const icons = ["➗", "📖", "🗣️", "🔬", "🌍", "🌱"];
            const areaId = area.id == null ? null : String(area.id);
            return <button className="area-card" key={String(area.id ?? name + index)} onClick={() => {
              if (!areaId) {
                setAreasError("This learning area has no database ID, so its topics cannot be loaded.");
                return;
              }
              setSelectedTopicId(null);
              setSelectedAreaName(name);
              setSelectedAreaId(areaId);
            }}>
              <span className="area-emoji">{icons[index % icons.length]}</span>
              <span className="area-grade">{gradeLabel}</span>
              <strong>{name}</strong>
              <p>{detail}</p>
              <span className="area-link">Explore topics <ChevronRight size={15}/></span>
            </button>;
          })}
        </div></>}</>}
                {page==="practice"&&<section className="practice-workspace">
          <div className="page-intro"><span className="eyebrow">QUESTION BANK</span><h2>Practice & quizzes</h2><p>Choose a subject and practise questions drawn from its published topics for {grade}.</p></div>
          <div className="practice-toolbar">
            <label>Subject<select value={practiceSubjectId} onChange={e=>{setPracticeSubjectId(e.target.value);setPracticeTopicId("");setSessionQuestions([]);setSessionFinished(false);}}><option value="">Choose a subject</option>{[...new Map(practiceQuestions.map(q=>[q.subject_id,{id:q.subject_id,name:q.subject_name}])).values()].map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
            <label>Topic<select value={practiceTopicId} onChange={e=>{setPracticeTopicId(e.target.value);setSessionQuestions([]);setSessionFinished(false);}}><option value="">All topics</option>{[...new Map(practiceQuestions.filter(q=>q.subject_id===practiceSubjectId).map(q=>[q.topic_id,{id:q.topic_id,name:q.topic_title}])).values()].map(topic=><option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
            <div className="mode-switch"><button className={practiceMode==="practice"?"selected":""} onClick={()=>{setPracticeMode("practice");setSessionQuestions([]);setSessionFinished(false);}}>Practice</button><button className={practiceMode==="quiz"?"selected":""} onClick={()=>{setPracticeMode("quiz");setSessionQuestions([]);setSessionFinished(false);}}>Quiz</button></div>
          </div>
          {practiceLoading&&<p className="practice-status">Loading published questions…</p>}
          {practiceError&&<p className="practice-error" role="alert">Could not load questions: {practiceError}</p>}
          {!practiceLoading&&!practiceError&&<div className="practice-summary"><strong>{practiceQuestions.filter(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId)).length} questions available</strong><span>{practiceMode==="quiz"?"A quiz selects up to 10 questions at random.":"Practice lets you work through the available questions."}</span></div>}
          {!practiceLoading&&!practiceError&&<aside className="study-guidance"><strong>Learn beyond the app</strong><p>Use these questions to practise and check your understanding. If a topic is difficult, revisit your textbook and class notes, research it using reliable sources, and ask your teacher for clarification. Darasani supports your learning; it does not replace books, independent research or classroom teaching.</p></aside>}
          {!practiceLoading&&!practiceError&&!sessionQuestions.length&&<div className="practice-start"><div className="empty-icon"><ClipboardCheck size={30}/></div><h3>{practiceSubjectId?"Ready to begin?":"Choose a subject"}</h3><p>{practiceSubjectId?"Questions are selected from the published topic question bank.":"There are no published questions for this grade yet."}</p><button className="primary-button" disabled={!practiceSubjectId||!practiceQuestions.some(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId))} onClick={()=>{const pool=practiceQuestions.filter(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId));const shuffled=[...pool].sort(()=>Math.random()-.5);setSessionQuestions(practiceMode==="quiz"?shuffled.slice(0,10):shuffled);setQuestionIndex(0);setAnswerValue("");setAnswerChecked(false);setScore(0);setSessionFinished(false);}}>Start {practiceMode==="quiz"?"quiz":"practice"} <ChevronRight size={16}/></button></div>}
          {!!sessionQuestions.length&&!sessionFinished&&(()=>{const question=sessionQuestions[questionIndex];const isShort=question.question_type==="short_answer"||question.question_type==="fill_blank";const isCorrect=answerValue.trim().toLowerCase()===question.correct_answer.trim().toLowerCase();return <article className="question-card">
            <div className="question-meta"><span>{question.subject_name} · {question.topic_title}</span><span>{question.difficulty}</span><span>Question {questionIndex+1} of {sessionQuestions.length}</span></div>
            <div className="question-progress"><span style={{width:`${((questionIndex+1)/sessionQuestions.length)*100}%`}}/></div>
            <h3>{question.question_text}</h3>
            {question.options?.length?<div className="answer-options">{question.options.map(option=><button key={option} className={answerValue===option?"chosen":""} disabled={answerChecked} onClick={()=>setAnswerValue(option)}>{option}</button>)}</div>:<input className="written-answer" value={answerValue} disabled={answerChecked} onChange={e=>setAnswerValue(e.target.value)} placeholder={question.question_type==="fill_blank"?"Type the missing word…":"Write your answer…"}/>}
            {!answerChecked?<button className="primary-button" disabled={!answerValue.trim()} onClick={()=>{setAnswerChecked(true);if(isCorrect)setScore(v=>v+1);}}>Check answer <ChevronRight size={16}/></button>:<div className={isCorrect?"answer-feedback correct":"answer-feedback incorrect"}><strong>{isCorrect?"Correct!":isShort?"Compare your response":"Not quite. Keep learning."}</strong><p><b>Answer:</b> {question.correct_answer}</p>{question.explanation&&<p>{question.explanation}</p>}<button className="primary-button" onClick={()=>{if(questionIndex+1>=sessionQuestions.length){setSessionFinished(true);}else{setQuestionIndex(v=>v+1);setAnswerValue("");setAnswerChecked(false);}}}>{questionIndex+1>=sessionQuestions.length?"See results":"Next question"} <ChevronRight size={16}/></button></div>}
          </article>;})()}
          {sessionFinished&&<div className="practice-result"><div className="empty-icon"><Trophy size={30}/></div><h3>{practiceMode==="quiz"?"Quiz complete!":"Practice session complete!"}</h3><p>You answered {score} out of {sessionQuestions.length} questions correctly.</p><strong className="result-score">{Math.round((score/Math.max(sessionQuestions.length,1))*100)}%</strong><button className="primary-button" onClick={()=>{setSessionQuestions([]);setSessionFinished(false);setQuestionIndex(0);setAnswerValue("");setAnswerChecked(false);}}>Try again <ChevronRight size={16}/></button></div>}
        </section>}
        {page==="tutor" && <section className="tutor-access">
          <div className="page-intro"><span className="eyebrow">YOUR AI LEARNING COMPANION</span><h2>Learn with your AI tutor</h2><p>Get step-by-step explanations grounded in Darasani learning materials.</p></div>
          {accessLoading && <p>Checking your account and subscription…</p>}
          {!accessLoading && !authUserId && <div className="access-card"><div className="empty-icon"><Brain size={30}/></div><h3>Sign in to continue</h3><p>Create a student or teacher account to access the AI learning tutor.</p><button className="primary-button" onClick={() => setAuthOpen(true)}>Sign in or register <ChevronRight size={16}/></button></div>}
          {!accessLoading && authUserId && accessError && <div className="access-card"><h3>Account verification needed</h3><p>{accessError}</p></div>}
          {!accessLoading && accountProfile?.role === "pending_teacher" && <div className="access-card"><h3>Teacher approval pending</h3><p>Your account has been created. An administrator must approve your teacher account before you can use teacher features.</p></div>}
          {!accessLoading && accountProfile && accountProfile.role !== "pending_teacher" && !["student","teacher"].includes(accountProfile.role) && <div className="access-card"><h3>Tutor access is for learners and approved teachers</h3><p>This account type does not include AI tutor access.</p></div>}
          {!accessLoading && accountProfile && ["student","teacher"].includes(accountProfile.role) && !subscriptionActive && !accessError && <div className="access-card"><div className="empty-icon"><Brain size={30}/></div><h3>Subscription required</h3><p>AI tutor access is included with an active Darasani subscription of KSh 100 per month. Your subscription status is not currently active.</p></div>}
          {!accessLoading && accountProfile && ["student","teacher"].includes(accountProfile.role) && subscriptionActive && <div className="access-card"><div className="empty-icon"><Sparkles size={30}/></div><h3>Your account is eligible</h3><p>Your subscription is active. The Gemini tutoring service is the next integration step.</p><span className="access-status">Account and subscription verified</span></div>}
        </section>}
        {page==="progress"&&<div className="empty-state"><div className="empty-icon"><Trophy size={32}/></div><span className="eyebrow">YOUR LEARNING JOURNEY</span><h2>Your progress starts here</h2><p>Create a learner account to save your learning activity, quiz scores, achievements and improvement over time.</p><button className="primary-button" onClick={()=>setPage("learn")}>Explore learning areas <ChevronRight size={17}/></button></div>}
        {page==="community"&&<div className="empty-state"><div className="empty-icon"><Users size={32}/></div><span className="eyebrow">YOUR LEARNING JOURNEY</span><h2>A community that helps you grow</h2><p>Connect with teachers and fellow learners through subject discussions and guided learning groups.</p><button className="primary-button" onClick={()=>setPage("learn")}>Explore learning areas <ChevronRight size={17}/></button></div>}import { useEffect, useMemo, useState } from "react";
import {
  BookOpen, GraduationCap, Users, Brain, ClipboardCheck, Trophy, Menu, X,
  Search, Bell, ChevronRight, Sparkles, BookMarked, CalendarDays, Target,
  Languages, Moon, Sun
} from "lucide-react";
import { supabase } from "./lib/supabase";
import AuthModal from "./components/AuthModal";

type Page = "home" | "learn" | "practice" | "tutor" | "progress" | "community";
type BackendStatus = "checking" | "connected" | "error" | "not-configured";
type AccountProfile = { id: string; full_name: string; username: string | null; role: string; grade: number | null };
type PracticeQuestion = {
  id: string; topic_id: string; question_text: string; question_type: string;
  options: string[] | null; correct_answer: string; explanation: string | null;
  difficulty: string; topic_title: string; subject_id: string; subject_name: string;
};

type LessonBlock =
  | { kind: "heading"; text: string }
  | { kind: "subheading"; text: string }
  | { kind: "bullets" | "numbers"; lines: string[] }
  | { kind: "paragraph" | "dialogue"; lines: string[] };

function renderInlineFormatting(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part
  );
}

function renderLessonContent(content: string) {
  const normalized = content
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+(?=#{1,6}\s)/g, "\n");
  const knownHeadings = [
    "Learning objectives", "Introduction", "Key concepts", "Key terms",
    "Language focus", "Topic-specific concepts and examples", "Applying the knowledge",
    "Guided learning activities", "Guided practice", "Common errors to avoid",
    "Summary and self-assessment", "Worked examples", "Examples",
    "Practice activities", "Assessment", "Revision questions",
    "Learning activities", "Conclusion", "Kenyan context and assessment"
  ];
  const blocks: LessonBlock[] = [];
  normalized.split("\n").forEach(rawLine => {
    const line = rawLine.trim();
    if (!line) return;
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const headingText = heading[2].trim();
      const known = knownHeadings.find(label =>
        headingText === label || headingText.startsWith(label + " ")
      );
      if (known) {
        blocks.push({ kind: level <= 2 ? "heading" : "subheading", text: known });
        const remainder = headingText.slice(known.length).trim();
        if (remainder) blocks.push({ kind: "paragraph", lines: [remainder] });
      } else {
        blocks.push({ kind: level <= 2 ? "heading" : "subheading", text: headingText });
      }
      return;
    }
    if (/^(?:•|[-–])\s+/.test(line)) {
      blocks.push({ kind: "bullets", lines: [line.replace(/^(?:•|[-–])\s+/, "")] });
      return;
    }
    if (/^\d+[.)]\s+/.test(line)) {
      blocks.push({ kind: "numbers", lines: [line.replace(/^\d+[.)]\s+/, "")] });
      return;
    }
    blocks.push({ kind: "paragraph", lines: [line] });
  });

  return blocks.map((block, index) => {
    if (block.kind === "heading") {
      return <h4 className="lesson-section-heading" key={index}>{renderInlineFormatting(block.text)}</h4>;
    }
    if (block.kind === "subheading") {
      return <h5 className="lesson-subheading" key={index}>{renderInlineFormatting(block.text)}</h5>;
    }
    if (block.kind === "bullets" || block.kind === "numbers") {
      const List = block.kind === "bullets" ? "ul" : "ol";
      return <List className="lesson-list-items" key={index}>
        {block.lines.map((line, itemIndex) => <li key={itemIndex}>{renderInlineFormatting(line)}</li>)}
      </List>;
    }
    if (block.kind === "dialogue") {
      return <div className="lesson-dialogue" key={index}>
        {block.lines.map((line, lineIndex) => <p key={lineIndex}>{renderInlineFormatting(line)}</p>)}
      </div>;
    }
    return <p className="lesson-paragraph" key={index}>
      {block.lines.map((line, lineIndex) => <span key={lineIndex}>{lineIndex > 0 ? " " : ""}{renderInlineFormatting(line)}</span>)}
    </p>;
  });
}

const nav: { id: Page; label: string; icon: typeof BookOpen }[] = [
  { id: "home", label: "Overview", icon: BookOpen },
  { id: "learn", label: "Learning areas", icon: GraduationCap },
  { id: "practice", label: "Practice & quizzes", icon: ClipboardCheck },
  { id: "tutor", label: "AI learning tutor", icon: Brain },
  { id: "progress", label: "My progress", icon: Trophy },
  { id: "community", label: "Community", icon: Users },
];


export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [grade, setGrade] = useState("Grade 6");
  const [search, setSearch] = useState("");
  const [dark, setDark] = useState(false);
  const [menu, setMenu] = useState(false);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("checking");
  const [learningAreas, setLearningAreas] = useState<Record<string, unknown>[]>([]);
  const [areasLoading, setAreasLoading] = useState(false);
  const [areasError, setAreasError] = useState<string | null>(null);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [selectedAreaName, setSelectedAreaName] = useState("");
  const [topics, setTopics] = useState<Record<string, unknown>[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [topicsError, setTopicsError] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [selectedTopicName, setSelectedTopicName] = useState("");
  const [resources, setResources] = useState<Record<string, unknown>[]>([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [resourcesError, setResourcesError] = useState<string | null>(null);
  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [practiceSubjectId, setPracticeSubjectId] = useState("");
  const [practiceTopicId, setPracticeTopicId] = useState("");
  const [practiceMode, setPracticeMode] = useState<"practice" | "quiz">("practice");
  const [sessionQuestions, setSessionQuestions] = useState<PracticeQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerValue, setAnswerValue] = useState("");
  const [answerChecked, setAnswerChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [accountProfile, setAccountProfile] = useState<AccountProfile | null>(null);
  const [subscriptionActive, setSubscriptionActive] = useState(false);
  const [accessLoading, setAccessLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) { setAccessLoading(false); return; }
    let active = true;
    const loadAccount = async (userId: string | null) => {
      if (!userId) {
        if (active) { setAuthUserId(null); setAccountProfile(null); setSubscriptionActive(false); setAccessError(null); setAccessLoading(false); }
        return;
      }
      if (active) { setAuthUserId(userId); setAccessLoading(true); setAccessError(null); }
      const { data: profile, error: profileError } = await client
        .from("profiles").select("id, full_name, username, role, grade").eq("id", userId).maybeSingle();
      if (!active) return;
      if (profileError || !profile) {
        setAccountProfile(null);
        setSubscriptionActive(false);
        setAccessError(profileError?.message ?? "Your account profile could not be loaded.");
        setAccessLoading(false);
        return;
      }
      setAccountProfile(profile as AccountProfile);
      if (profile.grade) setGrade(`Grade ${profile.grade}`);
      const { data: subscription, error: subscriptionError } = await client
        .from("subscriptions").select("status, expires_at").eq("user_id", userId)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (subscriptionError) {
        setSubscriptionActive(false);
        setAccessError("We could not verify your subscription. Please try again.");
      } else {
        const validStatus = subscription?.status === "active" || subscription?.status === "grace_period";
        const notExpired = !subscription?.expires_at || new Date(subscription.expires_at).getTime() > Date.now();
        setSubscriptionActive(Boolean(validStatus && notExpired));
      }
      setAccessLoading(false);
    };
    void client.auth.getSession().then(({ data }) => loadAccount(data.session?.user.id ?? null));
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      void loadAccount(session?.user.id ?? null);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    const client = supabase;

    if (client === null) {
      setBackendStatus("not-configured");
      setAreasError("The database is not configured.");
      return;
    }

    let isMounted = true;

    const loadLearningAreas = async (db: NonNullable<typeof supabase>) => {
      setAreasLoading(true);
      const { data, error } = await db
        .from("learning_areas")
        .select("*");

      if (!isMounted) return;

      if (error) {
        setBackendStatus("error");
        setAreasError(error.message);
      } else {
        setBackendStatus("connected");
        setLearningAreas((data ?? []) as Record<string, unknown>[]);
        setAreasError(null);
      }

      setAreasLoading(false);
    };

    void loadLearningAreas(client);

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedAreaId) {
      setTopics([]);
      setTopicsError(null);
      return;
    }

    const client = supabase;
    if (!client) {
      setTopicsError("The database is not configured.");
      return;
    }

    let isMounted = true;
    const loadTopics = async () => {
      setTopicsLoading(true);
      setTopicsError(null);
      const { data, error } = await client
        .from("topics")
        .select("*")
        .eq("learning_area_id", selectedAreaId)
        .order("title", { ascending: true });

      if (!isMounted) return;
      if (error) {
        setTopicsError(error.message);
        setTopics([]);
      } else {
        setTopics((data ?? []) as Record<string, unknown>[]);
      }
      setTopicsLoading(false);
    };

    void loadTopics();
    return () => {
      isMounted = false;
    };
  }, [selectedAreaId]);

  useEffect(() => {
    if (!selectedTopicId) {
      setResources([]);
      setResourcesError(null);
      return;
    }

    const client = supabase;
    if (!client) {
      setResourcesError("The database is not configured.");
      return;
    }

    let isMounted = true;
    const loadResources = async () => {
      setResourcesLoading(true);
      setResourcesError(null);
      const { data, error } = await client
        .from("learning_resources")
        .select("id, title, content, resource_type, resource_url, created_at")
        .eq("topic_id", selectedTopicId)
        .eq("is_published", true)
        .order("created_at", { ascending: true });

      if (!isMounted) return;
      if (error) {
        setResourcesError(error.message);
        setResources([]);
      } else {
        setResources((data ?? []) as Record<string, unknown>[]);
      }
      setResourcesLoading(false);
    };

    void loadResources();
    return () => {
      isMounted = false;
    };
  }, [selectedTopicId]);

  useEffect(() => {
    if (page !== "practice") return;
    const client = supabase;
    if (!client) {
      setPracticeError("The database is not configured.");
      return;
    }
    let isMounted = true;
    const loadPracticeQuestions = async () => {
      setPracticeLoading(true);
      setPracticeError(null);
      const gradeNumber = Number(grade.match(/\d+/)?.[0] ?? 6);
      const { data: topicRows, error: topicError } = await client
        .from("topics")
        .select("id, title, learning_area_id, learning_areas!inner(id, name, grade, is_published)")
        .eq("is_published", true)
        .eq("learning_areas.grade", gradeNumber)
        .eq("learning_areas.is_published", true);
      if (!isMounted) return;
      if (topicError) {
        setPracticeError(topicError.message);
        setPracticeQuestions([]);
        setPracticeLoading(false);
        return;
      }
      const topicsForGrade = (topicRows ?? []) as unknown as Array<{
        id: string; title: string; learning_area_id: string;
        learning_areas: { id: string; name: string; grade: number; is_published: boolean };
      }>;
      const topicIds = topicsForGrade.map(topic => topic.id);
      if (topicIds.length === 0) {
        setPracticeQuestions([]);
        setPracticeLoading(false);
        return;
      }
      // Supabase/PostgREST can cap a response at the configured maximum row count.
      // Fetch in pages so larger grade question banks are not silently truncated.
      const pageSize = 500;
      const questionRows: Omit<PracticeQuestion, "topic_title" | "subject_id" | "subject_name">[] = [];
      let questionError: { message: string } | null = null;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await client
          .from("questions")
          .select("id, topic_id, question_text, question_type, options, correct_answer, explanation, difficulty")
          .in("topic_id", topicIds)
          .eq("is_published", true)
          .order("created_at", { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (!isMounted) return;
        if (error) {
          questionError = error;
          break;
        }
        const batch = (data ?? []) as unknown as Omit<PracticeQuestion, "topic_title" | "subject_id" | "subject_name">[];
        questionRows.push(...batch);
        if (batch.length < pageSize) break;
      }
      if (!isMounted) return;
      if (questionError) {
        setPracticeError(questionError.message);
        setPracticeQuestions([]);
      } else {
        const topicMap = new Map(topicsForGrade.map(topic => [topic.id, topic]));
        const enriched = questionRows
          .map(question => {
            const topic = topicMap.get(question.topic_id);
            return topic ? {
              ...question, topic_title: topic.title,
              subject_id: topic.learning_areas.id, subject_name: topic.learning_areas.name
            } : null;
          }).filter((question): question is PracticeQuestion => question !== null);
        setPracticeQuestions(enriched);
        setPracticeSubjectId(current => enriched.some(question => question.subject_id === current) ? current : (enriched[0]?.subject_id || ""));
      }
      setPracticeLoading(false);
    };
    void loadPracticeQuestions();
    return () => { isMounted = false; };
  }, [page, grade]);

  const filtered = useMemo(
    () => learningAreas.filter(area => {
      const name = String(area.name ?? area.title ?? area.learning_area ?? "");
      const detail = String(area.description ?? area.detail ?? "");
      const gradeFields = [
        area.grade, area.grade_level, area.grades, area.grade_range,
        area.applicable_grades, area.grade_levels,
      ].filter(value => value !== null && value !== undefined && value !== "");
      const selectedGrade = Number(grade.match(/\d+/)?.[0]);
      const supportsGrade = (value: unknown): boolean => {
        if (Array.isArray(value)) return value.some(supportsGrade);
        if (typeof value === "number") return value === selectedGrade;
        if (typeof value !== "string") return false;
        const numbers = value.match(/\d+/g)?.map(Number) ?? [];
        if (numbers.length === 0) return true;
        if (/[-–—]|\\bto\\b/i.test(value) && numbers.length >= 2) {
          return selectedGrade >= Math.min(numbers[0], numbers[1]) &&
            selectedGrade <= Math.max(numbers[0], numbers[1]);
        }
        return numbers.includes(selectedGrade);
      };
      const gradeMatches = gradeFields.length === 0 || gradeFields.some(supportsGrade);
      const searchMatches = `${name} ${detail}`.toLowerCase().includes(search.trim().toLowerCase());
      return gradeMatches && searchMatches;
    }),
    [learningAreas, search, grade]
  );
  const title = nav.find(n => n.id === page)?.label ?? "Overview";

  return <div className={dark ? "app dark" : "app"}>
    <aside className={menu ? "sidebar open" : "sidebar"}>
      <div className="brand"><div className="brand-mark"><BookOpen size={22}/></div><div><strong>Darasani</strong><span>Your Learning Companion</span></div><button className="icon-button mobile-close" onClick={() => setMenu(false)} aria-label="Close menu"><X/></button></div>
      <div className="nav-label">LEARNING SPACE</div>
      <nav>{nav.map(({id,label,icon:Icon}) => <button key={id} className={page===id?"nav-item active":"nav-item"} onClick={() => {setPage(id);setMenu(false)}}><Icon size={19}/><span>{label}</span>{page===id&&<i/>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><Sparkles size={18}/><strong>Small steps. Big growth.</strong><p>Keep learning a little every day.</p></div><div className="profile-row"><div className="avatar">{accountProfile?.full_name?.charAt(0)?.toUpperCase() || "S"}</div><div><strong>{accountProfile?.full_name || "Welcome, learner"}</strong><span>{accountProfile ? accountProfile.role.replace("_", " ") : "Guest preview"}</span></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="topbar-left"><button className="icon-button menu-toggle" onClick={() => setMenu(true)} aria-label="Open menu"><Menu/></button><div><span className="eyebrow">DARASANI LEARNING SPACE</span><h1>{title}</h1></div></div>
        <div className="top-actions"><label className="grade-select"><GraduationCap size={17}/><select value={grade} onChange={e=>setGrade(e.target.value)} aria-label="Select grade">{[6,7,8,9].map(g=><option key={g}>Grade {g}</option>)}</select></label><button className="icon-button" onClick={()=>setDark(!dark)} aria-label="Toggle theme">{dark?<Sun size={19}/>:<Moon size={19}/>}</button><button className="icon-button notification" aria-label="Notifications"><Bell size={19}/></button><button className="sign-in" onClick={() => authUserId ? void supabase?.auth.signOut() : setAuthOpen(true)}>{authUserId ? "Sign out" : "Sign in"} <ChevronRight size={16}/></button></div>
      </header>
      <div className="content">
        {page==="home"&&<><section className="welcome-panel"><div className="welcome-copy"><span className="pill"><Sparkles size={14}/> YOUR LEARNING JOURNEY</span><h2>Discover. Learn.<br/><em>Grow every day.</em></h2><p>Build your knowledge, practise what you've learned and become confident in every subject.</p><button className="primary-button" onClick={()=>setPage("learn")}>Explore learning areas <ChevronRight size={17}/></button></div><div className="welcome-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="book-illustration"><BookOpen size={76}/></div><span className="float-card card-one"><Target size={17}/> Keep improving</span><span className="float-card card-two"><Trophy size={17}/> Every step counts</span></div></section>
          <div className="section-heading"><div><span className="eyebrow">GET STARTED</span><h2>Your learning space</h2></div><button className="text-button" onClick={()=>setPage("learn")}>View all <ChevronRight size={16}/></button></div>
          <div className="quick-grid"><button className="quick-card" onClick={()=>setPage("learn")}><div className="quick-icon green"><BookMarked/></div><strong>Explore lessons</strong><span>Notes and examples for your grade</span><ChevronRight className="quick-arrow"/></button><button className="quick-card" onClick={()=>setPage("practice")}><div className="quick-icon orange"><ClipboardCheck/></div><strong>Test your knowledge</strong><span>Practise with subject assessments</span><ChevronRight className="quick-arrow"/></button><button className="quick-card" onClick={()=>setPage("tutor")}><div className="quick-icon purple"><Brain/></div><strong>Ask the AI tutor</strong><span>Get concepts explained simply</span><ChevronRight className="quick-arrow"/></button></div>
          <div className="section-heading"><div><span className="eyebrow">BUILT FOR CBC</span><h2>Learn at your own pace</h2></div></div><div className="feature-strip"><div><CalendarDays/><strong>Learn every day</strong><span>Build a steady study habit</span></div><div><Target/><strong>Know your progress</strong><span>See where you're improving</span></div><div><Languages/><strong>English & Kiswahili</strong><span>Learn in your preferred language</span></div></div></>}
        {page==="learn"&&<>{selectedTopicId ? <>
          <div className="page-intro">
            <button className="text-button" onClick={() => setSelectedTopicId(null)}>← Back to topics</button>
            <span className="eyebrow">{selectedAreaName.toUpperCase()} · LESSONS</span>
            <h2>{selectedTopicName}</h2>
            <p>Published learning materials for this topic.</p>
          </div>
          {resourcesLoading && <p>Loading lessons…</p>}
          {resourcesError && <p role="alert">Could not load lessons: {resourcesError}</p>}
          {!resourcesLoading && !resourcesError && resources.length === 0 && <div className="empty-state">
            <div className="empty-icon"><BookOpen size={32}/></div>
            <h2>No lessons published yet</h2>
            <p>There are no published lesson notes for this topic yet. Please check back later.</p>
          </div>}
          <div className="lesson-list">
            {resources.map((resource, index) => {
              const resourceTitle = String(resource.title ?? "Learning resource");
              const resourceType = String(resource.resource_type ?? "Lesson");
              const resourceContent = String(resource.content ?? "");
              const resourceUrl = String(resource.resource_url ?? "");
              return <article className="lesson-card" key={String(resource.id ?? resourceTitle + index)}>
                <div className="lesson-card-heading">
                  <span className="eyebrow">{resourceType.replace(/_/g, " ")}</span>
                  <h3>{resourceTitle}</h3>
                </div>
                {resourceContent && <div className="lesson-content">{renderLessonContent(resourceContent)}</div>}
                {resourceUrl && <a className="area-link" href={resourceUrl} target="_blank" rel="noreferrer">Open learning material <ChevronRight size={15}/></a>}
                {!resourceContent && !resourceUrl && <p>This resource does not have reading content yet.</p>}
              </article>;
            })}
          </div>
        </> : selectedAreaId ? <>
          <div className="page-intro">
            <button className="text-button" onClick={() => { setSelectedTopicId(null); setSelectedAreaId(null); }}>← Back to learning areas</button>
            <span className="eyebrow">TOPICS</span>
            <h2>{selectedAreaName}</h2>
            <p>Topics available for {grade}.</p>
          </div>
          {topicsLoading && <p>Loading topics…</p>}
          {topicsError && <p role="alert">Could not load topics: {topicsError}</p>}
          {!topicsLoading && !topicsError && topics.length === 0 && <div className="empty-state">
            <div className="empty-icon"><BookOpen size={32}/></div>
            <h2>No topics added yet</h2>
            <p>This learning area is connected to Darasani, but its topics have not been added to the database yet.</p>
          </div>}
          <div className="area-grid">
            {topics.map((topic, index) => {
              const topicTitle = String(topic.title ?? topic.name ?? "Topic");
              const detail = String(topic.description ?? topic.summary ?? "");
              return <button className="area-card" key={String(topic.id ?? topicTitle + index)} onClick={() => {
                const topicId = topic.id == null ? null : String(topic.id);
                if (!topicId) {
                  setTopicsError("This topic has no database ID, so its lessons cannot be loaded.");
                  return;
                }
                setSelectedTopicName(topicTitle);
                setSelectedTopicId(topicId);
              }}>
                <span className="area-emoji">📘</span>
                <strong>{topicTitle}</strong>
                <p>{detail || "Open this topic to explore its learning materials."}</p>
                <span className="area-link">Explore topic <ChevronRight size={15}/></span>
              </button>;
            })}
          </div>
        </> : <>
          <div className="page-intro"><span className="eyebrow">EXPLORE THE CURRICULUM</span><h2>Learning areas for {grade}</h2><p>Choose a learning area to explore notes, examples and revision resources.</p></div><div className="search-box"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search learning areas..."/></div><div className="area-grid">
          {areasLoading && <p>Loading learning areas…</p>}
          {areasError && <p role="alert">Could not load learning areas: {areasError}</p>}
          {!areasLoading && !areasError && filtered.length === 0 && <p>No learning areas have been added yet.</p>}
          {filtered.map((area, index) => {
            const name = String(area.name ?? area.title ?? area.learning_area ?? "Learning area");
            const detail = String(area.description ?? area.detail ?? "Explore learning resources for this area.");
            const gradeLabel = String(area.grade ?? area.grade_level ?? area.grades ?? area.grade_range ?? "All grades");
            const icons = ["➗", "📖", "🗣️", "🔬", "🌍", "🌱"];
            const areaId = area.id == null ? null : String(area.id);
            return <button className="area-card" key={String(area.id ?? name + index)} onClick={() => {
              if (!areaId) {
                setAreasError("This learning area has no database ID, so its topics cannot be loaded.");
                return;
              }
              setSelectedTopicId(null);
              setSelectedAreaName(name);
              setSelectedAreaId(areaId);
            }}>
              <span className="area-emoji">{icons[index % icons.length]}</span>
              <span className="area-grade">{gradeLabel}</span>
              <strong>{name}</strong>
              <p>{detail}</p>
              <span className="area-link">Explore topics <ChevronRight size={15}/></span>
            </button>;
          })}
        </div></>}</>}
                {page==="practice"&&<section className="practice-workspace">
          <div className="page-intro"><span className="eyebrow">QUESTION BANK</span><h2>Practice & quizzes</h2><p>Choose a subject and practise questions drawn from its published topics for {grade}.</p></div>
          <div className="practice-toolbar">
            <label>Subject<select value={practiceSubjectId} onChange={e=>{setPracticeSubjectId(e.target.value);setPracticeTopicId("");setSessionQuestions([]);setSessionFinished(false);}}><option value="">Choose a subject</option>{[...new Map(practiceQuestions.map(q=>[q.subject_id,{id:q.subject_id,name:q.subject_name}])).values()].map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
            <label>Topic<select value={practiceTopicId} onChange={e=>{setPracticeTopicId(e.target.value);setSessionQuestions([]);setSessionFinished(false);}}><option value="">All topics</option>{[...new Map(practiceQuestions.filter(q=>q.subject_id===practiceSubjectId).map(q=>[q.topic_id,{id:q.topic_id,name:q.topic_title}])).values()].map(topic=><option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
            <div className="mode-switch"><button className={practiceMode==="practice"?"selected":""} onClick={()=>{setPracticeMode("practice");setSessionQuestions([]);setSessionFinished(false);}}>Practice</button><button className={practiceMode==="quiz"?"selected":""} onClick={()=>{setPracticeMode("quiz");setSessionQuestions([]);setSessionFinished(false);}}>Quiz</button></div>
          </div>
          {practiceLoading&&<p className="practice-status">Loading published questions…</p>}
          {practiceError&&<p className="practice-error" role="alert">Could not load questions: {practiceError}</p>}
          {!practiceLoading&&!practiceError&&<div className="practice-summary"><strong>{practiceQuestions.filter(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId)).length} questions available</strong><span>{practiceMode==="quiz"?"A quiz selects up to 10 questions at random.":"Practice lets you work through the available questions."}</span></div>}
          {!practiceLoading&&!practiceError&&<aside className="study-guidance"><strong>Learn beyond the app</strong><p>Use these questions to practise and check your understanding. If a topic is difficult, revisit your textbook and class notes, research it using reliable sources, and ask your teacher for clarification. Darasani supports your learning; it does not replace books, independent research or classroom teaching.</p></aside>}
          {!practiceLoading&&!practiceError&&!sessionQuestions.length&&<div className="practice-start"><div className="empty-icon"><ClipboardCheck size={30}/></div><h3>{practiceSubjectId?"Ready to begin?":"Choose a subject"}</h3><p>{practiceSubjectId?"Questions are selected from the published topic question bank.":"There are no published questions for this grade yet."}</p><button className="primary-button" disabled={!practiceSubjectId||!practiceQuestions.some(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId))} onClick={()=>{const pool=practiceQuestions.filter(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId));const shuffled=[...pool].sort(()=>Math.random()-.5);setSessionQuestions(practiceMode==="quiz"?shuffled.slice(0,10):shuffled);setQuestionIndex(0);setAnswerValue("");setAnswerChecked(false);setScore(0);setSessionFinished(false);}}>Start {practiceMode==="quiz"?"quiz":"practice"} <ChevronRight size={16}/></button></div>}
          {!!sessionQuestions.length&&!sessionFinished&&(()=>{const question=sessionQuestions[questionIndex];const isShort=question.question_type==="short_answer"||question.question_type==="fill_blank";const isCorrect=answerValue.trim().toLowerCase()===question.correct_answer.trim().toLowerCase();return <article className="question-card">
            <div className="question-meta"><span>{question.subject_name} · {question.topic_title}</span><span>{question.difficulty}</span><span>Question {questionIndex+1} of {sessionQuestions.length}</span></div>
            <div className="question-progress"><span style={{width:`${((questionIndex+1)/sessionQuestions.length)*100}%`}}/></div>
            <h3>{question.question_text}</h3>
            {question.options?.length?<div className="answer-options">{question.options.map(option=><button key={option} className={answerValue===option?"chosen":""} disabled={answerChecked} onClick={()=>setAnswerValue(option)}>{option}</button>)}</div>:<input className="written-answer" value={answerValue} disabled={answerChecked} onChange={e=>setAnswerValue(e.target.value)} placeholder={question.question_type==="fill_blank"?"Type the missing word…":"Write your answer…"}/>}
            {!answerChecked?<button className="primary-button" disabled={!answerValue.trim()} onClick={()=>{setAnswerChecked(true);if(isCorrect)setScore(v=>v+1);}}>Check answer <ChevronRight size={16}/></button>:<div className={isCorrect?"answer-feedback correct":"answer-feedback incorrect"}><strong>{isCorrect?"Correct!":isShort?"Compare your response":"Not quite. Keep learning."}</strong><p><b>Answer:</b> {question.correct_answer}</p>{question.explanation&&<p>{question.explanation}</p>}<button className="primary-button" onClick={()=>{if(questionIndex+1>=sessionQuestions.length){setSessionFinished(true);}else{setQuestionIndex(v=>v+1);setAnswerValue("");setAnswerChecked(false);}}}>{questionIndex+1>=sessionQuestions.length?"See results":"Next question"} <ChevronRight size={16}/></button></div>}
          </article>;})()}
          {sessionFinished&&<div className="practice-result"><div className="empty-icon"><Trophy size={30}/></div><h3>{practiceMode==="quiz"?"Quiz complete!":"Practice session complete!"}</h3><p>You answered {score} out of {sessionQuestions.length} questions correctly.</p><strong className="result-score">{Math.round((score/Math.max(sessionQuestions.length,1))*100)}%</strong><button className="primary-button" onClick={()=>{setSessionQuestions([]);setSessionFinished(false);setQuestionIndex(0);setAnswerValue("");setAnswerChecked(false);}}>Try again <ChevronRight size={16}/></button></div>}
        </section>}
        {page==="tutor" && <section className="tutor-access">
          <div className="page-intro"><span className="eyebrow">YOUR AI LEARNING COMPANION</span><h2>Learn with your AI tutor</h2><p>Get step-by-step explanations grounded in Darasani learning materials.</p></div>
          {accessLoading && <p>Checking your account and subscription…</p>}
          {!accessLoading && !authUserId && <div className="access-card"><div className="empty-icon"><Brain size={30}/></div><h3>Sign in to continue</h3><p>Create a student or teacher account to access the AI learning tutor.</p><button className="primary-button" onClick={() => setAuthOpen(true)}>Sign in or register <ChevronRight size={16}/></button></div>}
          {!accessLoading && authUserId && accessError && <div className="access-card"><h3>Account verification needed</h3><p>{accessError}</p></div>}
          {!accessLoading && accountProfile?.role === "pending_teacher" && <div className="access-card"><h3>Teacher approval pending</h3><p>Your account has been created. An administrator must approve your teacher account before you can use teacher features.</p></div>}
          {!accessLoading && accountProfile && accountProfile.role !== "pending_teacher" && !["student","teacher"].includes(accountProfile.role) && <div className="access-card"><h3>Tutor access is for learners and approved teachers</h3><p>This account type does not include AI tutor access.</p></div>}
          {!accessLoading && accountProfile && ["student","teacher"].includes(accountProfile.role) && !subscriptionActive && !accessError && <div className="access-card"><div className="empty-icon"><Brain size={30}/></div><h3>Subscription required</h3><p>AI tutor access is included with an active Darasani subscription of KSh 100 per month. Your subscription status is not currently active.</p></div>}
          {!accessLoading && accountProfile && ["student","teacher"].includes(accountProfile.role) && subscriptionActive && <div className="access-card"><div className="empty-icon"><Sparkles size={30}/></div><h3>Your account is eligible</h3><p>Your subscription is active. The Gemini tutoring service is the next integration step.</p><span className="access-status">Account and subscription verified</span></div>}
        </section>}
        {(page==="progress"||page==="community")&&<div className="empty-state"><div className="empty-icon">{page==="tutor"?<Brain size={32}/>:page==="progress"?<Trophy size={32}/>:<Users size={32}/>}</div><span className="eyebrow">{page==="tutor"?"YOUR AI LEARNING COMPANION":"YOUR LEARNING JOURNEY"}</span><h2>{page==="tutor"?"Curious about something?":page==="progress"?"Your progress starts here":"A community that helps you grow"}</h2><p>{page==="tutor"?"The Darasani AI tutor will explain difficult concepts step by step in simple English or Kiswahili. Sign in to access the tutor.":page==="progress"?"Create a learner account to save your learning activity, quiz scores, achievements and improvement over time.":"Connect with teachers and fellow learners through subject discussions and guided learning groups."}</p><button className="primary-button" onClick={()=>setPage("learn")}>Explore learning areas <ChevronRight size={17}/></button></div>}
      </div>
      <footer><span>© {new Date().getFullYear()} Darasani</span><span>Learn with purpose. Grow with confidence.</span><span className={backendStatus==="connected"?"connection online":"connection"}>{backendStatus==="checking"?"Checking database…":backendStatus==="connected"?"Database connected":backendStatus==="error"?"Database connection error":"Preview mode — backend not configured"}</span></footer>
    </main>{authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}{menu&&<button className="scrim" aria-label="Close navigation" onClick={()=>setMenu(false)}/>}
  </div>;
}
