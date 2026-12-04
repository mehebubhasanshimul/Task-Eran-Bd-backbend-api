function escapeHtml(value) {
  return String(value ?? 'N/A')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function extractClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.length > 0) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'Unknown';
}

export async function sendTelegramMessage(htmlText) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    console.warn('[Telegram] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not configured on server.');
    return { sent: false, reason: 'Telegram environment variables not configured.' };
  }

  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    console.error('[Telegram] Delivery failed:', response.status, errBody);
    return { sent: false, reason: `Telegram HTTP ${response.status}` };
  }

  return { sent: true };
}

export async function sendLoginDeviceAlert({
  eventType = 'USER LOGIN',
  email,
  userId,
  fullName,
  deviceInfo = {},
  ipAddress = 'Unknown',
  timestamp = new Date().toISOString(),
}) {
  const message = [
    `<b>🔐 TASK EARNING BD — ${escapeHtml(eventType)} ALERT</b>`,
    `<i>Powered by Cyber Team Help</i>`,
    ``,
    `👤 <b>User:</b> ${escapeHtml(fullName || 'Operator')}`,
    `📧 <b>Email:</b> <code>${escapeHtml(email)}</code>`,
    `🆔 <b>User ID:</b> <code>${escapeHtml(userId)}</code>`,
    ``,
    `📱 <b>Device Model:</b> ${escapeHtml(deviceInfo.model)}`,
    `🏭 <b>Brand / Maker:</b> ${escapeHtml(deviceInfo.brand)} / ${escapeHtml(deviceInfo.manufacturer)}`,
    `🤖 <b>Android Version:</b> ${escapeHtml(deviceInfo.androidVersion)} (SDK ${escapeHtml(deviceInfo.sdkInt)})`,
    `📦 <b>App Version:</b> ${escapeHtml(deviceInfo.appVersion)}`,
    `🌐 <b>Network:</b> ${escapeHtml(deviceInfo.networkType)}`,
    `🛰️ <b>IP Address:</b> <code>${escapeHtml(ipAddress)}</code>`,
    `🕒 <b>Timestamp:</b> ${escapeHtml(timestamp)}`,
  ].join('\n');

  return sendTelegramMessage(message);
}

export async function sendWithdrawalAlert({
  withdrawalId,
  email,
  userId,
  fullName,
  method,
  walletNumber,
  amountBdt,
  currentBalanceBdt,
  status = 'PENDING',
  ipAddress = 'Unknown',
  timestamp = new Date().toISOString(),
}) {
  const message = [
    `<b>💸 TASK EARNING BD — MANUAL WITHDRAWAL REQUEST</b>`,
    `<i>Powered by Cyber Team Help</i>`,
    ``,
    `🧾 <b>Request ID:</b> <code>${escapeHtml(withdrawalId)}</code>`,
    `👤 <b>User:</b> ${escapeHtml(fullName || 'Operator')}`,
    `📧 <b>Email:</b> <code>${escapeHtml(email)}</code>`,
    `🆔 <b>User ID:</b> <code>${escapeHtml(userId)}</code>`,
    ``,
    `💳 <b>Method:</b> <b>${escapeHtml(method)}</b>`,
    `📱 <b>Wallet Number:</b> <code>${escapeHtml(walletNumber)}</code>`,
    `💰 <b>Amount:</b> <b>${escapeHtml(Number(amountBdt).toFixed(2))} BDT</b>`,
    `🏦 <b>Remaining Balance:</b> ${escapeHtml(Number(currentBalanceBdt).toFixed(2))} BDT`,
    `📌 <b>Status:</b> <b>${escapeHtml(status)}</b>`,
    `🛰️ <b>IP Address:</b> <code>${escapeHtml(ipAddress)}</code>`,
    `🕒 <b>Timestamp:</b> ${escapeHtml(timestamp)}`,
  ].join('\n');

  return sendTelegramMessage(message);
}
