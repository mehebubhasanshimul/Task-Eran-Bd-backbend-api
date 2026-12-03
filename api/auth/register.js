import { method, readJson, json } from "../_lib/http.js";
import { supabaseAuth } from "../_lib/supabase-auth.js";

export default async function handler(req, res) {
  if (!method(req, res, ["POST"])) return;
  try {
    const b = await readJson(req);
    const email = typeof b.email === "string" ? b.email.trim() : "";
    const password = typeof b.password === "string" ? b.password : "";
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8)
      return json(res, 400, { error: "Valid email and password (at least 8 characters) are required" });
    return await supabaseAuth(req, res, "signup", {
      email, password, data: { display_name: typeof b.display_name === "string" ? b.display_name.slice(0, 80) : "" }
    });
  } catch { return json(res, 400, { error: "Invalid request" }); }
}
