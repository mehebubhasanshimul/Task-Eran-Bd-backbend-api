import { requireAdmin } from "./_lib/auth.js";
import { json, readJson } from "./_lib/http.js";
export default async function handler(req, res) {
  try {
    const { db } = await requireAdmin(req);
    if (req.method === "GET") {
      const { data, error } = await db.from("task_submissions")
        .select("id,user_id,task_id,status,created_at,tasks(title,reward_points)")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return json(res, 200, { submissions: data || [] });
    }
    if (req.method === "PATCH") {
      const b = await readJson(req);
      if (typeof b.id !== "string" || !["approved", "rejected"].includes(b.status))
        return json(res, 400, { error: "Valid id and status required" });
      const { data, error } = await db.from("task_submissions")
        .update({ status: b.status, reviewed_at: new Date().toISOString() })
        .eq("id", b.id).eq("status", "pending")
        .select("id,user_id,task_id,status,reviewed_at").maybeSingle();
      if (error) throw error;
      if (!data) return json(res, 404, { error: "Pending submission not found" });
      return json(res, 200, { submission: data });
    }
    res.setHeader("Allow", "GET, PATCH");
    return json(res, 405, { error: "Method not allowed" });
  } catch (e) { return json(res, e.status || 500, { error: e.status ? e.message : "Admin request failed" }); }
}
