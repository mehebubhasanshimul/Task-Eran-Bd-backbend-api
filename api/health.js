import { handlePreflight } from '../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  return res.status(200).json({
    ok: true,
    service: 'TASK EARNING BD API',
    poweredBy: 'CYBER TEAM HELP',
    developer: 'MEHEBUB HASAN SHIMUL',
    timestamp: new Date().toISOString(),
  });
}
