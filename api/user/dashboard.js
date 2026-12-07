import { authenticateRequest } from '../../lib/supabase.js';
import { handlePreflight, sendError } from '../../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') return sendError(res, 405, 'Method not allowed');

  const auth = await authenticateRequest(req);
  if (auth.error) return sendError(res, auth.status, auth.error);

  try {
    const { user, supabase } = auth;

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return sendError(res, 404, 'User profile not found in Supabase.');
    }

    const { count: pendingWithdrawals } = await supabase
      .from('withdrawals')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'PENDING');

    const { count: pendingTasks } = await supabase
      .from('task_completions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'PENDING');

    const { count: completedTasks } = await supabase
      .from('task_completions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'COMPLETED');

    return res.status(200).json({
      success: true,
      user: {
        id: profile.id,
        email: profile.email || user.email || '',
        fullName: profile.full_name,
        phone: profile.phone || '',
        role: profile.role || 'OPERATOR',
      },
      stats: {
        balanceBdt: Number(profile.balance_bdt || 0),
        points: Number(profile.points || 0),
        completedCount: Math.max(Number(profile.completed_tasks || 0), completedTasks || 0),
        pendingCount: (pendingTasks || 0) + (pendingWithdrawals || 0),
        todayEarnedBdt: Number(profile.today_earned_bdt || 0),
        totalWithdrawnBdt: Number(profile.total_withdrawn_bdt || 0),
      },
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[dashboard]', err);
    return sendError(res, 500, err.message || 'Failed to load dashboard.');
  }
}
