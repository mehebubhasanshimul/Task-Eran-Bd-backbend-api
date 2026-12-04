import { authenticateRequest } from '../../lib/supabase.js';
import { handlePreflight, sendError } from '../../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');

  const auth = await authenticateRequest(req);
  if (auth.error) return sendError(res, auth.status, auth.error);

  try {
    const { taskId, completionId } = req.body || {};
    if (!taskId || !completionId) {
      return sendError(res, 400, 'taskId and completionId are required.');
    }

    const { user, supabase } = auth;

    const { data: completion, error: compErr } = await supabase
      .from('task_completions')
      .select('*, tasks(*)')
      .eq('id', completionId)
      .eq('user_id', user.id)
      .eq('task_id', taskId)
      .single();

    if (compErr || !completion) {
      return sendError(res, 404, 'Pending task session not found.');
    }

    if (completion.status === 'COMPLETED') {
      return sendError(res, 409, 'This task reward has already been claimed.');
    }

    const task = completion.tasks;
    const requiredSec = Number(task.duration_seconds || 10);
    const elapsedSec = (Date.now() - new Date(completion.started_at).getTime()) / 1000;

    if (elapsedSec + 1.5 < requiredSec) {
      const waitSec = Math.ceil(requiredSec - elapsedSec);
      return sendError(res, 400, `Verification incomplete. Wait ${waitSec}s more before claiming.`);
    }

    const completedAt = new Date().toISOString();
    const { error: updateCompErr } = await supabase
      .from('task_completions')
      .update({
        status: 'COMPLETED',
        completed_at: completedAt,
        reward_bdt_awarded: task.reward_bdt,
        reward_points_awarded: task.reward_points,
      })
      .eq('id', completionId)
      .eq('status', 'PENDING');

    if (updateCompErr) {
      return sendError(res, 500, updateCompErr.message || 'Failed to mark task complete.');
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    const newBalance = Number(profile?.balance_bdt || 0) + Number(task.reward_bdt);
    const newPoints = Number(profile?.points || 0) + Number(task.reward_points);
    const newCompleted = Number(profile?.completed_tasks || 0) + 1;
    const newTodayEarned = Number(profile?.today_earned_bdt || 0) + Number(task.reward_bdt);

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
        completed_tasks: newCompleted,
        pending_tasks: pendingTasks || 0,
        today_earned_bdt: newTodayEarned,
      })
      .eq('id', user.id);

    return res.status(200).json({
      success: true,
      rewardBdt: Number(task.reward_bdt),
      rewardPoints: Number(task.reward_points),
      message: `Verified! +${Number(task.reward_bdt).toFixed(2)} BDT & +${task.reward_points} PTS credited.`,
      stats: {
        balanceBdt: newBalance,
        points: newPoints,
        completedCount: newCompleted,
        pendingCount: newPending,
        todayEarnedBdt: newTodayEarned,
        totalWithdrawnBdt: Number(profile?.total_withdrawn_bdt || 0),
      },
    });
  } catch (err) {
    console.error('[tasks/complete]', err);
    return sendError(res, 500, err.message || 'Failed to verify and complete task.');
  }
}
