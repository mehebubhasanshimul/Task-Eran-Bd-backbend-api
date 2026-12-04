import { method, readJson, json } from "../_lib/http.js";
import { supabaseAuth } from "../_lib/supabase-auth.js";

export default async function handler(req, res) {
  if (!method(req, res, ["POST"])) return;
  try {
    const b = await readJson(req);
    const email = typeof b.email === "string" ? b.email.trim() : "";
    const password = typeof b.password === "string" ? b.password : "";
    const rawName = typeof b.fullName === "string" ? b.fullName : (typeof b.display_name === "string" ? b.display_name : "");
    const fullName = rawName.trim().slice(0, 80) || email.split("@")[0];
    const phone = typeof b.phone === "string" ? b.phone.trim().slice(0, 20) : "";

    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8)
      return json(res, 400, { error: "Valid email and password (at least 8 characters) are required" });

    return await supabaseAuth(req, res, "signup", {
      email,
      password,
      data: {
        full_name: fullName,
        display_name: fullName,
        phone
      }
    });
  } catch {
    return json(res, 400, { error: "Invalid request" });
  }
}
