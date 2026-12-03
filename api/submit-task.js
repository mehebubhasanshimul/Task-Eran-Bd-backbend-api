import { requireUser } from "./_lib/auth.js";
import { json, method, readJson } from "./_lib/http.js";
export default async function handler(req, res) {
  if (!method(req, res, ["POST"])) return;
  try {
    const { db, user } = await requireUser(req);
    const b = await readJson(req);
    const taskId = typeof b.task_id === "string" ? b.task_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(taskId)) return json(res, 400, { error: "Valid task_id required" });
    const { data: task, error: te } = await db.from("tasks").select("id")
      .eq("id", taskId).eq("is_active", true).maybeSingle();
    if (te) throw te;
    if (!task) return json(res, 404, { error: "Task not found" });
    const { data, error } = await db.from("task_submissions")
      .insert({ user_id: user.id, task_id: taskId, status: "pending" })
      .select("id,task_id,status,created_at").single();
    if (error?.code === "23505") return json(res, 409, { error: "Already submitted" });
    if (error) throw error;
    return json(res, 201, { submission: data, message: "Pending review; no reward credited." });
  } catch (e) { return json(res, e.status || 500, { error: e.status ? e.message : "Submission failed" }); }
}
