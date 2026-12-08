import { useCallback, useEffect, useState } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { supabase } from "./lib/supabase";

type Request = { id: string; parent_name: string; requested_at: string };

export default function StudentParentRequests() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("get_student_parent_requests");
    if (loadError) setError(loadError.message);
    else setRequests((data ?? []) as Request[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const review = async (id: string, approve: boolean) => {
    if (!supabase) return;
    if (approve && !window.confirm("Only approve this request if you recognise and trust this parent or guardian. Approve access to your learning reports?")) return;
    setBusyId(id); setError("");
    const { error: reviewError } = await supabase.rpc("review_parent_link_request", { p_request_id: id, p_approve: approve });
    setBusyId("");
    if (reviewError) setError(reviewError.message);
    else await load();
  };

  if (!requests.length && !error) return null;
  return <section className="student-parent-requests">
    <div><ShieldCheck size={20}/><div><strong>Parent connection requests</strong><span>Only approve a request if you recognise and trust the parent or guardian.</span></div></div>
    {error && <p role="alert">{error}</p>}
    {requests.map(request => <article key={request.id}><div><strong>{request.parent_name}</strong><span>Requested {new Date(request.requested_at).toLocaleDateString()}</span></div><button aria-label="Reject request" disabled={busyId === request.id} onClick={() => void review(request.id, false)}><X size={17}/></button><button aria-label="Approve request" disabled={busyId === request.id} onClick={() => void review(request.id, true)}><Check size={17}/></button></article>)}
  </section>;
}
