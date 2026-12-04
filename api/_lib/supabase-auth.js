import { json } from "./http.js";

async function notifyTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML"
      })
    });
  } catch {
    // টেলিগ্রাম নোটিফিকেশন ব্যর্থ হলেও অথেনটিকেশন আটকাবে না
  }
}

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

  const rawUser = data.user || {};
  const meta = rawUser.user_metadata || {};
  const email = rawUser.email || (typeof body?.email === "string" ? body.email.trim() : "");
  const fullName =
    meta.full_name ||
    meta.display_name ||
    (email ? email.split("@")[0] : "Operator");

  const formattedUser = {
    ...rawUser,
    fullName,
    phone: meta.phone || ""
  };

  const eventLabel = endpoint.includes("signup") ? "New Operator Registered" : "Operator Authenticated";
  await notifyTelegram(
    `<b>${eventLabel}</b>\n` +
    `<b>Name:</b> ${fullName}\n` +
    `<b>Email:</b> ${email || "N/A"}\n` +
    `<b>Phone:</b> ${meta.phone || "N/A"}`
  );

  return json(res, 200, {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_in: data.expires_in,
    token_type: data.token_type,
    user: formattedUser
  });
}
