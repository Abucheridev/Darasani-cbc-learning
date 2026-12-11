import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Users, MessageCircle, UserPlus, School, ShieldAlert, Search, Send, Paperclip,
  Check, X, RefreshCw, Plus, CalendarDays, Video, Phone, Lock,
  ChevronRight, FileText, Bell
} from "lucide-react";
import { supabase } from "./lib/supabase";

type Person = { id: string; full_name: string; username: string | null; role: string; grade: number | null; avatar_url?: string | null };
type FriendRequest = { id: string; requester_id: string; recipient_id: string; status: string; created_at: string };
type Conversation = { id: string; conversation_type: string; title: string | null; updated_at: string; school_id?: string | null };
type ChatMessage = { id: string; conversation_id: string; sender_id: string; message_type: string; body: string | null; attachment_path: string | null; created_at: string; deleted_at: string | null; localStatus?: "pending" | "failed"; localFile?: File | null };
type Group = { id: string; conversation_id: string; owner_teacher_id: string; linked_class_group_id: string | null; school_id?: string | null; name: string; description: string | null; group_type: string; visibility: string };
type SchoolSpace = { id: string; name: string; slug: string; description: string | null; created_by: string; verification_status: string };
type SchoolPost = { id: string; school_id: string; author_id: string; post_type: string; title: string; body: string; is_pinned: boolean; created_at: string };
type SchoolEvent = { id: string; school_id: string; title: string; description: string | null; starts_at: string; ends_at: string | null; location: string | null; meeting_url: string | null };
type ClassOption = { id: string; name: string; grade: number | null };
type CommunityNotification = { id: string; notification_type: string; entity_type: string | null; entity_id: string | null; context_id: string | null; title: string; body: string | null; read_at: string | null; created_at: string };

type Props = {
  user: User | null;
  profile: Person | null;
  classes?: ClassOption[];
  onSignIn?: () => void;
  showNotifications?: number;
};

const errorText = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Please try again.";
const stamp = (value: string) => new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function CommunityWorkspace({ user, profile, classes = [], onSignIn, showNotifications = 0 }: Props) {
  const [section, setSection] = useState<"friends" | "messages" | "groups" | "schools" | "safety" | "notifications">("messages");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [peopleQuery, setPeopleQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [groupPeople, setGroupPeople] = useState<Person[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [notifications, setNotifications] = useState<CommunityNotification[]>([]);
  const [peopleById, setPeopleById] = useState<Record<string, Person>>({});
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [unreadByConversation, setUnreadByConversation] = useState<Record<string, number>>({});
  const [conversationPeople, setConversationPeople] = useState<Record<string, string>>({});
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [readMembers, setReadMembers] = useState<Array<{user_id:string;last_read_at:string|null}>>([]);
  const [messageText, setMessageText] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [schools, setSchools] = useState<SchoolSpace[]>([]);
  const [schoolMemberships, setSchoolMemberships] = useState<Array<{ school_id: string; school_role: string; membership_status: string }>>([]);
  const [selectedSchool, setSelectedSchool] = useState<string>("");
  const [schoolPosts, setSchoolPosts] = useState<SchoolPost[]>([]);
  const [schoolEvents, setSchoolEvents] = useState<SchoolEvent[]>([]);
  const [schoolName, setSchoolName] = useState("");
  const [schoolDescription, setSchoolDescription] = useState("");
  const [postTitle, setPostTitle] = useState("");
  const [postBody, setPostBody] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [groupType, setGroupType] = useState("discussion");
  const [groupVisibility, setGroupVisibility] = useState("class_members");
  const [groupClass, setGroupClass] = useState("");
  const [inviteFriendId, setInviteFriendId] = useState("");
  const [reportTarget, setReportTarget] = useState<{ id: string; type: string; userId?: string } | null>(null);
  const [reportReason, setReportReason] = useState("harassment");
  const [reportDetails, setReportDetails] = useState("");
  const [isModerator, setIsModerator] = useState(false);
  const [moderationReports, setModerationReports] = useState<Array<{id:string;reported_user_id:string|null;content_type:string|null;content_id:string|null;reason:string;details:string|null;status:string;created_at:string}>>([]);
  const [pendingSchools, setPendingSchools] = useState<SchoolSpace[]>([]);
  const [schoolMembers, setSchoolMembers] = useState<Array<{id:string;user_id:string;school_role:string;membership_status:string}>>([]);

  useEffect(() => { if (showNotifications > 0) setSection("notifications"); }, [showNotifications]);

  const currentSchool = useMemo(() => schools.find(school => school.id === selectedSchool), [schools, selectedSchool]);
  const currentMembership = useMemo(() => schoolMemberships.find(item => item.school_id === selectedSchool), [schoolMemberships, selectedSchool]);
  const isSchoolManager = !!currentSchool && (
    currentSchool.created_by === user?.id && currentSchool.verification_status === "verified"
    || currentMembership?.membership_status === "active" && ["owner", "administrator"].includes(currentMembership.school_role)
  );

  const loadPeopleForIds = useCallback(async (ids: string[]) => {
    const client = supabase;
    const unique = [...new Set(ids.filter(id => id && id !== user?.id))];
    if (!client || !unique.length) return;
    const { data, error: loadError } = await client.rpc("community_get_people", { p_user_ids: unique });
    if (loadError) throw loadError;
    const mapped = Object.fromEntries(((data ?? []) as Person[]).map(person => [person.id, person]));
    setPeopleById(previous => ({ ...previous, ...mapped }));
  }, [user?.id]);

  const loadCore = useCallback(async () => {
    const client = supabase;
    if (!client || !user) return;
    setError("");
    const [requestResult, memberResult, groupResult, schoolResult, schoolMemberResult, notificationResult] = await Promise.all([
      client.from("community_friend_requests").select("id,requester_id,recipient_id,status,created_at")
        .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`).order("created_at", { ascending: false }),
      client.from("community_conversation_members").select("conversation_id,member_role,last_read_at").eq("user_id", user.id),
      client.from("community_groups").select("id,conversation_id,owner_teacher_id,linked_class_group_id,school_id,name,description,group_type,visibility"),
      client.from("community_schools").select("id,name,slug,description,created_by,verification_status").eq("verification_status", "verified").order("name"),
      client.from("community_school_members").select("school_id,school_role,membership_status").eq("user_id", user.id),
      client.from("community_notifications").select("id,notification_type,entity_type,entity_id,context_id,title,body,read_at,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(50)
    ]);
    if (requestResult.error) throw requestResult.error;
    if (memberResult.error) throw memberResult.error;
    if (groupResult.error) throw groupResult.error;
    if (schoolResult.error) throw schoolResult.error;
    if (schoolMemberResult.error) throw schoolMemberResult.error;
    if (notificationResult.error) throw notificationResult.error;
    setNotifications((notificationResult.data ?? []) as CommunityNotification[]);
    const nextRequests = (requestResult.data ?? []) as FriendRequest[];
    const memberRows = (memberResult.data ?? []) as Array<{ conversation_id: string; last_read_at: string | null }>;
    const conversationIds = memberRows.map(row => row.conversation_id);
    const { data: unreadRows, error: unreadError } = await client.rpc("community_get_unread_counts");
    if (unreadError) throw unreadError;
    setUnreadByConversation(Object.fromEntries(((unreadRows ?? []) as Array<{conversation_id:string;unread_count:number}>).map(row => [row.conversation_id, Number(row.unread_count)])));
    const [conversationResult, groupRows] = await Promise.all([
      conversationIds.length ? client.from("community_conversations").select("id,conversation_type,title,updated_at,school_id").in("id", conversationIds).order("updated_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
      Promise.resolve((groupResult.data ?? []) as Group[])
    ]);
    if (conversationResult.error) throw conversationResult.error;
    setRequests(nextRequests);
    setConversations((conversationResult.data ?? []) as Conversation[]);
    setGroups(groupRows);
    setSchools((schoolResult.data ?? []) as SchoolSpace[]);
    setSchoolMemberships((schoolMemberResult.data ?? []) as Array<{ school_id: string; school_role: string; membership_status: string }>);
    const { data: moderatorFlag } = await client.rpc("community_is_moderator");
    setIsModerator(Boolean(moderatorFlag));
    if (moderatorFlag) {
      const [reports, pending] = await Promise.all([
        client.from("user_reports").select("id,reported_user_id,content_type,content_id,reason,details,status,created_at").order("created_at", { ascending: false }).limit(100),
        client.from("community_schools").select("id,name,slug,description,created_by,verification_status").eq("verification_status", "pending").order("created_at")
      ]);
      if (reports.error) throw reports.error;
      if (pending.error) throw pending.error;
      setModerationReports((reports.data ?? []) as typeof moderationReports);
      setPendingSchools((pending.data ?? []) as SchoolSpace[]);
    } else {
      setModerationReports([]);
      setPendingSchools([]);
    }
    const ids = nextRequests.flatMap(row => [row.requester_id, row.recipient_id]);
    let memberRowsForChats: Array<{ conversation_id: string; user_id: string }> = [];
    if (conversationIds.length) {
      const { data: members, error: membersError } = await client.from("community_conversation_members")
        .select("conversation_id,user_id").in("conversation_id", conversationIds);
      if (membersError) throw membersError;
      memberRowsForChats = (members ?? []) as Array<{ conversation_id: string; user_id: string }>;
      ids.push(...memberRowsForChats.map(row => row.user_id));
    }
    const namesByConversation: Record<string, string> = {};
    for (const conversationId of conversationIds) {
      const other = memberRowsForChats.find(row => row.conversation_id === conversationId && row.user_id !== user.id);
      if (other) namesByConversation[conversationId] = other.user_id;
    }
    setConversationPeople(namesByConversation);
    await loadPeopleForIds(ids);
  }, [user, loadPeopleForIds]);

  useEffect(() => {
    if (!user || !supabase) return;
    let active = true;
    setBusy(true);
    void loadCore().catch(e => { if (active) setError(errorText(e)); }).finally(() => { if (active) setBusy(false); });
    const channel = supabase.channel("community-core-" + user.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_friend_requests" }, () => { void loadCore().catch(e => setError(errorText(e))); })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_conversation_members" }, () => { void loadCore().catch(e => setError(errorText(e))); })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_conversations" }, () => { void loadCore().catch(e => setError(errorText(e))); })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_notifications", filter: "user_id=eq." + user.id }, () => { void loadCore().catch(e => setError(errorText(e))); })
      .subscribe();
    return () => { active = false; void supabase?.removeChannel(channel); };
  }, [user, loadCore]);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!supabase || !user || !conversationId) return;
    const [{ data, error: loadError }, { data: memberData, error: memberError }] = await Promise.all([
      supabase.from("community_messages").select("id,conversation_id,sender_id,message_type,body,attachment_path,created_at,deleted_at")
        .eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(200),
      supabase.from("community_conversation_members").select("user_id,last_read_at").eq("conversation_id", conversationId)
    ]);
    if (loadError) throw loadError;
    if (memberError) throw memberError;
    setMessages(previous => {
      const local = previous.filter(message => message.id.startsWith("local-") && message.conversation_id === conversationId);
      return [...((data ?? []) as ChatMessage[]), ...local];
    });
    setReadMembers(((memberData ?? []) as Array<{user_id:string;last_read_at:string|null}>).filter(member=>member.user_id!==user.id));
    const { error: readError } = await supabase.from("community_conversation_members").update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", conversationId).eq("user_id", user.id);
    if (readError) throw readError;
    await loadCore();
  }, [user, loadCore]);

  useEffect(() => {
    if (!selectedConversation || !supabase || !user) { setMessages([]); return; }
    void loadMessages(selectedConversation).catch(e => setError(errorText(e)));
    const channel = supabase.channel("community-messages-" + selectedConversation)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_messages", filter: "conversation_id=eq." + selectedConversation }, () => {
        void loadMessages(selectedConversation).catch(e => setError(errorText(e)));
        void loadCore().catch(e => setError(errorText(e)));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "community_conversation_members", filter: "conversation_id=eq." + selectedConversation }, payload => {
        const changedUser = (payload.new as {user_id?:string})?.user_id;
        if (changedUser && changedUser !== user.id) void loadMessages(selectedConversation).catch(e => setError(errorText(e)));
      }).subscribe();
    return () => { void supabase?.removeChannel(channel); };
  }, [selectedConversation, loadMessages, loadCore]);

  useEffect(() => {
    if (!selectedSchool || !supabase) { setSchoolPosts([]); setSchoolEvents([]); return; }
    let active = true;
    void Promise.all([
      supabase.from("community_school_posts").select("id,school_id,author_id,post_type,title,body,is_pinned,created_at").eq("school_id", selectedSchool).order("is_pinned", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("community_school_events").select("id,school_id,title,description,starts_at,ends_at,location,meeting_url").eq("school_id", selectedSchool).gte("starts_at", new Date().toISOString()).order("starts_at")
    ]).then(([posts, events]) => {
      if (!active) return;
      if (posts.error) setError(posts.error.message); else setSchoolPosts((posts.data ?? []) as SchoolPost[]);
      if (events.error) setError(events.error.message); else setSchoolEvents((events.data ?? []) as SchoolEvent[]);
    });
    return () => { active = false; };
  }, [selectedSchool]);

  useEffect(() => {
    if (!selectedSchool || !isSchoolManager || !supabase) { setSchoolMembers([]); return; }
    void supabase.from("community_school_members").select("id,user_id,school_role,membership_status")
      .eq("school_id", selectedSchool).order("created_at", { ascending: false })
      .then(({ data, error: memberError }) => {
        if (memberError) setError(memberError.message);
        setSchoolMembers((data ?? []) as typeof schoolMembers);
      });
  }, [selectedSchool, isSchoolManager]);

  const openNotification = async (notification: CommunityNotification) => {
    if (!supabase) return;
    if (!notification.read_at) {
      const readAt = new Date().toISOString();
      const { error: readError } = await supabase.from("community_notifications").update({ read_at: readAt }).eq("id", notification.id);
      if (readError) { setError(readError.message); return; }
      setNotifications(rows => rows.map(row => row.id === notification.id ? {...row, read_at: readAt} : row));
    }
    if (notification.entity_type === "community_conversation" && notification.entity_id) {
      setSelectedConversation(notification.entity_id);
      setSection("messages");
    } else if (notification.entity_type === "friend_request") {
      setSection("friends");
    } else if (notification.context_id) {
      setSelectedSchool(notification.context_id);
      setSection("schools");
    }
  };

  const searchPeople = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || peopleQuery.trim().length < 2) return;
    setBusy(true); setError(""); setPeople([]);
    const { data, error: searchError } = await supabase.rpc("community_search_people", { search_term: peopleQuery.trim() });
    setBusy(false);
    if (searchError) { setError(searchError.message); return; }
    setPeople((data ?? []) as Person[]);
  };

  const searchGroupPeople = async (event: FormEvent<HTMLFormElement>, groupId: string) => {
    event.preventDefault();
    if (!supabase || peopleQuery.trim().length < 2) return;
    setBusy(true); setError(""); setGroupPeople([]);
    const { data, error: searchError } = await supabase.rpc("community_search_group_invitees", {
      p_group_id: groupId, search_term: peopleQuery.trim()
    });
    setBusy(false);
    if (searchError) { setError(searchError.message); return; }
    setGroupPeople((data ?? []) as Person[]);
  };

  const respondRequest = async (request: FriendRequest, status: "accepted" | "declined" | "cancelled") => {
    if (!supabase) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("community_friend_requests").update({ status }).eq("id", request.id);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else { setNotice(status === "accepted" ? "Friend request accepted." : status === "declined" ? "Request declined." : "Request cancelled."); await loadCore(); }
  };

  const startChat = async (person: Person) => {
    if (!supabase) return;
    setBusy(true); setError("");
    const { data, error: startError } = await supabase.rpc("community_start_direct_conversation", { p_friend_id: person.id });
    setBusy(false);
    if (startError) { setError(startError.message); return; }
    await loadCore();
    setSelectedConversation(String(data));
    setSection("messages");
  };

  const transmitMessage = async (conversationId: string, body: string, file: File | null) => {
    if (!supabase || !user) throw new Error("Sign in to send messages.");
    let path: string | null = null;
    let type = "text";
    if (file) {
      if (file.size > 15 * 1024 * 1024) throw new Error("Attachments must be 15 MB or smaller.");
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100);
      path = conversationId + "/" + user.id + "/" + Date.now() + "-" + safeName;
      const { error: uploadError } = await supabase.storage.from("community-attachments").upload(path, file, { upsert: false, contentType: file.type });
      if (uploadError) throw uploadError;
      type = file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "audio" : "file";
    }
    const { error: insertError } = await supabase.from("community_messages").insert({
      conversation_id: conversationId, sender_id: user.id, message_type: type,
      body: body || null, attachment_path: path
    });
    if (insertError) throw insertError;
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user || !selectedConversation || (!messageText.trim() && !attachment)) return;
    const conversationId = selectedConversation;
    const body = messageText.trim();
    const file = attachment;
    const localId = "local-" + Date.now();
    setMessages(rows => [...rows, {id:localId,conversation_id:conversationId,sender_id:user.id,message_type:file?"file":"text",body:body||null,attachment_path:null,created_at:new Date().toISOString(),deleted_at:null,localStatus:"pending",localFile:file}]);
    setBusy(true); setError(""); setNotice("");
    setMessageText(""); setAttachment(null);
    const input = document.getElementById("community-attachment") as HTMLInputElement | null;
    if (input) input.value = "";
    try {
      await transmitMessage(conversationId,body,file);
      setMessages(rows=>rows.filter(message=>message.id!==localId));
      await loadMessages(conversationId);
    } catch (e) {
      setMessages(rows=>rows.map(message=>message.id===localId?{...message,localStatus:"failed"}:message));
      setError(errorText(e));
    } finally { setBusy(false); }
  };

  const retryMessage = async (message: ChatMessage) => {
    if (!message.localStatus || !user) return;
    setBusy(true); setError("");
    setMessages(rows=>rows.map(item=>item.id===message.id?{...item,localStatus:"pending"}:item));
    try {
      await transmitMessage(message.conversation_id,message.body||"",message.localFile||null);
      setMessages(rows=>rows.filter(item=>item.id!==message.id));
      await loadMessages(message.conversation_id);
    } catch (e) {
      setMessages(rows=>rows.map(item=>item.id===message.id?{...item,localStatus:"failed"}:item));
      setError(errorText(e));
    } finally { setBusy(false); }
  };

  const createGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: createError } = await supabase.rpc("community_create_group", {
      p_name: groupName.trim(), p_description: groupDescription.trim() || null,
      p_group_type: groupType, p_visibility: groupVisibility,
      p_class_group_id: groupClass || null
    });
    setBusy(false);
    if (createError) { setError(createError.message); return; }
    setGroupName(""); setGroupDescription(""); setGroupClass("");
    setNotice(groupVisibility === "class_members" ? "Class group created with approved learners and linked parents." : "Mixed learning group created. Add teachers, learners and linked parents from your approved classes.");
    await loadCore();
    const { data: createdGroup } = await supabase.from("community_groups").select("conversation_id").eq("id", data).maybeSingle();
    if (createdGroup?.conversation_id) setSelectedConversation(createdGroup.conversation_id);
    setSection("messages");
  };

  const addFriendToGroup = async (groupId: string) => {
    if (!supabase || !inviteFriendId) return;
    setBusy(true); setError(""); setNotice("");
    const { error: inviteError } = await supabase.rpc("community_add_group_member", { p_group_id: groupId, p_user_id: inviteFriendId });
    setBusy(false);
    if (inviteError) setError(inviteError.message);
    else { setNotice("Member added to the learning group."); setInviteFriendId(""); await loadCore(); }
  };

  const createSchool = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user) return;
    const name = schoolName.trim();
    if (name.length < 3) { setError("Enter the full school name."); return; }
    setBusy(true); setError(""); setNotice("");
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Math.random().toString(36).slice(2, 6);
    const { data, error: createError } = await supabase.from("community_schools").insert({
      name, slug, description: schoolDescription.trim() || null, created_by: user.id, verification_status: "pending"
    }).select("id").single();
    if (createError || !data) { setBusy(false); setError(createError?.message ?? "School space could not be created."); return; }
    const { error: memberError } = await supabase.from("community_school_members").insert({
      school_id: data.id, user_id: user.id, school_role: "owner", membership_status: "pending"
    });
    setBusy(false);
    if (memberError) setError("School request created, but owner membership needs administrator review: " + memberError.message);
    else setNotice("School space submitted for verification. It will become active after an administrator verifies it.");
    setSchoolName(""); setSchoolDescription("");
    await loadCore();
  };

  const joinSchool = async (school: SchoolSpace) => {
    if (!supabase || !user) return;
    setBusy(true); setError(""); setNotice("");
    const { error: joinError } = await supabase.from("community_school_members").insert({
      school_id: school.id, user_id: user.id, school_role: profile?.role === "teacher" ? "teacher" : profile?.role === "parent" ? "parent" : "student",
      membership_status: "pending"
    });
    setBusy(false);
    if (joinError) setError(joinError.message);
    else { setNotice("Membership request sent to the school administrators."); await loadCore(); }
  };

  const openSchoolChat = async (schoolId: string) => {
    if (!supabase) return;
    setBusy(true); setError("");
    const { data, error: openError } = await supabase.rpc("community_open_school_conversation", { p_school_id: schoolId });
    setBusy(false);
    if (openError) { setError(openError.message); return; }
    await loadCore();
    setSelectedConversation(String(data));
    setSection("messages");
  };

  const createSchoolGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !selectedSchool) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: createError } = await supabase.rpc("community_create_school_group", {
      p_school_id: selectedSchool, p_name: groupName.trim(), p_description: groupDescription.trim() || null, p_group_type: groupType
    });
    setBusy(false);
    if (createError) { setError(createError.message); return; }
    setGroupName(""); setGroupDescription("");
    await loadCore();
    const { data: createdGroup } = await supabase.from("community_groups").select("conversation_id").eq("id", data).maybeSingle();
    if (createdGroup?.conversation_id) { setSelectedConversation(createdGroup.conversation_id); setSection("messages"); }
    setNotice("School group created and active school members added.");
  };

  const updateSchoolMember = async (memberId: string, status: "active" | "suspended") => {
    if (!supabase || !selectedSchool) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("community_school_members")
      .update({ membership_status: status, joined_at: status === "active" ? new Date().toISOString() : null })
      .eq("id", memberId);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else {
      setNotice(status === "active" ? "School membership approved." : "School membership suspended.");
      const { data } = await supabase.from("community_school_members").select("id,user_id,school_role,membership_status").eq("school_id", selectedSchool);
      setSchoolMembers((data ?? []) as typeof schoolMembers);
    }
  };

  const updateReportStatus = async (reportId: string, status: "reviewing" | "resolved" | "dismissed") => {
    if (!supabase || !isModerator) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("user_reports").update({ status }).eq("id", reportId);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else {
      setNotice("Moderation report updated and audit logged.");
      setModerationReports(rows => rows.map(row => row.id === reportId ? {...row, status} : row));
    }
  };

  const verifySchool = async (schoolId: string, status: "verified" | "rejected") => {
    if (!supabase || !isModerator) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("community_schools").update({
      verification_status: status, verified_by: user?.id, verified_at: status === "verified" ? new Date().toISOString() : null
    }).eq("id", schoolId);
    setBusy(false);
    if (updateError) setError(updateError.message);
    else {
      setNotice(status === "verified" ? "School space verified." : "School registration rejected.");
      setPendingSchools(rows => rows.filter(row => row.id !== schoolId));
      await loadCore();
    }
  };

  const createSchoolPost = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user || !selectedSchool) return;
    setBusy(true); setError(""); setNotice("");
    const { error: postError } = await supabase.from("community_school_posts").insert({
      school_id: selectedSchool, author_id: user.id,
      post_type: isSchoolManager ? "announcement" : "discussion",
      title: postTitle.trim(), body: postBody.trim()
    });
    setBusy(false);
    if (postError) setError(postError.message);
    else { setPostTitle(""); setPostBody(""); setNotice("School post published."); }
    const { data } = await supabase.from("community_school_posts").select("id,school_id,author_id,post_type,title,body,is_pinned,created_at").eq("school_id", selectedSchool).order("created_at", { ascending: false });
    setSchoolPosts((data ?? []) as SchoolPost[]);
  };

  const createSchoolEvent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user || !selectedSchool || !eventStart) return;
    setBusy(true); setError(""); setNotice("");
    const { error: eventError } = await supabase.from("community_school_events").insert({
      school_id: selectedSchool, created_by: user.id, title: eventTitle.trim(),
      starts_at: new Date(eventStart).toISOString(), location: eventLocation.trim() || null
    });
    setBusy(false);
    if (eventError) setError(eventError.message);
    else { setEventTitle(""); setEventStart(""); setEventLocation(""); setNotice("School event added."); }
    const { data } = await supabase.from("community_school_events").select("id,school_id,title,description,starts_at,ends_at,location,meeting_url").eq("school_id", selectedSchool).gte("starts_at", new Date().toISOString()).order("starts_at");
    setSchoolEvents((data ?? []) as SchoolEvent[]);
  };

  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !user || !reportTarget) return;
    setBusy(true); setError(""); setNotice("");
    const { error: reportError } = await supabase.from("user_reports").insert({
      reporter_id: user.id, reported_user_id: reportTarget.userId ?? null,
      content_type: reportTarget.type, content_id: reportTarget.id,
      reason: reportReason, details: reportDetails.trim() || null, status: "pending"
    });
    setBusy(false);
    if (reportError) setError(reportError.message);
    else { setNotice("Report submitted privately to the Darasani moderation team."); setReportTarget(null); setReportDetails(""); }
  };

  const downloadAttachment = async (path: string) => {
    if (!supabase) return;
    const { data, error: fileError } = await supabase.storage.from("community-attachments").createSignedUrl(path, 60);
    if (fileError) { setError(fileError.message); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const friendIds = requests.filter(row => row.status === "accepted").map(row => row.requester_id === user?.id ? row.recipient_id : row.requester_id);
  const incoming = requests.filter(row => row.status === "pending" && row.recipient_id === user?.id);
  const outgoing = requests.filter(row => row.status === "pending" && row.requester_id === user?.id);
  const myGroups = groups.filter(group => conversations.some(conversation => conversation.id === group.conversation_id));
  const otherForConversation = (conversationId: string) => {
    const group = groups.find(item => item.conversation_id === conversationId);
    if (group) return group.name;
    const conversation = conversations.find(item => item.id === conversationId);
    if (conversation?.conversation_type === "school") return conversation.title || "School space";
    const personId = conversationPeople[conversationId];
    return personId ? peopleById[personId]?.full_name || "Private conversation" : "Private conversation";
  };

  if (!user) return <section className="community-login">
    <div className="community-icon"><Users size={32}/></div><span className="eyebrow">DARASANI COMMUNITY</span>
    <h2>Learn better together</h2><p>Sign in to connect with classmates and teachers, join guided groups, and take part in your school community.</p>
    <button className="primary-button" onClick={onSignIn}>Sign in to Community <ChevronRight size={16}/></button>
    <p className="community-safety-note"><Lock size={15}/> Teachers and parents can message each other directly. Student conversations are limited to approved classes, linked family accounts or accepted community connections.</p>
  </section>;

  return <section className="community-workspace">
    <div className="page-intro"><span className="eyebrow">LEARN TOGETHER</span><h2>Your Darasani community</h2><p>Connect directly with the teachers, students and parents who are part of your learning community.</p></div>
    {error && <div className="community-alert error" role="alert">{error}</div>}
    {notice && <div className="community-alert success" role="status">{notice}</div>}
    <div className="community-tabs">
      {[
        ["messages","Messages",MessageCircle],["friends","People",Users],["groups","Learning groups",UserPlus],["schools","Schools",School],["notifications","Notifications",Bell],["safety","Safety",ShieldAlert]
      ].map(([id,label,Icon]) => {
        const IconComponent = Icon as typeof Users;
        return <button key={String(id)} className={section===id?"active":""} onClick={()=>setSection(id as typeof section)}><IconComponent size={17}/>{String(label)}{id==="notifications"&&notifications.some(item=>!item.read_at)&&<span className="community-unread-count">{notifications.filter(item=>!item.read_at).length}</span>}</button>;
      })}
    </div>
    {busy && <p className="community-muted"><RefreshCw size={14}/> Working…</p>}
    {section === "friends" && <div className="community-columns">
      <section className="community-panel">
        <h3>Find people</h3><p className="community-muted">Find teachers and parents across Darasani, plus learners connected through approved classes or linked family accounts.</p>
        <form className="community-form-row" onSubmit={searchPeople}><input value={peopleQuery} onChange={e=>setPeopleQuery(e.target.value)} minLength={2} placeholder="Search people…" /><button type="submit" className="primary-button community-search-button" disabled={busy||peopleQuery.trim().length<2}><Search size={16}/> Search</button></form>
        <div className="community-person-list">{people.map(person=><article key={person.id}><div className="community-avatar">{person.full_name.slice(0,1).toUpperCase()}</div><div className="community-person-meta"><strong>{person.full_name}</strong><span>{person.role==="teacher"?"Teacher":person.role==="parent"?"Parent":`Grade ${person.grade ?? "—"} learner`} {person.username ? "· @"+person.username : ""}</span></div>
            <button className="community-small-button" onClick={()=>void startChat(person)} disabled={busy}><MessageCircle size={14}/> Message</button><button className="community-report-link" onClick={()=>setReportTarget({id:person.id,type:"community_user",userId:person.id})}>Report</button>
          </article>)}</div>
      </section>
      <section className="community-panel">
        <h3>Friend requests</h3><div className="community-subheading">Received</div>
        {!incoming.length&&<p className="community-muted">No incoming requests.</p>}
        {incoming.map(row=><article className="community-request" key={row.id}><div><strong>{peopleById[row.requester_id]?.full_name||"Darasani member"}</strong><span>{stamp(row.created_at)}</span></div><div className="community-actions"><button onClick={()=>void respondRequest(row,"accepted")} disabled={busy}><Check size={14}/> Accept</button><button onClick={()=>void respondRequest(row,"declined")} disabled={busy}><X size={14}/> Decline</button></div></article>)}
        <div className="community-subheading">Sent</div>
        {!outgoing.length&&<p className="community-muted">No pending sent requests.</p>}
        {outgoing.map(row=><article className="community-request" key={row.id}><div><strong>{peopleById[row.recipient_id]?.full_name||"Darasani member"}</strong><span>{stamp(row.created_at)}</span></div><button className="community-small-button secondary" onClick={()=>void respondRequest(row,"cancelled")} disabled={busy}>Cancel</button></article>)}
        <div className="community-subheading">Your friends</div>
        {!friendIds.length&&<p className="community-muted">Accepted friends will appear here.</p>}
        {friendIds.map(id=><article className="community-request" key={id}><div><strong>{peopleById[id]?.full_name||"Darasani member"}</strong><span>{peopleById[id]?.role||"Member"}</span></div><button className="community-small-button" onClick={()=>peopleById[id]&&void startChat(peopleById[id])}><MessageCircle size={14}/> Message</button></article>)}
      </section>
    </div>}
    {section === "messages" && <div className="community-chat-layout">
      <aside className="community-panel community-conversation-list"><div className="community-panel-heading"><h3>Conversations</h3><button className="community-icon-button" onClick={()=>setSection("friends")} title="Find friends"><Plus size={17}/></button></div>
        {!conversations.length&&<p className="community-muted">No conversations yet. Find a connected teacher, student or parent to start a private chat.</p>}
        {conversations.map(conversation=><button key={conversation.id} className={selectedConversation===conversation.id?"community-conversation active":"community-conversation"} onClick={()=>setSelectedConversation(conversation.id)}>
          <div className="community-avatar">{(groups.find(g=>g.conversation_id===conversation.id)?.name||conversation.title||"D").slice(0,1).toUpperCase()}</div>
          <div><strong>{otherForConversation(conversation.id)}</strong><span>{conversation.conversation_type==="direct"?"Private chat":conversation.conversation_type==="group"?"Learning group":"School space"}</span></div>
          {!!unreadByConversation[conversation.id]&&<span className="community-unread-count">{unreadByConversation[conversation.id]}</span>}
        </button>)}
      </aside>
      <section className="community-panel community-chat-panel">
        {selectedConversation ? <>
          <div className="community-chat-header"><div><h3>{otherForConversation(selectedConversation)}</h3><span><Lock size={12}/> Private to conversation members</span></div>
            <div className="community-call-actions"><button disabled title="Voice calling will be enabled after a calling provider is configured"><Phone size={16}/></button><button disabled title="Video calling will be enabled after a calling provider is configured"><Video size={16}/></button></div>
          </div>
          <div className="community-message-list">
            {!messages.length&&<p className="community-muted">This conversation is ready. Send the first message.</p>}
            {messages.map(message=><article key={message.id} className={message.sender_id===user.id?"community-message mine":"community-message"}>
              <div><span>{message.sender_id===user.id?"You":peopleById[message.sender_id]?.full_name||"Community member"}</span><time>{stamp(message.created_at)}</time></div>
              {message.deleted_at?<p className="community-deleted">This message was removed.</p>:message.body&&<p>{message.body}</p>}
              {message.attachment_path&&<button className="community-attachment-link" onClick={()=>void downloadAttachment(message.attachment_path!)}><FileText size={14}/> Open attachment</button>}
              {message.sender_id===user.id&&<div className={"community-message-status "+(message.localStatus==="failed"?"failed":message.localStatus==="pending"?"pending":"")}>
                {message.localStatus==="pending"?"Pending":message.localStatus==="failed"?<>Not sent <button type="button" onClick={()=>void retryMessage(message)} disabled={busy}>Retry</button></>:(()=>{
                  const readers=readMembers.filter(member=>member.last_read_at&&new Date(member.last_read_at).getTime()>=new Date(message.created_at).getTime()).length;
                  const total=readMembers.length;
                  return readers===0?"Sent":total===1?"Read":"Read by "+readers+" of "+total;
                })()}
              </div>}
              <button className="community-report-link" onClick={()=>setReportTarget({id:message.id,type:"community_message",userId:message.sender_id})}>Report</button>
            </article>)}
          </div>
          <form className="community-composer" onSubmit={sendMessage}>
            <textarea value={messageText} onChange={e=>setMessageText(e.target.value)} rows={2} maxLength={5000} placeholder="Write a respectful message…" />
            <div className="community-composer-footer"><label className="community-attach"><Paperclip size={15}/> Attach<input id="community-attachment" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,audio/mpeg,audio/mp4,audio/ogg,audio/webm" onChange={e=>setAttachment(e.target.files?.[0]??null)}/></label><span>{attachment?.name||"Max 15 MB"}</span><button className="primary-button" disabled={busy||(!messageText.trim()&&!attachment)}><Send size={15}/> Send</button></div>
          </form>
        </> : <div className="community-chat-empty"><MessageCircle size={34}/><h3>Your conversations</h3><p>Select a chat or find a connected person to start messaging.</p><button className="primary-button" onClick={()=>setSection("friends")}>Find friends <ChevronRight size={15}/></button></div>}
      </section>
    </div>}
    {section === "groups" && <div className="community-columns">
      {profile?.role==="teacher"&&<section className="community-panel"><h3>Create a learning group</h3><p className="community-muted">Create a class group or an invite-only mixed group. In invite-only groups, you can add any registered Darasani student, teacher or parent for revision, projects or discussions.</p>
        <form className="community-form" onSubmit={createGroup}>
          <label>Group name<input required minLength={3} maxLength={100} value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="e.g. Grade 7 Science Revision"/></label>
          <label>Group type<select value={groupType} onChange={e=>setGroupType(e.target.value)}><option value="class">Class</option><option value="discussion">Discussion</option><option value="revision">Revision</option><option value="club">Club</option></select></label>
          <label>Who can join?<select value={groupVisibility} onChange={e=>{setGroupVisibility(e.target.value);if(e.target.value==="invite_only")setGroupClass("");}}><option value="class_members">Approved learners and linked parents in a class</option><option value="invite_only">Invite-only mixed group — add any Darasani member</option></select></label>
          {groupVisibility==="class_members"&&<label>Link your class<select required value={groupClass} onChange={e=>setGroupClass(e.target.value)}><option value="">Choose one of your classes</option>{classes.map(item=><option key={item.id} value={item.id}>{item.name} · Grade {item.grade??"—"}</option>)}</select></label>}
          <label>Description<textarea rows={3} maxLength={500} value={groupDescription} onChange={e=>setGroupDescription(e.target.value)} placeholder="What will learners discuss or practise?"/></label>
          <button className="primary-button" disabled={busy||!groupName.trim()||groupVisibility==="class_members"&&!groupClass}><Plus size={15}/> Create group</button>
        </form>
      </section>}
      <section className="community-panel"><h3>Your learning groups</h3>
        {!myGroups.length&&<p className="community-muted">Groups you own or have joined will appear here.</p>}
        {myGroups.map(group=><article className="community-group-card" key={group.id}><div><strong>{group.name}</strong><span>{group.group_type} · {group.visibility==="class_members"?"Class members":"Invite only"}</span><p>{group.description}</p>{profile?.role==="teacher"&&group.owner_teacher_id===user.id&&group.visibility==="invite_only"&&<><form className="community-form-row" onSubmit={event=>searchGroupPeople(event,group.id)}><input aria-label="Search people to add" value={peopleQuery} onChange={e=>setPeopleQuery(e.target.value)} placeholder="Search teachers, learners or parents…" minLength={2}/><button type="submit" className="community-small-button" disabled={busy||peopleQuery.trim().length<2}><Search size={14}/> Search</button></form><div className="community-form-row"><select aria-label="Choose group member" value={inviteFriendId} onChange={e=>setInviteFriendId(e.target.value)}><option value="">Choose a person from search results</option>{groupPeople.map(person=><option key={person.id} value={person.id}>{person.full_name} · {person.role==="teacher"?"Teacher":person.role==="parent"?"Parent":`Grade ${person.grade??"—"} learner`}</option>)}</select><button type="button" className="community-small-button" onClick={()=>void addFriendToGroup(group.id)} disabled={busy||!inviteFriendId}><UserPlus size={14}/> Add member</button></div><p className="community-muted">Search and add any registered Darasani student, teacher or parent to this invite-only group.</p></>}</div><div className="community-actions"><button className="community-small-button" onClick={()=>{setSelectedConversation(group.conversation_id);setSection("messages");}}><MessageCircle size={14}/> Open chat</button><button className="community-report-link" onClick={()=>setReportTarget({id:group.id,type:"community_group"})}>Report</button></div></article>)}
      </section>
    </div>}
    {section === "schools" && <div className="community-columns">
      <section className="community-panel"><h3>Verified school spaces</h3><p className="community-muted">Official school spaces are shown after verification by Darasani administrators.</p>
        {!schools.length&&<p className="community-muted">No verified school spaces are listed yet.</p>}
        {schools.map(school=>{
          const membership=schoolMemberships.find(item=>item.school_id===school.id);
          return <article className="community-school-card" key={school.id}><div><strong>{school.name}</strong><span><Check size={13}/> Verified school</span><p>{school.description}</p></div>
            {membership?.membership_status==="active"?<div className="community-actions"><button className="community-small-button" onClick={()=>setSelectedSchool(school.id)}>Open space</button><button className="community-small-button secondary" onClick={()=>void openSchoolChat(school.id)}><MessageCircle size={14}/> School chat</button></div>:membership?.membership_status==="pending"?<span className="community-status">Request pending</span>:<button className="community-small-button" onClick={()=>void joinSchool(school)} disabled={busy}>Request to join</button>}
          </article>;
        })}
        {selectedSchool&&currentSchool&&<div className="community-school-feed"><h3>{currentSchool.name}</h3><div className="community-subheading">Announcements and discussions</div>
          {schoolPosts.map(post=><article className="community-post" key={post.id}><span>{post.post_type==="announcement"?"Official announcement":"Discussion"} · {stamp(post.created_at)}</span><strong>{post.title}</strong><p>{post.body}</p><button className="community-report-link" onClick={()=>setReportTarget({id:post.id,type:"community_school_post",userId:post.author_id})}>Report post</button></article>)}
          {!schoolPosts.length&&<p className="community-muted">No posts yet.</p>}
          <form className="community-form" onSubmit={createSchoolPost}><h4>{isSchoolManager?"Publish an announcement":"Start a discussion"}</h4><label>Title<input required minLength={3} maxLength={180} value={postTitle} onChange={e=>setPostTitle(e.target.value)}/></label><label>Message<textarea required rows={3} maxLength={10000} value={postBody} onChange={e=>setPostBody(e.target.value)}/></label><button className="primary-button" disabled={busy}>Publish</button></form>
          {isSchoolManager&&<><form className="community-form" onSubmit={createSchoolEvent}><h4>Add a school event</h4><label>Event title<input required minLength={3} value={eventTitle} onChange={e=>setEventTitle(e.target.value)}/></label><label>Start date and time<input required type="datetime-local" value={eventStart} onChange={e=>setEventStart(e.target.value)}/></label><label>Location or venue<input value={eventLocation} onChange={e=>setEventLocation(e.target.value)} placeholder="School hall / online"/></label><button className="primary-button" disabled={busy}><CalendarDays size={15}/> Add event</button></form></>}
          <div className="community-subheading">Upcoming events</div>{schoolEvents.map(item=><article className="community-event" key={item.id}><CalendarDays size={18}/><div><strong>{item.title}</strong><span>{stamp(item.starts_at)}{item.location?" · "+item.location:""}</span></div></article>)}
          <div className="community-subheading">School groups</div>
          {groups.filter(group=>group.school_id===selectedSchool).map(group=><article className="community-group-card" key={group.id}><div><strong>{group.name}</strong><span>{group.group_type} · school members</span><p>{group.description}</p></div><button className="community-small-button" onClick={()=>{setSelectedConversation(group.conversation_id);setSection("messages");}}><MessageCircle size={14}/> Open group</button></article>)}
          {!groups.some(group=>group.school_id===selectedSchool)&&<p className="community-muted">No school groups have been created yet.</p>}
          {isSchoolManager&&<form className="community-form" onSubmit={createSchoolGroup}><h4>Create a school group</h4><label>Group name<input required minLength={3} maxLength={100} value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="e.g. Debate club"/></label><label>Group type<select value={groupType} onChange={e=>setGroupType(e.target.value)}><option value="discussion">Discussion</option><option value="revision">Revision</option><option value="club">Club</option><option value="class">Class</option></select></label><label>Description<textarea rows={2} maxLength={500} value={groupDescription} onChange={e=>setGroupDescription(e.target.value)}/></label><button className="primary-button" disabled={busy||!groupName.trim()}><Plus size={15}/> Create school group</button></form>}
          {isSchoolManager&&<><div className="community-subheading">Membership requests</div>{schoolMembers.filter(member=>member.membership_status==="pending").map(member=><article className="community-request" key={member.id}><div><strong>{member.user_id.slice(0,8)}…</strong><span>{member.school_role} · awaiting approval</span></div><button className="community-small-button" onClick={()=>void updateSchoolMember(member.id,"active")} disabled={busy}><Check size={14}/> Approve</button></article>)}{!schoolMembers.some(member=>member.membership_status==="pending")&&<p className="community-muted">No pending membership requests.</p>}</>}
        </div>}
      </section>
      <section className="community-panel"><h3>Register a school space</h3><p className="community-muted">Only authorized school representatives should submit an official school space. Darasani administrators verify each request.</p>
        <form className="community-form" onSubmit={createSchool}><label>Official school name<input required minLength={3} maxLength={180} value={schoolName} onChange={e=>setSchoolName(e.target.value)} placeholder="Full registered school name"/></label><label>School description<textarea rows={3} maxLength={1000} value={schoolDescription} onChange={e=>setSchoolDescription(e.target.value)} placeholder="Location and brief official description"/></label><button className="primary-button" disabled={busy}><School size={15}/> Submit for verification</button></form>
      </section>
    </div>}
    {section === "notifications" && <section className="community-panel"><div className="community-panel-heading"><h3>Your notifications</h3><span className="community-muted">{notifications.filter(item=>!item.read_at).length} unread</span></div>
      {!notifications.length&&<p className="community-muted">You are all caught up. Friend requests, messages and school updates will appear here.</p>}
      {notifications.map(item=><button key={item.id} className={item.read_at?"community-notification":"community-notification unread"} onClick={()=>void openNotification(item)}>
        <span className="community-notification-icon">{item.notification_type==="new_message"?<MessageCircle size={16}/>:item.notification_type.startsWith("school")?<School size={16}/>:<Bell size={16}/>}</span>
        <span className="community-notification-copy"><strong>{item.title}</strong><span>{item.body||"Open to view this update."}</span><time>{stamp(item.created_at)}</time></span>
        {!item.read_at&&<i/>}
      </button>)}
    </section>}
    {section === "safety" && <div className="community-columns">
      <section className="community-panel"><h3>Community safety</h3><p>Darasani expects respectful, age-appropriate communication. Do not share passwords, private contact details, inappropriate images or harmful content.</p><ul className="community-safety-list"><li>Report harassment, bullying, impersonation, spam or unsafe content.</li><li>Teachers and parents may message each other directly. Student conversations are limited to approved classes, linked family accounts and accepted community connections.</li><li>Keep conversations focused on learning and treat other members respectfully.</li><li>Administrators may review reports and take action under Darasani's community rules.</li></ul></section>
      <section className="community-panel"><h3>Submit a report</h3><p className="community-muted">Use the Report link beside a message, group or school post to submit a specific concern. Reports are private and visible to you and authorized moderators.</p>
        <div className="community-safety-callout"><ShieldAlert size={20}/><div><strong>Need to report a person?</strong><p>Search for the account in Friends, then use the report action when available. Do not engage with abusive messages.</p></div></div>
      </section>
      {isModerator&&<section className="community-panel"><h3>Moderator review queue</h3><p className="community-muted">Only authorized Darasani moderators can access this queue. Report status changes are audit logged.</p>
        <div className="community-subheading">Pending school registrations</div>
        {pendingSchools.map(school=><article className="community-request" key={school.id}><div><strong>{school.name}</strong><span>{school.description||"No description"} · submitted by {school.created_by.slice(0,8)}…</span></div><div className="community-actions"><button onClick={()=>void verifySchool(school.id,"verified")} disabled={busy}>Verify</button><button onClick={()=>void verifySchool(school.id,"rejected")} disabled={busy}>Reject</button></div></article>)}
        {!pendingSchools.length&&<p className="community-muted">No pending school registrations.</p>}
        <div className="community-subheading">Community reports</div>
        {moderationReports.map(report=><article className="community-request" key={report.id}><div><strong>{report.reason.replace(/_/g," ")} · {report.content_type||"account"}</strong><span>{stamp(report.created_at)} · {report.details||"No additional details"} · {report.status}</span></div><div className="community-actions"><button onClick={()=>void updateReportStatus(report.id,"reviewing")} disabled={busy||report.status==="reviewing"}>Review</button><button onClick={()=>void updateReportStatus(report.id,"resolved")} disabled={busy||report.status==="resolved"}>Resolve</button><button onClick={()=>void updateReportStatus(report.id,"dismissed")} disabled={busy||report.status==="dismissed"}>Dismiss</button></div></article>)}
        {!moderationReports.length&&<p className="community-muted">No community reports submitted.</p>}
      </section>}
    </div>}
    {reportTarget&&<div className="community-report-overlay"><form className="community-report-dialog" onSubmit={submitReport}><button type="button" className="community-report-close" onClick={()=>setReportTarget(null)} aria-label="Close"><X size={18}/></button><h3>Report this {reportTarget.type.replace("community_","").replace("_"," ")}</h3><label>Reason<select value={reportReason} onChange={e=>setReportReason(e.target.value)}><option value="harassment">Harassment or bullying</option><option value="inappropriate_content">Inappropriate content</option><option value="impersonation">Impersonation</option><option value="spam">Spam or scams</option><option value="threats">Threats or safety concern</option><option value="other">Other</option></select></label><label>Details<textarea rows={4} maxLength={2000} value={reportDetails} onChange={e=>setReportDetails(e.target.value)} placeholder="Describe what happened (optional)"/></label><button className="primary-button" disabled={busy}>Submit private report</button></form></div>}
    <p className="community-footer-note"><Lock size={13}/> Private content is protected by account membership and database access policies. Voice/video calling controls are placeholders until a calling service is configured.</p>
  </section>;
}
