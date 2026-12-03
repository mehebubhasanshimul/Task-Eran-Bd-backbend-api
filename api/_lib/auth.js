import { createClient } from "@supabase/supabase-js";

export function adminDb() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing server Supabase environment variables");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

export async function requireUser(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) { const e = new Error("Missing access token"); e.status = 401; throw e; }
  const db = adminDb();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) { const e = new Error("Invalid or expired access token"); e.status = 401; throw e; }
  return { db, user: data.user };
}

export async function requireAdmin(req) {
  const auth = await requireUser(req);
  const { data, error } = await auth.db.from("profiles").select("role")
    .eq("id", auth.user.id).maybeSingle();
  if (error) throw new Error("Could not verify admin role");
  if (data?.role !== "admin") { const e = new Error("Admin access required"); e.status = 403; throw e; }
  return auth;
}
