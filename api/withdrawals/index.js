import { authenticateRequest } from '../../lib/supabase.js';
import { extractClientIp, sendWithdrawalAlert } from '../../lib/telegram.js';
import { handlePreflight, isValidBdWallet, sendError } from '../../lib/http.js';

const MIN_WITHDRAWAL_BDT = 50;

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  const auth = await authenticateRequest(req);
  if (auth.error) return sendError(res, auth.status, auth.error);

  const { user, supabase } = auth;

  if (req.method === 'GET') {
    try {
      const { data: rows, error } = await supabase
        .from('withdrawals')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) return sendError(res, 500, error.message || 'Failed to fetch withdrawals.');

      return res.status(200).json({
        success: true,
        withdrawals: (rows || []).map((w) => ({
          id: w.id,
          method: w.method,
          walletNumber: w.wallet_number,
          amountBdt: Number(w.amount_bdt),
          status: w.status,
          createdAt: w.created_at,
        })),
      });
    } catch (err) {
      console.error('[withdrawals GET]', err);
      return sendError(res, 500, err.message || 'Failed to load withdrawal ledger.');
    }
  }

  if (req.method === 'POST') {
    try {
      const { method, walletNumber, amountBdt } = req.body || {};

      if (method !== 'bKash' && method !== 'Nagad') {
        return sendError(res, 400, 'Withdrawal method must be either bKash or Nagad.');
      }
      if (!isValidBdWallet(walletNumber)) {
        return sendError(res, 400, 'Enter a valid 11-digit BD wallet number (01XXXXXXXXX).');
      }

      const amount = Number(amountBdt);
      if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL_BDT) {
        return sendError(res, 400, `Minimum withdrawal amount is ${MIN_WITHDRAWAL_BDT} BDT.`);
      }

      const { data: profile, error: profErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (profErr || !profile) {
        return sendError(res, 404, 'Operator profile not found.');
      }

      const currentBalance = Number(profile.balance_bdt || 0);
      if (amount > currentBalance) {
        return sendError(
          res,
          400,
          `Insufficient balance. Available: ${currentBalance.toFixed(2)} BDT.`
        );
      }

      const updatedBalance = Number((currentBalance - amount).toFixed(2));
      const updatedTotalWithdrawn = Number((Number(profile.total_withdrawn_bdt || 0) + amount).toFixed(2));

      const { error: balanceUpdateErr } = await supabase
        .from('profiles')
        .update({
          balance_bdt: updatedBalance,
          total_withdrawn_bdt: updatedTotalWithdrawn,
        })
        .eq('id', user.id)
        .gte('balance_bdt', amount);

      if (balanceUpdateErr) {
        return sendError(res, 409, 'Balance update conflict. Please retry.');
      }

      const ipAddress = extractClientIp(req);
      const timestamp = new Date().toISOString();

      const { data: withdrawal, error: insertErr } = await supabase
        .from('withdrawals')
        .insert({
          user_id: user.id,
          email: profile.email,
          method,
          wallet_number: walletNumber.trim(),
          amount_bdt: amount,
          status: 'PENDING',
          ip_address: ipAddress,
        })
        .select('*')
        .single();

      if (insertErr) {
        await supabase
          .from('profiles')
          .update({
            balance_bdt: currentBalance,
            total_withdrawn_bdt: profile.total_withdrawn_bdt || 0,
          })
          .eq('id', user.id);
        return sendError(res, 500, insertErr.message || 'Could not record withdrawal request.');
      }

      const alertResult = await sendWithdrawalAlert({
        withdrawalId: withdrawal.id,
        email: profile.email,
        userId: user.id,
        fullName: profile.full_name,
        method,
        walletNumber: walletNumber.trim(),
        amountBdt: amount,
        currentBalanceBdt: updatedBalance,
        status: 'PENDING',
        ipAddress,
        timestamp,
      });

      return res.status(201).json({
        success: true,
        telegramAlertSent: alertResult.sent,
        updatedBalanceBdt: updatedBalance,
        message: `${method} withdrawal request of ${amount.toFixed(2)} BDT submitted for manual verification.`,
        withdrawal: {
          id: withdrawal.id,
          method: withdrawal.method,
          walletNumber: withdrawal.wallet_number,
          amountBdt: Number(withdrawal.amount_bdt),
          status: withdrawal.status,
          createdAt: withdrawal.created_at,
        },
      });
    } catch (err) {
      console.error('[withdrawals POST]', err);
      return sendError(res, 500, err.message || 'Withdrawal request failed.');
    }
  }

  return sendError(res, 405, 'Method not allowed');
}
