import { getSupabaseAdmin, getSupabaseAnon } from '../../lib/supabase.js';
import { extractClientIp, sendLoginDeviceAlert } from '../../lib/telegram.js';
import { handlePreflight, isValidBdWallet, sendError } from '../../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');

  try {
    const { email, password, fullName, phone, deviceInfo = {} } = req.body || {};

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return sendError(res, 400, 'Please enter a valid email address.');
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return sendError(res, 400, 'Password must be at least 6 characters.');
    }
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return sendError(res, 400, 'Please enter your full name.');
    }
    if (phone && !isValidBdWallet(phone)) {
      return sendError(res, 400, 'Phone number must be a valid BD number (01XXXXXXXXX).');
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    const cleanPhone = phone ? phone.trim() : null;

    const supabaseAdmin = getSupabaseAdmin();
    const supabaseAnon = getSupabaseAnon();

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: cleanName, phone: cleanPhone },
    });

    if (createError) {
      return sendError(res, 400, createError.message || 'Registration failed.');
    }

    const userId = created.user.id;

    const { error: profileError } = await supabaseAdmin.from('profiles').upsert({
      id: userId,
      email: cleanEmail,
      full_name: cleanName,
      phone: cleanPhone,
      balance_bdt: 0,
      points: 0,
      completed_tasks: 0,
      pending_tasks: 0,
      total_withdrawn_bdt: 0,
      role: 'OPERATOR',
    });

    if (profileError) {
      return sendError(res, 500, 'Account created but profile initialization failed.');
    }

    const { data: signInData, error: signInError } = await supabaseAnon.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (signInError || !signInData?.session) {
      return sendError(res, 500, signInError?.message || 'Unable to establish session.');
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

    await sendLoginDeviceAlert({
      eventType: 'NEW REGISTRATION',
      email: cleanEmail,
      userId,
      fullName: cleanName,
      deviceInfo,
      ipAddress,
      timestamp,
    });

    return res.status(201).json({
      success: true,
      accessToken: signInData.session.access_token,
      refreshToken: signInData.session.refresh_token,
      user: {
        id: userId,
        email: cleanEmail,
        fullName: cleanName,
        phone: cleanPhone || '',
        role: 'OPERATOR',
      },
      stats: {
        balanceBdt: 0.0,
        points: 0,
        completedCount: 0,
        pendingCount: 0,
        todayEarnedBdt: 0.0,
        totalWithdrawnBdt: 0.0,
      },
    });
  } catch (err) {
    console.error('[register]', err);
    return sendError(res, 500, err.message || 'Internal registration error.');
  }
}
