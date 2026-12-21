import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  BookOpen, GraduationCap, Users, Brain, ClipboardCheck, Trophy, Menu, X,
  Search, Bell, Download, ChevronRight, Sparkles, BookMarked, Target,
  Moon, Sun, Award, LogOut, RefreshCw, Share2, Smartphone, UserRound, MoreHorizontal, Eye, EyeOff
} from "lucide-react";
import { supabase } from "./lib/supabase";
import TeacherDashboard from "./TeacherDashboard";
import ParentDashboard from "./ParentDashboard";
import AdminPortal from "./AdminPortal";
import PasswordReset from "./PasswordReset";
import StudentParentRequests from "./StudentParentRequests";
import CommunityWorkspace from "./CommunityWorkspace";

type Page = "home" | "learn" | "practice" | "tutor" | "progress" | "community" | "updates" | "profile";
type BackendStatus = "checking" | "connected" | "error" | "not-configured";
type UpdateCheckState = "checking" | "current" | "available" | "error";
type ApkUpdaterPlugin = { downloadAndInstall(options: { url: string }): Promise<{ downloadId: number }> };
const ApkUpdater = registerPlugin<ApkUpdaterPlugin>("ApkUpdater");
type NativeSharePlugin = { share(options: { title: string; text: string; url: string }): Promise<void> };
const NativeShare = registerPlugin<NativeSharePlugin>("NativeShare");
type StudentProfile = { id: string; full_name: string; username: string | null; role: string; grade: number | null; student_code: string | null };
type PracticeProgress = { id: string; grade: number; mode: "practice" | "quiz"; score: number; total_questions: number; completed_at: string; learning_areas: { name: string } | null };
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
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|__[^_]+__)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.startsWith("__") && part.endsWith("__")) return <u key={index}>{part.slice(2, -2)}</u>;
    return part;
  });
}

function renderLessonContent(content: string) {
  const normalized = content
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+(?=#{1,6}\s)/g, "\n");
  const knownHeadings = [
    "Learning objectives", "Introduction", "Key concepts", "Key terms",
    "Language focus", "Topic-specific concepts and examples", "Applying the knowledge",
    "Guided learning activities", "Guided practice", "Common errors to avoid",
    "Summary and self-assessment", "Worked examples", "Examples", "Problem",
    "What we need to find", "Step-by-step solution", "Final answer", "Check your answer",
    "Why this works", "Common mistake", "Practice activities", "Assessment", "Revision questions",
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

const APP_VERSION = import.meta.env.VITE_APP_VERSION || __APP_VERSION__;
const APK_DOWNLOAD_URL = "https://github.com/Abucheridev/Darasani-cbc-learning/releases/latest/download/Darasani-CBC.apk";

function isNewerVersion(latest: string, current: string) {
  const latestParts = latest.replace(/^v/, "").split(".").map(part => Number.parseInt(part, 10) || 0);
  const currentParts = current.replace(/^v/, "").split(".").map(part => Number.parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(latestParts.length, currentParts.length); index += 1) {
    const latestPart = latestParts[index] ?? 0;
    const currentPart = currentParts[index] ?? 0;
    if (latestPart !== currentPart) return latestPart > currentPart;
  }
  return false;
}

async function fetchLatestAppVersion() {
  // Try the GitHub Releases API first, then fall back to the raw package file.
  // Different Android networks/WebViews can fail to reach one GitHub hostname.
  const endpoints: Array<{ url: string; readVersion: (data: Record<string, unknown>) => string }> = [
    {
      url: "https://api.github.com/repos/Abucheridev/Darasani-cbc-learning/releases/latest",
      readVersion: data => String(data.tag_name ?? "").trim().replace(/^v/, "")
    },
    {
      url: `https://raw.githubusercontent.com/Abucheridev/Darasani-cbc-learning/main/package.json?check=${Date.now()}`,
      readVersion: data => String(data.version ?? "").trim().replace(/^v/, "")
    }
  ];

  let lastError: unknown;
  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(endpoint.url, {
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json, application/json" },
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`Version check failed (HTTP ${response.status}).`);
      const data = await response.json() as Record<string, unknown>;
      const version = endpoint.readVersion(data);
      if (!/^\d+\.\d+\.\d+(?:\.\d+)?([+-][0-9A-Za-z.-]+)?$/.test(version)) {
        throw new Error("The published app version is missing or invalid.");
      }
      return version;
    } catch (error) {
      lastError = error;
    } finally {
      window.clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to reach the update servers.");
}

const nav: { id: Page; label: string; icon: typeof BookOpen }[] = [
  { id: "home", label: "Home", icon: BookOpen },
  { id: "learn", label: "My Learning", icon: GraduationCap },
  { id: "practice", label: "Practice & quizzes", icon: ClipboardCheck },
  { id: "tutor", label: "AI Tutor", icon: Brain },
  { id: "progress", label: "My Progress", icon: Trophy },
  { id: "community", label: "Community", icon: Users },
  { id: "updates", label: "App updates", icon: Smartphone },
  { id: "profile", label: "My Profile", icon: UserRound },
];


function UserApp() {
  const isAppExperience = Capacitor.isNativePlatform() || (typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches);
  const [page, setPage] = useState<Page>("home");
  const [homeBannerIndex, setHomeBannerIndex] = useState(0);
  const [authBannerIndex, setAuthBannerIndex] = useState(0);
  const [communityNotificationsRequest, setCommunityNotificationsRequest] = useState(0);
  const [grade, setGrade] = useState("Grade 6");
  const [search, setSearch] = useState("");
  const [dark, setDark] = useState(false);
  const [menu, setMenu] = useState(false);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("checking");
  const [contentRefreshKey, setContentRefreshKey] = useState(0);
  const [updateCheckState, setUpdateCheckState] = useState<UpdateCheckState>("checking");
  const [latestAppVersion, setLatestAppVersion] = useState(APP_VERSION);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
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
  const [sessionStartedAt, setSessionStartedAt] = useState(new Date().toISOString());
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authAccountType, setAuthAccountType] = useState<"student" | "parent" | "teacher">("student");
  const [authUsername, setAuthUsername] = useState("");
  const [authFullName, setAuthFullName] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authGrade, setAuthGrade] = useState("6");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");
  const [progressRows, setProgressRows] = useState<PracticeProgress[]>([]);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [progressVersion, setProgressVersion] = useState(0);
  const [practiceSaveError, setPracticeSaveError] = useState<string | null>(null);
  const [practiceSaving, setPracticeSaving] = useState(false);
  const [sessionSaved, setSessionSaved] = useState(false);
  const [tutorMessages, setTutorMessages] = useState<Array<{role:"user"|"model";content:string}>>([]);
  const [tutorInput, setTutorInput] = useState("");
  const [tutorLanguage, setTutorLanguage] = useState<"en"|"sw">("en");
  const [tutorMode, setTutorMode] = useState<"chat"|"questions"|"summary"|"more_notes">("chat");
  const [tutorBusy, setTutorBusy] = useState(false);
  const [tutorError, setTutorError] = useState<string | null>(null);

  const checkForUpdates = useCallback(async () => {
    setUpdateCheckState("checking");
    try {
      const latest = await fetchLatestAppVersion();
      setLatestAppVersion(latest);
      setUpdateCheckState(isNewerVersion(latest, APP_VERSION) ? "available" : "current");
    } catch {
      setUpdateCheckState("error");
    }
  }, []);

  const handleAppUpdate = async () => {
    if (downloadingUpdate) return;
    if (!Capacitor.isNativePlatform()) {
      window.open(APK_DOWNLOAD_URL, "_blank", "noopener,noreferrer");
      return;
    }
    setDownloadingUpdate(true);
    try {
      await ApkUpdater.downloadAndInstall({ url: APK_DOWNLOAD_URL });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The update could not be started.";
      window.alert(message);
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const handleShareApp = async () => {
    const shareData = {
      title: "Darasani CBC – Your Learning Companion",
      text: "Learn, practise and grow with Darasani CBC Learning for Grades 6–9.",
      url: "https://darasani-cbc-learning.vercel.app"
    };
    try {
      if (Capacitor.isNativePlatform()) {
        await NativeShare.share(shareData);
        return;
      }
      if (typeof navigator.share === "function") {
        await navigator.share(shareData);
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        window.alert("Darasani CBC link copied. You can now share it with others.");
      } else {
        window.prompt("Copy this Darasani CBC link to share:", shareData.url);
      }
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") {
        window.alert("Darasani could not open the sharing menu. Please try again.");
      }
    }
  };

  const handleContentRefresh = () => {
    setContentRefreshKey(value => value + 1);
    void checkForUpdates();
  };

  const contentRefreshing = areasLoading || topicsLoading || resourcesLoading || practiceLoading;

  useEffect(() => {
    void checkForUpdates();
  }, [checkForUpdates]);

  useEffect(() => {
    if (page !== "home") return;
    const timer = window.setInterval(() => setHomeBannerIndex(index => (index + 1) % 3), 6500);
    return () => window.clearInterval(timer);
  }, [page]);

  useEffect(() => {
    const timer = window.setInterval(() => setAuthBannerIndex(index => (index + 1) % 4), 6200);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) setUser(data.session?.user ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUser(session?.user ?? null);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!supabase || !user) { setProfile(null); setProfileLoading(false); return; }
    let mounted = true;
    setProfile(null);
    setProfileLoading(true);
    void supabase.from("profiles").select("id, full_name, username, role, grade, student_code")
      .eq("id", user.id).maybeSingle().then(({ data }) => {
        if (!mounted) return;
        if (data?.role === "pending_teacher") {
          setAuthAccountType("teacher");
          setAuthMode("signin");
          setAuthError("Your email is verified. Your teacher account is waiting for administrator approval before you can access the teacher workspace.");
          setProfile(null);
          setProfileLoading(false);
          void supabase?.auth.signOut();
          return;
        }
        if (data) {
          setProfile(data as StudentProfile);
          if (data.grade) setGrade("Grade " + data.grade);
        }
        setProfileLoading(false);
      });
    return () => { mounted = false; };
  }, [user]);

  useEffect(() => {
    const client = supabase;
    if (page !== "progress" || !user || !client) {
      if (!user) setProgressRows([]);
      return;
    }
    let mounted = true;
    const loadProgress = async () => {
      setProgressLoading(true);
      setProgressError(null);
      const { data, error } = await client.from("student_practice_attempts")
        .select("id, grade, mode, score, total_questions, completed_at, learning_areas(name)")
        .eq("student_id", user.id).order("completed_at", { ascending: false }).limit(50);
      if (!mounted) return;
      if (error) { setProgressError(error.message); setProgressRows([]); }
      else setProgressRows((data ?? []) as unknown as PracticeProgress[]);
      setProgressLoading(false);
    };
    void loadProgress();
    return () => { mounted = false; };
  }, [page, user, progressVersion]);

  useEffect(() => {
    const client = supabase;
    if (!sessionFinished || !user || !client || !practiceSubjectId || sessionSaved) return;
    let active = true;
    const saveResult = async () => {
      setPracticeSaving(true);
      const { error } = await client.from("student_practice_attempts").insert({
        student_id: user.id,
        grade: Number(grade.match(/\d+/)?.[0] ?? 6),
        learning_area_id: practiceSubjectId,
        topic_id: practiceTopicId || null,
        mode: practiceMode,
        score,
        total_questions: sessionQuestions.length,
        started_at: sessionStartedAt,
        completed_at: new Date().toISOString()
      });
      if (!active) return;
      if (error) setPracticeSaveError("Your result is shown, but could not be saved: " + error.message);
      else {
        setSessionSaved(true);
        setProgressVersion(value => value + 1);
      }
      setPracticeSaving(false);
    };
    void saveResult();
    return () => { active = false; };
  }, [sessionFinished, user, sessionSaved, practiceSubjectId, practiceTopicId, practiceMode, score, sessionQuestions, sessionStartedAt, grade]);

  const resendVerificationEmail = async () => {
    const client = supabase;
    const email = pendingVerificationEmail || (authAccountType === "student" ? "" : authUsername.trim().toLowerCase());
    if (!client || !email) return;
    setAuthBusy(true);
    setAuthError(null);
    const { error } = await client.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: window.location.origin }
    });
    setAuthBusy(false);
    if (error) setAuthError(error.message);
    else setAuthMessage("A new verification link has been sent. Check your inbox and spam folder.");
  };

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const client = supabase;
    if (!client) { setAuthError("Account services are not configured. Please try again later."); return; }
    const identity = authUsername.trim().toLowerCase();
    if (authAccountType === "student" && !/^[a-z0-9._-]{3,30}$/.test(identity)) {
      setAuthError("Use 3–30 letters, numbers, dots, underscores or hyphens for your username.");
      return;
    }
    if (authAccountType !== "student" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity)) {
      setAuthError("Enter a valid email address.");
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    setAuthMessage(null);
    setPendingVerificationEmail("");
    const email = authAccountType === "student" ? identity + "@students.darasani.invalid" : identity;

    if (authMode === "signup" && authAccountType === "student") {
      const { data, error } = await client.functions.invoke("student-signup", {
        body: { username: identity, password: authPassword, full_name: authFullName.trim(), grade: Number(authGrade) }
      });
      setAuthBusy(false);
      if (error || !data?.success) {
        setAuthError(typeof data?.error === "string" ? data.error : error?.message || "Student registration failed. Please try again.");
        return;
      }
      setAuthMode("signin");
      setAuthPassword("");
      setAuthMessage("Your student account has been created. You can now sign in with your username and password. Student usernames do not require email verification.");
      return;
    }

    const result = authMode === "signin"
      ? await client.auth.signInWithPassword({ email, password: authPassword })
      : await client.auth.signUp({ email, password: authPassword, options: {
          emailRedirectTo: window.location.origin,
          data: { account_type: authAccountType, full_name: authFullName.trim() }
        } });
    setAuthBusy(false);
    if (result.error) {
      if (authMode === "signin" && authAccountType !== "student" && /email not confirmed|email.*confirm/i.test(result.error.message)) {
        setPendingVerificationEmail(email);
        setAuthMessage("Verify your email address before signing in. You can request another verification link below.");
      }
      setAuthError(result.error.message);
      return;
    }
    if (authMode === "signup" && authAccountType !== "student") {
      if (result.data.session) await client.auth.signOut();
      setPendingVerificationEmail(email);
      setAuthMode("signin");
      setAuthPassword("");
      setAuthMessage("Registration received. We have sent a verification link to " + email + ". Open that email and verify your address before signing in.");
      return;
    }
    if (result.data.session) {
      if (authAccountType !== "student" && !result.data.session.user.email_confirmed_at) {
        await client.auth.signOut();
        setPendingVerificationEmail(email);
        setAuthMessage("Please verify your email address before accessing Darasani CBC.");
        setAuthMode("signin");
        setAuthPassword("");
        return;
      }
      const { data: account } = await client.from("profiles")
        .select("role").eq("id", result.data.session.user.id).maybeSingle();
      const expectedRole = authAccountType;
      if (account?.role !== expectedRole) {
        await client.auth.signOut();
        setAuthError(authAccountType === "teacher"
          ? "This account is not approved as a teacher account yet. Please wait for Darasani CBC administrator approval."
          : "This sign-in is not a parent account. Please use your parent email address.");
        return;
      }
      setShowAuth(false);
      setAuthPassword("");
      setAuthMessage(null);
      setPendingVerificationEmail("");
    } else {
      setAuthMessage("Your account was created. Please check your email for the verification link before signing in.");
      setPendingVerificationEmail(email);
      setAuthMode("signin");
      setAuthPassword("");
    }
  };

  const completePracticeSession = async () => {
    setPracticeSaveError(null);
    setSessionFinished(true);
  };

  const sendTutorMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const client = supabase;
    const message = tutorInput.trim();
    if (!client || !user || (!message && tutorMode === "chat") || !selectedTopicId || tutorBusy) return;
    if (message.length > 1500) { setTutorError("Please keep your question under 1,500 characters."); return; }
    const selectedGrade = Number(grade.match(/\\d+/)?.[0] ?? 6);
    const nextHistory = message ? [...tutorMessages, { role: "user" as const, content: message }] : tutorMessages;
    setTutorMessages(nextHistory);
    setTutorInput("");
    setTutorBusy(true);
    setTutorError(null);
    try {
      const { data, error } = await client.functions.invoke("ai-tutor", {
        body: {
          message,
          mode: tutorMode,
          topic_id: selectedTopicId,
          grade: selectedGrade,
          language: tutorLanguage,
          history: tutorMessages.slice(-8)
        }
      });
      if (error) {
        const detail = typeof data?.error === "string" ? data.error : error.message;
        throw new Error(detail || "The AI tutor could not respond. Please try again.");
      }
      if (!data || typeof data.reply !== "string" || !data.reply.trim()) {
        throw new Error(typeof data?.error === "string" ? data.error : "The AI tutor returned an empty response. Please try again.");
      }
      setTutorMessages(current => [...current, { role: "model", content: data.reply }]);
    } catch (error) {
      setTutorMessages(current => current.filter((item, index) => !(index === current.length - 1 && item.role === "user" && item.content === message)));
      setTutorInput(message);
      setTutorError(error instanceof Error ? error.message : "The AI tutor is temporarily unavailable.");
    } finally {
      setTutorBusy(false);
    }
  };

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
  }, [contentRefreshKey]);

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
  }, [selectedAreaId, contentRefreshKey]);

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
  }, [selectedTopicId, contentRefreshKey]);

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
  }, [page, grade, contentRefreshKey]);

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

  if (user && profileLoading) {
    return <div className="app"><div className="teacher-loading">Loading your Darasani CBC account…</div></div>;
  }
  if (user && profile?.role === "parent") {
    return <ParentDashboard fullName={profile.full_name || user.email || "Parent"} user={user} profile={profile} onSignOut={() => { void supabase?.auth.signOut(); }} />;
  }
  if (user && profile?.role === "teacher") {
    return <TeacherDashboard user={user} fullName={profile.full_name || user.email || "Teacher"} onSignOut={() => { void supabase?.auth.signOut(); }} />;
  }

  // Learning content is never rendered for visitors without an authenticated session.
  if (!user) {
    return <div className="auth-gate">
      <header className="auth-gate-brand">
        <img src="/darasani-mark.svg" alt="" />
        <div><strong>Darasani CBC</strong><span>Your Learning Companion</span></div>
      </header>
      <div className="auth-gate-layout">
        <section className={`auth-showcase auth-showcase-${authBannerIndex + 1}`} aria-label="Discover Darasani CBC">
          <div className="auth-showcase-topline"><span>🌟 LEARNING CAN BE AN ADVENTURE</span><span className="auth-showcase-live"><i/> FOR GRADES 6–9</span></div>
          <div className="auth-showcase-copy">
            <span className="auth-showcase-kicker">{["LEARN SOMETHING NEW","PRACTISE WITH CONFIDENCE","YOUR AI STUDY BUDDY","A TEAM FOR EVERY LEARNER"][authBannerIndex]}</span>
            <h2>{["A brighter way to learn, every day.","Turn practice into progress.","Curious minds ask big questions.","Students, parents and teachers — together."][authBannerIndex]}</h2>
            <p>{[
              "Explore CBC learning areas with clear notes, worked examples, diagrams and helpful resources made for Grades 6 to 9.",
              "Build confidence with practice questions and quizzes, then follow your learning progress as you improve.",
              "Get friendly explanations, ask questions and explore tricky topics with the Darasani AI Tutor.",
              "Students get a focused learning space. Parents can follow progress, while teachers support learning and assessment."
            ][authBannerIndex]}</p>
            <div className="auth-showcase-tags">
              {(authBannerIndex===0?["📚 CBC lessons","🧩 Visual examples","🎯 Grades 6–9"]:authBannerIndex===1?["✍️ Practice questions","🏆 Quizzes","📈 Progress tracking"]:authBannerIndex===2?["🤖 AI Tutor","💡 Clear explanations","🚀 Learn at your pace"]:["👩‍🎓 Student space","👨‍👩‍👧 Parent access","🧑‍🏫 Teacher tools"]).map(tag=><span key={tag}>{tag}</span>)}
            </div>
          </div>
          <div className="auth-showcase-mascot" aria-hidden="true">
            <span className="auth-mascot-orbit auth-mascot-orbit-one"/>
            <span className="auth-mascot-orbit auth-mascot-orbit-two"/>
            <span className="auth-mascot-main">{["🦉","🦁","🤖","🦊"][authBannerIndex]}</span>
            <span className="auth-mascot-sticker auth-mascot-sticker-one">{["📚","⭐","💡","🎓"][authBannerIndex]}</span>
            <span className="auth-mascot-sticker auth-mascot-sticker-two">{["✨","🎯","🚀","💚"][authBannerIndex]}</span>
            <span className="auth-mascot-spark spark-left">✦</span><span className="auth-mascot-spark spark-right">✧</span>
          </div>
          <div className="auth-showcase-bottom"><div className="auth-showcase-dots" aria-label="Choose an information banner">{[0,1,2,3].map(index=><button key={index} type="button" className={authBannerIndex===index?"active":""} onClick={()=>setAuthBannerIndex(index)} aria-label={`Show information banner ${index+1}`} aria-pressed={authBannerIndex===index}/>)}</div><span>{authBannerIndex+1} / 4</span><span className="auth-showcase-hint">A little progress every day adds up.</span></div>
        </section>
        <main className="auth-gate-card">
          <span className="eyebrow">{authMode === "signup" ? "JOIN THE LEARNING ADVENTURE" : "WELCOME TO DARASANI"}</span>
          <h1>{authMode === "signup" ? `${authAccountType === "student" ? "Student" : authAccountType === "parent" ? "Parent" : "Teacher"} registration` : authAccountType === "teacher" ? "Teacher sign in" : authAccountType === "parent" ? "Parent sign in" : "Welcome back"}</h1>
          <p>Sign in or create an account to access CBC lessons, worked examples, diagrams, practice questions and learning tools.</p>
          <div className="auth-gate-switch" role="group" aria-label="Account type">
            <button type="button" className={authAccountType === "student" ? "active" : ""} onClick={() => { setAuthAccountType("student"); setAuthMode("signin"); setAuthError(null); setAuthMessage(null); }}>Student</button>
            <button type="button" className={authAccountType === "parent" ? "active" : ""} onClick={() => { setAuthAccountType("parent"); setAuthMode("signin"); setAuthError(null); setAuthMessage(null); }}>Parent</button>
            <button type="button" className={authAccountType === "teacher" ? "active" : ""} onClick={() => { setAuthAccountType("teacher"); setAuthMode("signin"); setAuthError(null); setAuthMessage(null); }}>Teacher</button>
          </div>
          <form onSubmit={handleAuthSubmit}>
            {authMode === "signup" && <label>Full name<input value={authFullName} onChange={e => setAuthFullName(e.target.value)} required autoComplete="name" placeholder="Your full name" /></label>}
            {authMode === "signup" && authAccountType === "student" && <label>Grade<select value={authGrade} onChange={e => setAuthGrade(e.target.value)}><option value="6">Grade 6</option><option value="7">Grade 7</option><option value="8">Grade 8</option><option value="9">Grade 9</option></select></label>}
            <label>{authAccountType === "student" ? "Student username" : authAccountType === "parent" ? "Parent email" : "Teacher email"}
              <input type={authAccountType === "student" ? "text" : "email"} value={authUsername} onChange={e => setAuthUsername(e.target.value)} required autoComplete={authAccountType === "student" ? "username" : "email"} placeholder={authAccountType === "student" ? "Enter your username" : "Enter your email address"} minLength={authAccountType === "student" ? 3 : undefined} maxLength={authAccountType === "student" ? 30 : undefined} />
            </label>
            <label>Password<div className="auth-password-field"><input type={showAuthPassword ? "text" : "password"} value={authPassword} onChange={e => setAuthPassword(e.target.value)} required autoComplete={authMode === "signin" ? "current-password" : "new-password"} minLength={6} placeholder="At least 6 characters" /><button type="button" className="auth-password-toggle" onClick={() => setShowAuthPassword(value => !value)} aria-label={showAuthPassword ? "Hide password" : "Show password"} title={showAuthPassword ? "Hide password" : "Show password"}>{showAuthPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div></label>
            {authError && <p className="auth-error" role="alert">{authError}</p>}
            {authMessage && <p className="auth-message" role="status">{authMessage}</p>}
          {pendingVerificationEmail && <button className="text-button" type="button" onClick={() => void resendVerificationEmail()} disabled={authBusy}>{authBusy ? "Sending…" : "Resend verification email"}</button>}
            <button className="primary-button" type="submit" disabled={authBusy}>{authBusy ? "Please wait…" : authMode === "signin" ? "Sign in" : "Create account"} <ChevronRight size={16} /></button>
          </form>
          {authMode === "signin" && <a className="download-button auth-gate-download" href={APK_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer"><Download size={17}/> Download Darasani Android app</a>}
          <p className="auth-switch">{authMode === "signin" ? (authAccountType === "teacher" ? "New teacher?" : authAccountType === "parent" ? "New parent?" : "New to Darasani CBC?") : "Already registered?"} <button className="text-button" type="button" onClick={() => { setAuthMode(authMode === "signin" ? "signup" : "signin"); setAuthError(null); setAuthMessage(null); }}>{authMode === "signin" ? "Create an account" : "Sign in"}</button></p>
          <p className="auth-gate-note">🔒 Learner accounts and progress stay private.</p>
        </main>
      </div>
      <footer className="auth-gate-footer">© {new Date().getFullYear()} Darasani CBC · Created by Lyryk Technologies</footer>
    </div>;
  }

  return <div className={dark ? "app dark" : "app"}>
    <aside className={menu ? "sidebar open" : "sidebar"}>
      <div className="brand"><div className="brand-mark"><img src="/darasani-mark.svg" alt=""/></div><div><strong>Darasani CBC</strong><span>Your Learning Companion</span></div><button className="icon-button mobile-close" onClick={() => setMenu(false)} aria-label="Close menu"><X/></button></div>
      <div className="nav-label">YOUR WORKSPACE</div>
      <nav className="primary-nav">{nav.slice(0,5).map(({id,label,icon:Icon}) => <button key={id} className={page===id?"nav-item active":"nav-item"} onClick={() => {setCommunityNotificationsRequest(0);setPage(id);setMenu(false)}}><Icon size={19}/><span>{label}</span>{page===id&&<i/>}</button>)}</nav>
      <details className="nav-more" open={["community","updates","profile"].includes(page)}>
        <summary><MoreHorizontal size={19}/><span>More</span><ChevronRight className="nav-more-chevron" size={15}/></summary>
        <nav>{nav.slice(5).map(({id,label,icon:Icon}) => <button key={id} className={page===id?"nav-item active":"nav-item"} onClick={() => {setCommunityNotificationsRequest(0);setPage(id);setMenu(false)}}><Icon size={18}/><span>{label}</span>{page===id&&<i/>}</button>)}</nav>
      </details>
      <div className="sidebar-bottom"><div className="profile-row"><div className="avatar">{(profile?.full_name || user?.user_metadata?.full_name || "S").slice(0,1).toUpperCase()}</div><div><strong>{profile?.full_name || user?.user_metadata?.full_name || "Welcome, learner"}</strong><span>{user ? "Grade " + (profile?.grade ?? authGrade) + " · Student" : "Guest preview"}</span></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="topbar-left"><button className="icon-button menu-toggle" onClick={() => setMenu(true)} aria-label="Open menu"><Menu/></button><div><span className="eyebrow">DARASANI CBC</span><h1>{title}</h1></div></div>
        <div className="top-actions">
          <label className="grade-select"><GraduationCap size={17}/><select value={grade} onChange={e=>setGrade(e.target.value)} aria-label="Select grade">{[6,7,8,9].map(g=><option key={g}>Grade {g}</option>)}</select></label>
          <button className="icon-button theme-toggle" onClick={()=>setDark(!dark)} aria-label="Toggle theme">{dark?<Sun size={19}/>:<Moon size={19}/>}</button>
          <details className="header-more"><summary aria-label="More workspace actions"><MoreHorizontal size={20}/><span>More</span></summary><div className="header-more-menu">
            <button onClick={handleContentRefresh} disabled={contentRefreshing}><RefreshCw size={16}/> {contentRefreshing ? "Refreshing…" : "Refresh learning content"}</button>
            <button onClick={()=>void handleShareApp()}><Share2 size={16}/> Share Darasani CBC</button>
            {!isAppExperience && <a href={APK_DOWNLOAD_URL} download><Download size={16}/> Download Android app</a>}
            {updateCheckState === "available" && <button onClick={() => void handleAppUpdate()}><Download size={16}/> Update app</button>}
            <button onClick={()=>{setCommunityNotificationsRequest(value => value + 1);setPage("community");}}><Bell size={16}/> Notifications</button>
          </div></details>
          <button className="sign-in" onClick={()=>user ? void supabase?.auth.signOut() : (setAuthMode("signin"),setAuthError(null),setAuthMessage(null),setShowAuth(true))}>{user ? "Sign out" : "Sign in"} <ChevronRight size={16}/></button>
        </div>
      </header>
      <div className="content" key={page}>
        {profile?.role === "student" && <StudentParentRequests />}
        {page==="home"&&<section className="student-home">
          <div className={`student-hero-banner student-hero-banner-${homeBannerIndex + 1}`} aria-roledescription="carousel" aria-label="Learning highlights">
            <div className="student-banner-copy">
              <span className="student-banner-kicker">{["LET'S EXPLORE","A LITTLE PRACTICE GOES A LONG WAY","YOUR AI LEARNING BUDDY"][homeBannerIndex]}</span>
              <h2>{["Every subject is a new adventure!","Ready, set, solve!","Big questions? Let's figure them out."][homeBannerIndex]}</h2>
              <p>{["Discover exciting topics, build new skills and enjoy learning something new every day.","Try a few questions, celebrate what you know and grow more confident with every attempt.","Ask for a clear explanation, explore a topic and learn one step at a time."][homeBannerIndex]}</p>
              <button className="student-banner-cta" onClick={() => setPage((["learn","practice","tutor"] as Page[])[homeBannerIndex])}>
                {["Explore learning areas","Start practising","Meet your AI tutor"][homeBannerIndex]} <ChevronRight size={17}/>
              </button>
              <div className="student-banner-controls" aria-label="Choose a learning banner">
                {[0,1,2].map(index => <button key={index} type="button" className={homeBannerIndex===index?"active":""} onClick={() => setHomeBannerIndex(index)} aria-label={`Show banner ${index+1}`} aria-pressed={homeBannerIndex===index}/>)}
                <span>{homeBannerIndex+1} / 3</span>
              </div>
            </div>
            <div className="student-banner-art" aria-hidden="true">
              <span className="banner-orbit orbit-a"/><span className="banner-orbit orbit-b"/>
              <span className="banner-cartoon-main">{["🦉","🦁","🤖"][homeBannerIndex]}</span>
              <span className="banner-cartoon-sticker sticker-a">{["📚","⭐","💡"][homeBannerIndex]}</span>
              <span className="banner-cartoon-sticker sticker-b">{["✏️","🧩","🚀"][homeBannerIndex]}</span>
              <span className="banner-confetti confetti-a">✦</span><span className="banner-confetti confetti-b">✧</span>
            </div>
          </div>
          <div className="student-welcome">
            <div className="student-welcome-copy">
              <span className="eyebrow">YOUR LEARNING SPACE · {grade.toUpperCase()}</span>
              <h2>Welcome back{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.</h2>
              <p>What would you like to work on today? Choose a subject, practise a skill or ask your AI tutor for help.</p>
              <div className="student-welcome-actions">
                <button className="primary-button" onClick={()=>setPage("learn")}>Continue learning <ChevronRight size={17}/></button>
                <button className="welcome-secondary-action" onClick={()=>setPage("practice")}>Practise questions</button>
              </div>
            </div>
          </div>
          {profile?.role === "student" && profile.student_code && <div className="student-code-banner"><div><span className="eyebrow">YOUR UNIQUE DARASANI STUDENT ID</span><strong>{profile.student_code}</strong><p>Share this code with your parent or guardian so they can request access to your learning reports.</p></div><button className="top-action-button" onClick={() => { void navigator.clipboard?.writeText(profile.student_code ?? ""); }}>Copy ID</button></div>}
          <section className="home-overview">
            <div className="home-section-heading"><div><span className="eyebrow">A QUICK OVERVIEW</span><h3>Your learning at a glance</h3></div><button className="text-button" onClick={()=>setPage("progress")}>View progress <ChevronRight size={15}/></button></div>
            <div className="home-stat-grid">
              <article className="home-stat-card"><span className="home-stat-icon blue"><BookMarked size={19}/></span><strong>{filtered.length}</strong><span>Learning areas</span><small>Available for {grade}</small></article>
              <article className="home-stat-card"><span className="home-stat-icon violet"><ClipboardCheck size={19}/></span><strong>{practiceQuestions.length}</strong><span>Practice questions</span><small>Across published topics</small></article>
              <article className="home-stat-card"><span className="home-stat-icon amber"><Trophy size={19}/></span><strong>{progressRows.length}</strong><span>Sessions completed</span><small>Your saved activity</small></article>
            </div>
          </section>
          <section className="home-actions-section">
            <div className="home-section-heading"><div><span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h3>Choose your next step</h3></div></div>
            <div className="home-action-grid">
              <button className="home-action-card" onClick={()=>setPage("learn")}><span className="home-action-icon blue"><GraduationCap size={21}/></span><span className="home-action-copy"><strong>Explore lessons</strong><small>Read notes and worked examples</small></span><ChevronRight size={18}/></button>
              <button className="home-action-card" onClick={()=>setPage("practice")}><span className="home-action-icon amber"><Target size={21}/></span><span className="home-action-copy"><strong>Practise and revise</strong><small>Strengthen what you know</small></span><ChevronRight size={18}/></button>
              <button className="home-action-card" onClick={()=>setPage("tutor")}><span className="home-action-icon violet"><Brain size={21}/></span><span className="home-action-copy"><strong>Ask the AI tutor</strong><small>Get a topic explained step by step</small></span><ChevronRight size={18}/></button>
            </div>
          </section>
        </section>}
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
            <h2>No learning materials published yet</h2>
            <p>There are no lesson notes or worked examples for this topic yet. Please check back later.</p>
          </div>}
          <div className="lesson-list">
            {resources.map((resource, index) => {
              const resourceTitle = String(resource.title ?? "Learning resource");
              const resourceType = String(resource.resource_type ?? "notes");
              const isWorkedExample = resourceType === "example";
              const isDiagram = resourceType === "image";
              const resourceTypeLabel = isWorkedExample ? "Worked example" : isDiagram ? "Diagram" : resourceType.replace(/_/g, " ");
              const resourceContent = String(resource.content ?? "");
              const resourceUrl = String(resource.resource_url ?? "");
              return <article className={isWorkedExample ? "lesson-card worked-example-card" : "lesson-card"} key={String(resource.id ?? resourceTitle + index)}>
                <div className="lesson-card-heading">
                  <span className="eyebrow">{resourceTypeLabel}</span>
                  <h3>{resourceTitle}</h3>
                  {isWorkedExample && <p className="worked-example-hint">Follow the steps below and pay attention to how each part leads to the answer.</p>}
                </div>
                {isDiagram && resourceUrl && <figure className="lesson-diagram"><img src={resourceUrl} alt={resourceTitle} loading="lazy" />{resourceContent && <figcaption>{resourceContent}</figcaption>}</figure>}
                {resourceContent && !isDiagram && <div className="lesson-content">{renderLessonContent(resourceContent)}</div>}
                {resourceUrl && !isDiagram && <a className="area-link" href={resourceUrl} target="_blank" rel="noreferrer">Open learning material <ChevronRight size={15}/></a>}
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
            <p>This learning area is connected to Darasani CBC, but its topics have not been added to the database yet.</p>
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
          {!practiceLoading&&!practiceError&&<aside className="study-guidance"><strong>Learn beyond the app</strong><p>Use these questions to practise and check your understanding. If a topic is difficult, revisit your textbook and class notes, research it using reliable sources, and ask your teacher for clarification. Darasani CBC supports your learning; it does not replace books, independent research or classroom teaching.</p></aside>}
          {!practiceLoading&&!practiceError&&!sessionQuestions.length&&<div className="practice-start"><div className="empty-icon"><ClipboardCheck size={30}/></div><h3>{practiceSubjectId?"Ready to begin?":"Choose a subject"}</h3><p>{practiceSubjectId?"Questions are selected from the published topic question bank.":"There are no published questions for this grade yet."}</p><button className="primary-button" disabled={!practiceSubjectId||!practiceQuestions.some(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId))} onClick={()=>{const pool=practiceQuestions.filter(q=>q.subject_id===practiceSubjectId&&(!practiceTopicId||q.topic_id===practiceTopicId));const shuffled=[...pool].sort(()=>Math.random()-.5);setSessionQuestions(practiceMode==="quiz"?shuffled.slice(0,10):shuffled);setQuestionIndex(0);setAnswerValue("");setAnswerChecked(false);setScore(0);setSessionStartedAt(new Date().toISOString());setPracticeSaveError(null);setPracticeSaving(false);setSessionSaved(false);setSessionFinished(false);}}>Start {practiceMode==="quiz"?"quiz":"practice"} <ChevronRight size={16}/></button></div>}
          {!!sessionQuestions.length&&!sessionFinished&&(()=>{const question=sessionQuestions[questionIndex];const isShort=question.question_type==="short_answer"||question.question_type==="fill_blank";const isCorrect=answerValue.trim().toLowerCase()===question.correct_answer.trim().toLowerCase();return <article className="question-card">
            <div className="question-meta"><span>{question.subject_name} · {question.topic_title}</span><span>{question.difficulty}</span><span>Question {questionIndex+1} of {sessionQuestions.length}</span></div>
            <div className="question-progress"><span style={{width:`${((questionIndex+1)/sessionQuestions.length)*100}%`}}/></div>
            <h3>{question.question_text}</h3>
            {question.options?.length?<div className="answer-options">{question.options.map(option=><button key={option} className={answerValue===option?"chosen":""} disabled={answerChecked} onClick={()=>setAnswerValue(option)}>{option}</button>)}</div>:<input className="written-answer" value={answerValue} disabled={answerChecked} onChange={e=>setAnswerValue(e.target.value)} placeholder={question.question_type==="fill_blank"?"Type the missing word…":"Write your answer…"}/>}
            {!answerChecked?<button className="primary-button" disabled={!answerValue.trim()} onClick={()=>{setAnswerChecked(true);if(isCorrect)setScore(v=>v+1);}}>Check answer <ChevronRight size={16}/></button>:<div className={isCorrect?"answer-feedback correct":"answer-feedback incorrect"}><strong>{isCorrect?"Correct!":isShort?"Compare your response":"Not quite. Keep learning."}</strong><p><b>Answer:</b> {question.correct_answer}</p>{question.explanation&&<p>{question.explanation}</p>}<button className="primary-button" onClick={()=>{if(questionIndex+1>=sessionQuestions.length){void completePracticeSession();}else{setQuestionIndex(v=>v+1);setAnswerValue("");setAnswerChecked(false);}}}>{questionIndex+1>=sessionQuestions.length?"See results":"Next question"} <ChevronRight size={16}/></button></div>}
          </article>;})()}
          {sessionFinished&&<div className="practice-result"><div className="empty-icon"><Trophy size={30}/></div><h3>{practiceMode==="quiz"?"Quiz complete!":"Practice session complete!"}</h3><p>You answered {score} out of {sessionQuestions.length} questions correctly.</p><strong className="result-score">{Math.round((score/Math.max(sessionQuestions.length,1))*100)}%</strong>{user?<p>{practiceSaveError || (practiceSaving ? "Saving your result…" : sessionSaved ? "Your result has been saved to My Progress." : "Preparing to save your result…")}</p>:<p><button className="text-button" onClick={()=>{setAuthMode("signup");setShowAuth(true);}}>Create an account</button> to save this result and track your improvement.</p>}<button className="primary-button" onClick={()=>{setSessionQuestions([]);setSessionFinished(false);setQuestionIndex(0);setAnswerValue("");setAnswerChecked(false);}}>Try again <ChevronRight size={16}/></button></div>}
        </section>}
        {page==="progress" ? <section className="progress-workspace">
          {!user ? <div className="empty-state"><div className="empty-icon"><Trophy size={32}/></div><span className="eyebrow">YOUR LEARNING JOURNEY</span><h2>Your progress starts here</h2><p>Create a learner account to save your learning activity, quiz scores, achievements and improvement over time.</p><div className="progress-actions"><button className="primary-button" onClick={()=>{setAuthMode("signup");setAuthError(null);setShowAuth(true);}}>Create learner account <ChevronRight size={17}/></button><button className="text-button" onClick={()=>{setAuthMode("signin");setAuthError(null);setShowAuth(true);}}>Already have an account? Sign in</button></div></div> :
          <><div className="page-intro"><span className="eyebrow">YOUR LEARNING JOURNEY</span><h2>Your learning progress</h2><p>Track your completed practice sessions, quiz scores and achievements over time.</p></div>
          {progressLoading && <p>Loading your progress…</p>}{progressError && <p role="alert">Could not load progress: {progressError}</p>}
          {!progressLoading && !progressError && progressRows.length > 0 && <>
            <div className="progress-stats"><div><strong>{progressRows.length}</strong><span>Sessions completed</span></div><div><strong>{Math.round(progressRows.reduce((sum,row)=>sum+(row.score/Math.max(row.total_questions,1))*100,0)/progressRows.length)}%</strong><span>Average score</span></div><div><strong>{Math.max(...progressRows.map(row=>Math.round((row.score/Math.max(row.total_questions,1))*100)))}%</strong><span>Best score</span></div></div>
            <div className="section-heading"><div><span className="eyebrow">MILESTONES</span><h2>Your achievements</h2></div></div>
            <div className="progress-achievements">{progressRows.length>=1&&<div><Award/><strong>First steps</strong><span>Completed your first practice session</span></div>}{progressRows.length>=5&&<div><Trophy/><strong>Consistent learner</strong><span>Completed five practice sessions</span></div>}{progressRows.some(row=>row.score===row.total_questions)&&<div><Target/><strong>Perfect score</strong><span>Achieved 100% in a session</span></div>}</div>
          </>}
          {!progressLoading && !progressError && progressRows.length === 0 && <div className="empty-state"><div className="empty-icon"><BookOpen size={30}/></div><h2>Your progress will appear here</h2><p>You are signed in. Complete your first practice session or quiz and your score will be saved here automatically.</p><button className="primary-button" onClick={()=>setPage("practice")}>Start practising <ChevronRight size={17}/></button></div>}
          {progressRows.length>0&&<><div className="section-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>Your practice history</h2></div><button className="text-button" onClick={()=>setProgressVersion(v=>v+1)}><RefreshCw size={15}/> Refresh</button></div><div className="progress-history">{progressRows.map(row=><article key={row.id}><div><strong>{row.learning_areas?.name || "Learning area"}</strong><span>{row.mode==="quiz"?"Quiz":"Practice"} · Grade {row.grade} · {new Date(row.completed_at).toLocaleDateString()}</span></div><b>{row.score}/{row.total_questions} ({Math.round((row.score/Math.max(row.total_questions,1))*100)}%)</b></article>)}</div></>}
          <div className="progress-account"><span>Signed in as <strong>{profile?.full_name || user.user_metadata?.full_name || user.email}</strong></span><button className="text-button" onClick={()=>void supabase?.auth.signOut()}><LogOut size={15}/> Sign out</button></div></>}
        </section> : page==="tutor" ? <section className="tutor-workspace">
          <div className="page-intro"><span className="eyebrow">YOUR AI LEARNING COMPANION</span><h2>Ask, understand and practise</h2><p>Get clear, step-by-step explanations grounded in Darasani CBC's published lesson resources.</p></div>
          {!user ? <div className="empty-state"><div className="empty-icon"><Brain size={32}/></div><h2>Sign in to use your AI tutor</h2><p>Your tutor is available to signed-in learners. It supports your learning alongside textbooks, independent research and your teachers.</p><button className="primary-button" onClick={()=>{setAuthMode("signin");setShowAuth(true);}}>Sign in <ChevronRight size={17}/></button></div> : <>
            <div className="tutor-toolbar">
              <label>Learning area<select value={selectedAreaId ?? ""} onChange={e=>{const id=e.target.value;const area=filtered.find(item=>String(item.id)===id);setSelectedAreaId(id||null);setSelectedAreaName(String(area?.name??area?.title??""));setSelectedTopicId(null);setSelectedTopicName("");setTutorMessages([]);setTutorError(null);}}><option value="">Choose a learning area</option>{filtered.map(area=><option key={String(area.id)} value={String(area.id)}>{String(area.name??area.title??"Learning area")}</option>)}</select></label>
              <label>Topic<select value={selectedTopicId ?? ""} disabled={!selectedAreaId||topicsLoading} onChange={e=>{const id=e.target.value;const topic=topics.find(item=>String(item.id)===id);setSelectedTopicId(id||null);setSelectedTopicName(String(topic?.title??""));setTutorMessages([]);setTutorError(null);}}><option value="">{topicsLoading?"Loading topics…":"Choose a topic"}</option>{topics.map(topic=><option key={String(topic.id)} value={String(topic.id)}>{String(topic.title??"Topic")}</option>)}</select></label>
              <label>Language<select value={tutorLanguage} onChange={e=>setTutorLanguage(e.target.value as "en"|"sw")}><option value="en">English</option><option value="sw">Kiswahili</option></select></label>
            </div>
            {!selectedTopicId ? <div className="tutor-empty"><Brain size={28}/><strong>Choose a learning area and topic</strong><span>Your tutor will use the selected topic and any published lesson notes to guide its explanation.</span></div> : <>
              <div className="tutor-context"><strong>{selectedAreaName}</strong><span>{selectedTopicName} · Grade {grade.match(/\\d+/)?.[0]??"6"}</span><button className="text-button" onClick={()=>{setTutorMessages([]);setTutorError(null);}}>New conversation</button></div>
              <div className="tutor-mode-picker" role="group" aria-label="Choose learning support">
                <button type="button" className={tutorMode==="chat"?"active":""} onClick={()=>setTutorMode("chat")} disabled={tutorBusy}>Ask tutor</button>
                <button type="button" className={tutorMode==="questions"?"active":""} onClick={()=>setTutorMode("questions")} disabled={tutorBusy}>Practice questions</button>
                <button type="button" className={tutorMode==="summary"?"active":""} onClick={()=>setTutorMode("summary")} disabled={tutorBusy}>Topic summary</button>
                <button type="button" className={tutorMode==="more_notes"?"active":""} onClick={()=>setTutorMode("more_notes")} disabled={tutorBusy}>More notes</button>
              </div>
              <div className="tutor-chat" aria-live="polite">
                {tutorMessages.length===0&&<div className="tutor-welcome"><div className="empty-icon"><Sparkles size={26}/></div><strong>Choose how you want to learn</strong><p>Select practice questions, a topic summary, more detailed notes, or ask the tutor a question. Everything will be based on your selected topic.</p></div>}
                {tutorMessages.map((item,index)=><article key={index} className={item.role==="user"?"tutor-message learner":"tutor-message assistant"}><span>{item.role==="user"?"You":"Darasani CBC AI tutor"}</span><div className="tutor-message-content">{renderLessonContent(item.content)}</div></article>)}
                {tutorBusy&&<div className="tutor-thinking"><span className="tutor-spinner"/> Darasani CBC is preparing an explanation…</div>}
                {tutorError&&<p className="tutor-error" role="alert">{tutorError}</p>}
              </div>
              <form className="tutor-composer" onSubmit={sendTutorMessage}>
                <textarea value={tutorInput} onChange={e=>setTutorInput(e.target.value)} maxLength={1500} rows={3} placeholder={tutorMode==="chat"?(tutorLanguage==="sw"?"Andika swali lako kuhusu mada hii…":"Ask a question about this topic…"):"Optional: tell the tutor what you want to focus on…"} disabled={tutorBusy}/>
                <div><span>{tutorInput.length}/1500 · Use your textbooks and ask your teacher when you need more help.</span><button className="primary-button" type="submit" disabled={tutorBusy||(tutorMode==="chat"&&!tutorInput.trim())}>{tutorBusy?"Preparing…":tutorMode==="questions"?"Generate questions":tutorMode==="summary"?"Create summary":tutorMode==="more_notes"?"Create more notes":"Send question"} <ChevronRight size={16}/></button></div>
              </form>
            </>}
          </>}
        </section> : page==="updates" ? <section className="updates-page">
          <div className="updates-heading"><div className="updates-icon"><Smartphone size={25}/></div><div><span className="eyebrow">DARASANI CBC APP</span><h2>Updates & app version</h2><p>Check whether a newer Darasani CBC app version is available.</p></div></div>
          <article className="updates-card">
            <div className="updates-version-row"><div><span className="updates-label">Installed app version</span><strong>v{APP_VERSION}</strong></div><div><span className="updates-label">Latest version</span><strong>{updateCheckState==="checking"?"Checking…":updateCheckState==="error"?"Unavailable":`v${latestAppVersion}`}</strong></div></div>
            <div className={`updates-status ${updateCheckState}`} role="status">{updateCheckState==="checking"?"Checking GitHub for the latest release…":updateCheckState==="available"?`A newer version (v${latestAppVersion}) is ready.`:updateCheckState==="current"?"You are using the latest version of Darasani CBC.": "Could not check for updates. Check your internet connection and try again."}</div>
            <div className="updates-actions"><button className="primary-button" onClick={()=>void checkForUpdates()} disabled={updateCheckState==="checking"}><RefreshCw size={16} className={updateCheckState==="checking"?"refresh-spinning":""}/> Check for updates</button>{updateCheckState==="available"&&<button className="download-button" type="button" onClick={()=>void handleAppUpdate()} disabled={downloadingUpdate}><Download size={16}/>{downloadingUpdate?"Starting download…":"Update now"}</button>}</div>
            <p className="updates-note">App updates add new features and improvements. Your learning content can be refreshed separately using the Refresh button at the top of the screen. On Android, Darasani downloads the APK and opens the system installer. Confirm installation there; if prompted, allow Darasani to install unknown apps.</p>
          </article>
          <article className="updates-card updates-share-card"><div><h3>Tell others about Darasani CBC</h3><p>Share Darasani CBC with classmates, teachers, parents and friends.</p></div><button className="top-action-button" onClick={()=>void handleShareApp()}><Share2 size={17}/> Share Darasani CBC</button></article>
        </section> : page === "profile" ? <section className="profile-workspace">
          <div className="page-intro"><span className="eyebrow">ACCOUNT & PREFERENCES</span><h2>My profile</h2><p>Review your learner details and manage your Darasani CBC account.</p></div>
          <article className="profile-summary-card">
            <div className="profile-large-avatar">{(profile?.full_name || user?.user_metadata?.full_name || "S").slice(0,1).toUpperCase()}</div>
            <div className="profile-summary-copy"><span className="eyebrow">STUDENT ACCOUNT</span><h3>{profile?.full_name || user?.user_metadata?.full_name || "Darasani learner"}</h3><p>{profile?.username ? `@${profile.username}` : user?.email || "Your learner account"}</p></div>
          </article>
          <div className="profile-details-grid">
            <article><span>Full name</span><strong>{profile?.full_name || user?.user_metadata?.full_name || "Not provided"}</strong></article>
            <article><span>Username</span><strong>{profile?.username || "Not available"}</strong></article>
            <article><span>Learning grade</span><strong>Grade {profile?.grade ?? grade.match(/\d+/)?.[0] ?? "6"}</strong></article>
            <article><span>Account type</span><strong>Student</strong></article>
            {profile?.student_code && <article><span>Student ID</span><strong>{profile.student_code}</strong></article>}
          </div>
          <article className="profile-security-card"><div><strong>Account access</strong><p>Your learning activity and saved results are linked to this account.</p></div><button className="top-action-button" onClick={()=>void supabase?.auth.signOut()}><LogOut size={16}/> Sign out</button></article>
        </section> : page === "community" ? <CommunityWorkspace user={user} profile={profile} showNotifications={communityNotificationsRequest} onSignIn={()=>{setAuthMode("signin");setAuthError(null);setShowAuth(true);}} /> : null}
      </div>
      <nav className="mobile-bottom-nav" aria-label="Primary navigation">{nav.filter(item => ["home","learn","practice","tutor","progress"].includes(item.id)).map(({id,label,icon:Icon}) => <button key={id} className={page===id?"active":""} onClick={()=>{setPage(id);setMenu(false);}} aria-current={page===id?"page":undefined}><Icon size={19}/><span>{id==="practice"?"Practice":id==="progress"?"Progress":id==="learn"?"Learn":label}</span></button>)}</nav>
      <footer><span>© {new Date().getFullYear()} Darasani CBC</span><span>Created by Lyryk Technologies</span><span className={backendStatus==="connected"?"connection online":"connection"}>{backendStatus==="checking"?"Checking database…":backendStatus==="connected"?"Database connected":backendStatus==="error"?"Database connection error":"Preview mode — backend not configured"}</span></footer>
    </main>{menu&&<button className="scrim" aria-label="Close navigation" onClick={()=>setMenu(false)}/>}
    {showAuth && <div className="auth-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setShowAuth(false);}}>
      <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="auth-close icon-button" onClick={()=>setShowAuth(false)} aria-label="Close"><X/></button>
        <span className="eyebrow">DARASANI CBC {authAccountType==="teacher"?"TEACHER":"STUDENT"} ACCOUNT</span>
        <h2 id="auth-title">{authAccountType==="teacher"?"Teacher sign in":authMode==="signin"?"Welcome back":"Create your learner account"}</h2>
        <p>{authAccountType==="teacher"?"Sign in using the email address and password registered to your teacher account.":"Sign in with your student username and password to view your saved progress."}</p>
        <form onSubmit={handleAuthSubmit}>
          {authMode==="signup" && authAccountType==="student" && <>
            <label>Full name<input value={authFullName} onChange={e=>setAuthFullName(e.target.value)} required autoComplete="name" placeholder="Your full name"/></label>
            <label>Grade<select value={authGrade} onChange={e=>setAuthGrade(e.target.value)}><option value="6">Grade 6</option><option value="7">Grade 7</option><option value="8">Grade 8</option><option value="9">Grade 9</option></select></label>
          </>}
          <label>{authAccountType==="teacher"?"Teacher email":"Username"}<input type={authAccountType==="teacher"?"email":"text"} value={authUsername} onChange={e=>setAuthUsername(e.target.value)} required autoComplete={authAccountType==="teacher"?"email":"username"} placeholder={authAccountType==="teacher"?"Enter your teacher email":"Enter your username"} minLength={authAccountType==="teacher"?undefined:3} maxLength={authAccountType==="teacher"?undefined:30}/></label>
          <label>Password<div className="auth-password-field"><input type={showAuthPassword?"text":"password"} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} required autoComplete={authMode==="signin"?"current-password":"new-password"} minLength={6} placeholder="At least 6 characters"/><button type="button" className="auth-password-toggle" onClick={()=>setShowAuthPassword(value=>!value)} aria-label={showAuthPassword?"Hide password":"Show password"} title={showAuthPassword?"Hide password":"Show password"}>{showAuthPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
          {authError && <p className="auth-error" role="alert">{authError}</p>}
          {authMessage && <p className="auth-message" role="status">{authMessage}</p>}
          <button className="primary-button" type="submit" disabled={authBusy}>{authBusy?"Please wait…":authMode==="signin"?"Sign in":"Create account"} <ChevronRight size={16}/></button>
        </form>
        {authMode === "signin" && <a className="download-button auth-download" href={APK_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer"><Download size={17}/> Download Darasani Android app</a>}
        {authAccountType==="student" && <p className="auth-switch">{authMode==="signin"?"New to Darasani CBC?":"Already registered?"} <button className="text-button" onClick={()=>{setAuthMode(authMode==="signin"?"signup":"signin");setAuthError(null);setAuthMessage(null);}}>{authMode==="signin"?"Create an account":"Sign in"}</button></p>}
        <p className="auth-switch">{authAccountType==="teacher"?"Are you a student?":"Are you a teacher?"} <button className="text-button" onClick={()=>{setAuthAccountType(authAccountType==="student"?"teacher":"student");setAuthMode("signin");setAuthUsername("");setAuthPassword("");setAuthError(null);setAuthMessage(null);}}>{authAccountType==="student"?"Teacher sign in":"Student sign in"}</button></p>
      </section>
    </div>}
  </div>;
}


// The administration portal is a separate sign-in experience at /admin.
// Student, teacher and parent authentication remains on the main application route.
export default function App() {
  if (typeof window !== "undefined" && window.location.pathname === "/reset-password") return <PasswordReset />;
  if (typeof window !== "undefined" && (window.location.pathname === "/admin" || window.location.pathname.startsWith("/admin/"))) {
    return <AdminPortal />;
  }
  return <UserApp />;
}
