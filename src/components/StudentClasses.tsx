import { useEffect, useState, type FormEvent } from "react";
import { Users, Plus, BookOpen } from "lucide-react";
import { supabase } from "../lib/supabase";

type Props={studentId:string};
type Membership={id:string;status:string;class_groups:{id:string;name:string;grade:number|null;description:string|null;class_code:string}|null};

export default function StudentClasses({studentId}:Props){
 const [code,setCode]=useState("");
 const [classes,setClasses]=useState<Membership[]>([]);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const load=async()=>{
  if(!supabase)return;
  setLoading(true);
  const {data,error}=await supabase.from("class_group_members")
   .select("id,status,class_groups(id,name,grade,description,class_code)")
   .eq("student_id",studentId).order("joined_at",{ascending:false});
  if(error)setError(error.message);else setClasses((data??[]) as unknown as Membership[]);
  setLoading(false);
 };
 useEffect(()=>{void load();},[studentId]);
 const join=async(e:FormEvent)=>{
  e.preventDefault();if(!supabase||busy)return;
  setBusy(true);setError("");setNotice("");
  const {data,error}=await supabase.rpc("join_class_by_code",{p_class_code:code.trim().toUpperCase()});
  if(error)setError(error.message);
  else{setNotice("You have joined the class successfully.");setCode("");await load();}
  setBusy(false);
 };
 return <section className="student-classes">
  <div className="page-intro"><span className="eyebrow">YOUR CLASSROOMS</span><h2>My classes</h2><p>Join a class using the code shared by your teacher and keep your learning organised.</p></div>
  <form className="student-join-form" onSubmit={join}><label>Class code<input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength={8} minLength={8} required placeholder="e.g. A1B2C3D4"/></label><button className="primary-button" disabled={busy||code.trim().length!==8}><Plus size={16}/>{busy?"Joining…":"Join class"}</button></form>
  {error&&<p className="teacher-alert error" role="alert">{error}</p>}{notice&&<p className="teacher-alert success" role="status">{notice}</p>}
  <div className="student-class-list"><h3><Users size={19}/> Joined classes</h3>
   {loading?<p className="teacher-muted">Loading your classes…</p>:classes.length===0?<div className="access-card"><div className="empty-icon"><BookOpen size={28}/></div><h3>No classes joined yet</h3><p>Ask your teacher for a class code, then enter it above.</p></div>:classes.map(m=>m.class_groups&&<article key={m.id}><div><span>GRADE {m.class_groups.grade??"—"}</span><h4>{m.class_groups.name}</h4><p>{m.class_groups.description||"Your teacher's classroom"}</p></div><strong>{m.status==="approved"?"Joined":"Pending"}</strong></article>)}
  </div>
 </section>;
}
