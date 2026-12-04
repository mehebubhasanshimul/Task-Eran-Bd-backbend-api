import { authenticateRequest } from '../../lib/supabase.js';
import { extractClientIp, sendLoginDeviceAlert } from '../../lib/telegram.js';
import { handlePreflight, sendError } from '../../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');

  const auth = await authenticateRequest(req);
  if (auth.error) return sendError(res, auth.status, auth.error);

  try {
    const { deviceInfo = {} } = req.body || {};
    const { user, supabase } = auth;
    const ipAddress = extractClientIp(req);
    const timestamp = new Date().toISOString();

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('id', user.id)
      .single();

    await supabase.from('login_sessions').insert({
      user_id: user.id,
      email: user.email,
      device_model: String(deviceInfo.model || 'Unknown'),
      device_brand: String(deviceInfo.brand || 'Unknown'),
      manufacturer: String(deviceInfo.manufacturer || 'Unknown'),
      android_version: String(deviceInfo.androidVersion || 'Unknown'),
      app_version: String(deviceInfo.appVersion || 'Unknown'),
      network_type: String(deviceInfo.networkType || 'Unknown'),
      ip_address: ipAddress,
    });

    const alertResult = await sendLoginDeviceAlert({
      eventType: 'SESSION VERIFIED',
      email: user.email,
      userId: user.id,
      fullName: profile?.full_name || user.user_metadata?.full_name || 'Operator',
      deviceInfo,
      ipAddress,
      timestamp,
    });

    return res.status(200).json({
      success: true,
      alertSent: alertResult.sent,
      ipAddress,
      timestamp,
    });
  } catch (err) {
    console.error('[device-alert]', err);
    return sendError(res, 500, err.message || 'Failed to record device alert.');
  }
}
