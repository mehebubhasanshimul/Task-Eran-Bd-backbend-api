import { getSupabaseAdmin, getSupabaseAnon } from '../../lib/supabase.js';
import { extractClientIp, sendLoginDeviceAlert } from '../../lib/telegram.js';
import { handlePreflight, sendError } from '../../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');

  try {
    const { email, password, deviceInfo = {} } = req.body || {};

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return sendError(res, 400, 'Valid email address is required.');
    }
    if (!password || typeof password !== 'string') {
      return sendError(res, 400, 'Password is required.');
    }

    const cleanEmail = email.trim().toLowerCase();
    const supabaseAnon = getSupabaseAnon();
    const supabaseAdmin = getSupabaseAdmin();

    const { data: authData, error: authError } = await supabaseAnon.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (authError || !authData?.session || !authData?.user) {
      return sendError(res, 401, authError?.message || 'Invalid email or password.');
    }

    const userId = authData.user.id;
    let { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (!profile) {
      const fullName = authData.user.user_metadata?.full_name || cleanEmail.split('@')[0];
      const { data: inserted } = await supabaseAdmin
        .from('profiles')
        .upsert({
          id: userId,
          email: cleanEmail,
          full_name: fullName,
          phone: authData.user.user_metadata?.phone || null,
          balance_bdt: 0,
          points: 0,
          completed_tasks: 0,
          pending_tasks: 0,
          total_withdrawn_bdt: 0,
          role: 'OPERATOR',
        })
        .select('*')
        .single();
      profile = inserted;
    }

    const ipAddress = extractClientIp(req);
    const timestamp = new Date().toISOString();

    await supabaseAdmin.from('login_sessions').insert({
      user_id: userId,
      email: cleanEmail,
      device_model: String(deviceInfo.model || 'Unknown'),
      device_brand: String(deviceInfo.brand || 'Unknown'),
      manufacturer: String(deviceInfo.manufacturer || 'Unknown'),
      android_version: String(deviceInfo.androidVersion || 'Unknown'),
      app_version: String(deviceInfo.appVersion || 'Unknown'),
      network_type: String(deviceInfo.networkType || 'Unknown'),
      ip_address: ipAddress,
    });

    const alertResult = await sendLoginDeviceAlert({
      eventType: 'USER LOGIN',
      email: cleanEmail,
      userId,
      fullName: profile?.full_name || 'Operator',
      deviceInfo,
      ipAddress,
      timestamp,
    });

    return res.status(200).json({
      success: true,
      accessToken: authData.session.access_token,
      refreshToken: authData.session.refresh_token,
      deviceAlertSent: alertResult.sent,
      user: {
        id: userId,
        email: cleanEmail,
        fullName: profile?.full_name || 'Operator',
        phone: profile?.phone || '',
        role: profile?.role || 'OPERATOR',
      },
      stats: {
        balanceBdt: Number(profile?.balance_bdt || 0),
        points: Number(profile?.points || 0),
        completedCount: Number(profile?.completed_tasks || 0),
        pendingCount: Number(profile?.pending_tasks || 0),
        todayEarnedBdt: Number(profile?.today_earned_bdt || 0),
        totalWithdrawnBdt: Number(profile?.total_withdrawn_bdt || 0),
      },
    });
  } catch (err) {
    console.error('[login]', err);
    return sendError(res, 500, err.message || 'Authentication failed.');
  }
}
