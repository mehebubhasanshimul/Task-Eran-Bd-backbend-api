import { authenticateRequest } from '../../lib/supabase.js';
import { handlePreflight, sendError } from '../../lib/http.js';

// Rewarded-ad credit. The AdMob console is configured for "10 Reward" per
// completed rewarded ad, but the server credits a FIXED amount and never
// trusts any client-reported value. No server-side verification (SSV)
// callback is configured in AdMob, so the cooldowns below are the only
// abuse control — keep them.
const REWARDED_AD_BDT = 1.0;
const REWARDED_AD_POINTS = 10;
const MIN_INTERVAL_SECONDS = 45;
const MAX_PER_DAY = 20;

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');

  const auth = await authenticateRequest(req);
  if (auth.error) return sendError(res, auth.status, auth.error);

  try {
    const { user, supabase } = auth;

    // Insert the claim FIRST, then verify the limits. If two requests race,
    // both insert and both see more than one claim in the window, so both
    // are rejected and no double credit is possible. A rejected claim row
    // is deleted again right away.
    const { data: claim, error: claimErr } = await supabase
      .from('rewarded_ad_claims')
      .insert({
        user_id: user.id,
        amount_bdt: REWARDED_AD_BDT,
        reward_points: REWARDED_AD_POINTS,
      })
      .select('id')
      .single();

    if (claimErr || !claim) {
      return sendError(res, 500, claimErr?.message || 'Failed to record rewarded ad claim.');
    }

    const rejectClaim = async (status, message) => {
      await supabase.from('rewarded_ad_claims').delete().eq('id', claim.id);
      return sendError(res, status, message);
    };

    // Minimum 45 seconds between rewarded claims per user.
    const intervalStart = new Date(Date.now() - MIN_INTERVAL_SECONDS * 1000).toISOString();
    const { count: recentCount } = await supabase
      .from('rewarded_ad_claims')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('claimed_at', intervalStart);
    if ((recentCount || 0) > 1) {
      return rejectClaim(429, 'Too soon — please wait at least 45 seconds between rewarded ads.');
    }

    // Maximum 20 rewarded claims per user per day (UTC day).
    const todayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
    const { count: todayCount } = await supabase
      .from('rewarded_ad_claims')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('claimed_at', todayStart);
    if ((todayCount || 0) > MAX_PER_DAY) {
      return rejectClaim(429, 'Daily rewarded-ad limit reached (20 per day). Try again tomorrow.');
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    const newBalance = Number(profile?.balance_bdt || 0) + REWARDED_AD_BDT;
    const newPoints = Number(profile?.points || 0) + REWARDED_AD_POINTS;
    const newTodayEarned = Number(profile?.today_earned_bdt || 0) + REWARDED_AD_BDT;

    const { count: pendingTasks } = await supabase
      .from('task_completions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'PENDING');

    const { count: pendingWithdrawals } = await supabase
      .from('withdrawals')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'PENDING');

    const newPending = (pendingTasks || 0) + (pendingWithdrawals || 0);

    await supabase
      .from('profiles')
      .update({
        balance_bdt: newBalance,
        points: newPoints,
        today_earned_bdt: newTodayEarned,
      })
      .eq('id', user.id);

    return res.status(200).json({
      success: true,
      rewardBdt: REWARDED_AD_BDT,
      rewardPoints: REWARDED_AD_POINTS,
      message: `Rewarded ad verified! +${REWARDED_AD_BDT.toFixed(2)} BDT & +${REWARDED_AD_POINTS} PTS credited.`,
      stats: {
        balanceBdt: newBalance,
        points: newPoints,
        completedCount: Number(profile?.completed_tasks || 0),
        pendingCount: newPending,
        todayEarnedBdt: newTodayEarned,
        totalWithdrawnBdt: Number(profile?.total_withdrawn_bdt || 0),
      },
    });
  } catch (err) {
    console.error('[ads/reward]', err);
    return sendError(res, 500, err.message || 'Failed to credit rewarded ad.');
  }
}
