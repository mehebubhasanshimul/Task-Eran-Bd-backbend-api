import { json } from "./http.js";

export async function supabaseAuth(req, res, endpoint, body) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json(res, 500, { error: "Supabase Auth is not configured" });
  const response = await fetch(`${url}/auth/v1/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": key },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.msg || data.message || data.error_description || data.error || "Authentication failed";
    return json(res, response.status, { error: message });
  }
  return json(res, 200, {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_in: data.expires_in,
    token_type: data.token_type,
    user: data.user
  });
}
