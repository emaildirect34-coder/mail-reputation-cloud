// Telegram alert channel: bot token and chat id stay server-side secrets.
export function telegramConfig() {
  const token = process.env['TELEGRAM_BOT_TOKEN'];
  const chatId = process.env['TELEGRAM_CHAT_ID'];
  const valid = !!token && /^\d+:[A-Za-z0-9_-]+$/.test(token) && !!chatId && /^(-?\d+|@[A-Za-z0-9_]{5,})$/.test(chatId);
  return valid ? { token: token!, chatId: chatId! } : null;
}

export async function sendTelegram(text: string) {
  const config = telegramConfig();
  if (!config) return { ok: false as const, error: 'Telegram non configuré.' };
  try {
    const response = await fetch(`https://api.telegram.org/bot${config.token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({ chat_id: config.chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    const body = await response.json().catch(() => null) as { ok?: boolean; description?: string } | null;
    if (!response.ok || !body?.ok) return { ok: false as const, error: `Telegram a refusé le message${body?.description ? ` : ${body.description.slice(0, 160)}` : ''}.` };
    return { ok: true as const, error: null };
  } catch {
    return { ok: false as const, error: 'Telegram injoignable.' };
  }
}
