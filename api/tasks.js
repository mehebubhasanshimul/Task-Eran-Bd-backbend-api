import { adminDb } from "./_lib/auth.js";
import { json, method } from "./_lib/http.js";
export default async function handler(req, res) {
  if (!method(req, res, ["GET"])) return;
  try {
    const { data, error } = await adminDb().from("tasks")
      .select("id,title,description,reward_points,created_at")
      .eq("is_active", true).order("created_at", { ascending: false });
    if (error) throw error;
    return json(res, 200, { tasks: data || [] });
  } catch { return json(res, 500, { error: "Could not load tasks" }); }
}
