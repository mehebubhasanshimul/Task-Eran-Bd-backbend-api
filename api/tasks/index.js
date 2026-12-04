import { authenticateRequest } from '../../lib/supabase.js';
import { handlePreflight, sendError } from '../../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') return sendError(res, 405, 'Method not allowed');

  const auth = await authenticateRequest(req);
  if (auth.error) return sendError(res, auth.status, auth.error);

  try {
    const { user, supabase } = auth;

    const { data: tasks, error: tasksError } = await supabase
      .from('tasks')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (tasksError) {
      return sendError(res, 500, tasksError.message || 'Could not load tasks.');
    }

    const { data: completions } = await supabase
      .from('task_completions')
      .select('id, task_id, status, started_at, completed_at')
      .eq('user_id', user.id)
      .order('started_at', { ascending: false });

    const completionMap = new Map();
    for (const c of completions || []) {
      if (!completionMap.has(c.task_id)) {
        completionMap.set(c.task_id, c);
      }
    }

    const formatted = (tasks || []).map((t) => {
      const latest = completionMap.get(t.id);
      let userStatus = 'AVAILABLE';
      if (latest?.status === 'PENDING') {
        userStatus = 'IN_PROGRESS';
      } else if (latest?.status === 'COMPLETED') {
        const completedMs = new Date(latest.completed_at).getTime();
        const cooldownMs = Number(t.cooldown_minutes || 60) * 60 * 1000;
        if (Date.now() - completedMs < cooldownMs) {
          userStatus = 'COOLDOWN';
        }
      }

      return {
        id: t.id,
        title: t.title,
        description: t.description,
        type: t.task_type,
        rewardBdt: Number(t.reward_bdt),
        rewardPoints: Number(t.reward_points),
        durationSeconds: Number(t.duration_seconds),
        cooldownMinutes: Number(t.cooldown_minutes || 60),
        userStatus,
        activeCompletionId: latest?.status === 'PENDING' ? latest.id : null,
      };
    });

    return res.status(200).json({
      success: true,
      tasks: formatted,
    });
  } catch (err) {
    console.error('[tasks]', err);
    return sendError(res, 500, err.message || 'Failed to fetch tasks.');
  }
}
