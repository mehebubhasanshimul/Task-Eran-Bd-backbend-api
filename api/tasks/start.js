import { authenticateRequest } from '../../lib/supabase.js';
import { handlePreflight, sendError } from '../../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');

  const auth = await authenticateRequest(req);
  if (auth.error) return sendError(res, auth.status, auth.error);

  try {
    const { taskId } = req.body || {};
    if (!taskId) return sendError(res, 400, 'taskId is required.');

    const { user, supabase } = auth;

    const { data: task, error: taskErr } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .eq('is_active', true)
      .single();

    if (taskErr || !task) {
      return sendError(res, 404, 'Task mission not found or inactive.');
    }

    const { data: existingPending } = await supabase
      .from('task_completions')
      .select('id, started_at')
      .eq('user_id', user.id)
      .eq('task_id', taskId)
      .eq('status', 'PENDING')
      .maybeSingle();

    if (existingPending) {
      return res.status(200).json({
        success: true,
        completionId: existingPending.id,
        startedAt: existingPending.started_at,
        durationSeconds: Number(task.duration_seconds),
      });
    }

    const { data: recentCompleted } = await supabase
      .from('task_completions')
      .select('completed_at')
      .eq('user_id', user.id)
      .eq('task_id', taskId)
      .eq('status', 'COMPLETED')
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentCompleted?.completed_at) {
      const elapsed = Date.now() - new Date(recentCompleted.completed_at).getTime();
      const cooldownMs = Number(task.cooldown_minutes || 60) * 60 * 1000;
      if (elapsed < cooldownMs) {
        const minsLeft = Math.ceil((cooldownMs - elapsed) / 60000);
        return sendError(res, 429, `Mission on cooldown. Try again in ${minsLeft} min.`);
      }
    }

    const startedAt = new Date().toISOString();
    const { data: completion, error: insertErr } = await supabase
      .from('task_completions')
      .insert({
        user_id: user.id,
        task_id: taskId,
        status: 'PENDING',
        started_at: startedAt,
      })
      .select('id, started_at')
      .single();

    if (insertErr) {
      return sendError(res, 500, insertErr.message || 'Could not initiate task.');
    }

    const { count: pendingTasks } = await supabase
      .from('task_completions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'PENDING');

    await supabase
      .from('profiles')
      .update({ pending_tasks: pendingTasks || 1 })
      .eq('id', user.id);

    return res.status(200).json({
      success: true,
      completionId: completion.id,
      startedAt: completion.started_at,
      durationSeconds: Number(task.duration_seconds),
      pendingCount: pendingTasks || 1,
    });
  } catch (err) {
    console.error('[tasks/start]', err);
    return sendError(res, 500, err.message || 'Failed to start task.');
  }
}
