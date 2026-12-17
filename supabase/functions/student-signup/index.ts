import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Student registration service is not configured.");

    const body = await req.json();
    const username = String(body.username ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const fullName = String(body.full_name ?? "").trim();
    const grade = Number(body.grade);

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return json({ error: "Use 3–30 letters, numbers, dots, underscores or hyphens for your username." }, 400);
    if (password.length < 6 || password.length > 128) return json({ error: "Your password must be between 6 and 128 characters." }, 400);
    if (!fullName || fullName.length > 120) return json({ error: "Enter your full name (up to 120 characters)." }, 400);
    if (![6, 7, 8, 9].includes(grade)) return json({ error: "Choose a valid grade from 6 to 9." }, 400);

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: existing, error: lookupError } = await admin.from("profiles")
      .select("id").eq("username", username).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return json({ error: "That username is already in use. Choose another username." }, 409);

    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || "unknown";
    const ipHash = await sha256(ip);
    const usernameHash = await sha256(username);
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { error: cleanupError } = await admin.from("student_signup_attempts").delete().lt("created_at", cutoff);
    if (cleanupError) throw cleanupError;

    const [ipAttempts, usernameAttempts] = await Promise.all([
      admin.from("student_signup_attempts").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", cutoff),
      admin.from("student_signup_attempts").select("id", { count: "exact", head: true }).eq("username_hash", usernameHash).gte("created_at", cutoff)
    ]);
    if (ipAttempts.error) throw ipAttempts.error;
    if (usernameAttempts.error) throw usernameAttempts.error;
    if ((ipAttempts.count ?? 0) >= 10) return json({ error: "Too many registrations from this connection. Please try again tomorrow." }, 429);
    if ((usernameAttempts.count ?? 0) >= 5) return json({ error: "Too many attempts for this username. Please try again later." }, 429);

    const { error: rateLimitError } = await admin.from("student_signup_attempts").insert({ ip_hash: ipHash, username_hash: usernameHash });
    if (rateLimitError) throw rateLimitError;

    const syntheticEmail = username + "@students.darasani.invalid";
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: syntheticEmail,
      password,
      email_confirm: true,
      user_metadata: { account_type: "student", username, grade, full_name: fullName }
    });
    if (createError) {
      if (/already.*registered|already.*exists/i.test(createError.message)) {
        return json({ error: "That username is already registered. Sign in or choose another username." }, 409);
      }
      throw createError;
    }
    return json({ success: true, user_id: created.user.id });
  } catch (error) {
    console.error("Student signup error:", error);
    return json({ error: error instanceof Error ? error.message : "Student registration failed. Please try again." }, 500);
  }
});
