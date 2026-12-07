import { randomBytes } from 'node:crypto';
import { getSupabaseAdmin, getSupabaseAnon } from '../../lib/supabase.js';
import { extractClientIp, sendLoginDeviceAlert } from '../../lib/telegram.js';
import { handlePreflight, sendError } from '../../lib/http.js';

// Google sign-in: the app sends the Google ID token it got from Credential
// Manager (serverClientId = the Web OAuth client ID). The backend verifies
// the token with Google and issues the app's own Supabase session — the same
// AuthResponse shape as POST /api/auth/login. The client secret is never
// used or needed for this flow.
const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';

function makeTempPassword() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  const bytes = randomBytes(48);
  let out = '';
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

async function verifyGoogleIdToken(idToken) {
  const expectedAudience = process.env.GOOGLE_WEB_CLIENT_ID;
  if (!expectedAudience) {
    throw new Error('Server misconfiguration: GOOGLE_WEB_CLIENT_ID is not set.');
  }
  const url = `${GOOGLE_TOKENINFO_URL}?id_token=${encodeURIComponent(idToken)}`;
  const res = await fetch(url);
  if (!res.ok) return { error: 'Google token verification failed.' };
  const info = await res.json();
  // Fail closed on any mismatch.
  if (info.aud !== expectedAudience) return { error: 'Google token audience mismatch.' };
  if (info.iss !== 'https://accounts.google.com' && info.iss !== 'accounts.google.com') {
    return { error: 'Google token issuer mismatch.' };
  }
  if (!info.exp || Number(info.exp) * 1000 <= Date.now()) {
    return { error: 'Google token has expired.' };
  }
  if (!info.email || typeof info.email !== 'string') {
    return { error: 'Google token has no email.' };
  }
  if (String(info.email_verified) !== 'true') {
    return { error: 'Google email is not verified.' };
  }
  return {
    email: info.email.trim().toLowerCase(),
    fullName: (info.name || info.given_name || info.email.split('@')[0]).trim().slice(0, 80),
    googleSub: info.sub,
  };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');

  try {
    const { idToken, deviceInfo = {} } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      return sendError(res, 400, 'Google ID token is required.');
    }

    let verified;
    try {
      verified = await verifyGoogleIdToken(idToken);
    } catch (err) {
      console.error('[auth/google] token verification error', err);
      return sendError(res, 500, err.message || 'Google token verification failed.');
    }
    if (verified.error) return sendError(res, 401, verified.error);

    const { email: cleanEmail, fullName: cleanName } = verified;
    const supabaseAdmin = getSupabaseAdmin();
    const supabaseAnon = getSupabaseAnon();

    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('email', cleanEmail)
      .single();

    let session = null;
    let userId = existingProfile?.id || null;

    if (!existingProfile) {
      // New Google user: create the Auth user with a random server-only
      // password (never shown to anyone), then sign in with it — the same
      // pattern register.js already uses.
      const tempPassword = makeTempPassword();
      const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: cleanEmail,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { full_name: cleanName, provider: 'google' },
      });

      if (createError) {
        if (/already registered|already exists/i.test(createError.message || '')) {
          // Auth user exists but has no profile row — fall through to the
          // magic-link session path below.
          userId = null;
        } else {
          return sendError(res, 400, createError.message || 'Google account creation failed.');
        }
      } else {
        userId = created.user.id;
        const { error: profileError } = await supabaseAdmin.from('profiles').upsert({
          id: userId,
          email: cleanEmail,
          full_name: cleanName,
          phone: null,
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
          password: tempPassword,
        });
        if (signInError || !signInData?.session) {
          return sendError(res, 500, signInError?.message || 'Unable to establish session.');
        }
        session = signInData.session;
      }
    }

    if (!session) {
      // Existing user (or auth-user-without-profile): issue a session via a
      // magic-link token verified server-side. No password is ever needed.
      const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email: cleanEmail,
      });
      const hashedToken = linkData?.properties?.hashed_token;
      if (linkError || !hashedToken) {
        return sendError(res, 500, linkError?.message || 'Unable to establish Google session.');
      }
      const { data: otpData, error: otpError } = await supabaseAnon.auth.verifyOtp({
        token_hash: hashedToken,
        type: 'magiclink',
      });
      if (otpError || !otpData?.session || !otpData?.user) {
        return sendError(res, 500, otpError?.message || 'Unable to establish Google session.');
      }
      session = otpData.session;
      userId = otpData.user.id;
      // Make sure a profile row exists for this user. NEVER upsert zeros
      // over an existing profile — that would wipe their balance/points.
      // Only insert when no profile row was found for this email.
      if (!existingProfile) {
        await supabaseAdmin.from('profiles').upsert(
          {
            id: userId,
            email: cleanEmail,
            full_name: cleanName,
            phone: null,
            balance_bdt: 0,
            points: 0,
            completed_tasks: 0,
            pending_tasks: 0,
            total_withdrawn_bdt: 0,
            role: 'OPERATOR',
          },
          { onConflict: 'id', ignoreDuplicates: true },
        );
      }
    }

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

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
      eventType: 'GOOGLE LOGIN',
      email: cleanEmail,
      userId,
      fullName: profile?.full_name || cleanName,
      deviceInfo,
      ipAddress,
      timestamp,
    });

    return res.status(200).json({
      success: true,
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      deviceAlertSent: alertResult.sent,
      user: {
        id: userId,
        email: cleanEmail,
        fullName: profile?.full_name || cleanName,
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
    console.error('[auth/google]', err);
    return sendError(res, 500, err.message || 'Google authentication failed.');
  }
}
