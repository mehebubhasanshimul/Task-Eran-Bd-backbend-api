import { method, readJson, json } from "../_lib/http.js";
import { supabaseAuth } from "../_lib/supabase-auth.js";

export default async function handler(req, res) {
  if (!method(req, res, ["POST"])) return;
  try {
    const b = await readJson(req);
    const email = typeof b.email === "string" ? b.email.trim() : "";
    const password = typeof b.password === "string" ? b.password : "";
    if (!email || !password) return json(res, 400, { error: "Email and password are required" });
    return await supabaseAuth(req, res, "token?grant_type=password", { email, password });
  } catch { return json(res, 400, { error: "Invalid request" }); }
}
