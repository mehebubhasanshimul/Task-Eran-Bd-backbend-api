import { json, method } from "./_lib/http.js";

export default function handler(req, res) {
  if (!method(req, res, ["GET"])) return;
  return json(res, 200, {
    ok: true,
    service: "TASK EARNING BD",
    mode: "live"
  });
}
