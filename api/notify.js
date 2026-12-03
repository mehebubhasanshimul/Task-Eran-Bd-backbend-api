import { requireUser } from "./_lib/auth.js";
import { json, method, readJson } from "./_lib/http.js";
const EVENTS = { registration: "New account registered", login: "User login", task_submission: "Task submitted" };
export default async function handler(req, res) {
  if (!method(req, res, ["POST"])) return;
  try {
    const { user } = await requireUser(req);
    const b = await readJson(req);
    if (!Object.hasOwn(EVENTS, b.event)) return json(res, 400, { error: "Unsupported event" });
    const token = process.env.TELEGRAM_BOT_TOKEN, chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) return json(res, 503, { error: "Telegram is not configured" });
    const message = ["TASK EARNING BD ADMIN ALERT", EVENTS[b.event], `User ID: ${user.id}`, "Mode: Sandbox"].join("\n");
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: message })
    });
    if (!r.ok) return json(res, 502, { error: "Telegram delivery failed" });
    return json(res, 200, { ok: true });
  } catch (e) { return json(res, e.status || 500, { error: e.status ? e.message : "Notification failed" }); }
}
