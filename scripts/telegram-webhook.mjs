// One-time setup: tell Telegram to send bot messages to your site's webhook.
//   1) Put TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in .env.local (same values as on Vercel)
//   2) node scripts/telegram-webhook.mjs https://your-site.vercel.app
// Re-run it if the site's domain changes. `node scripts/telegram-webhook.mjs --info` shows what Telegram has on file.
import { loadEnv } from './env.mjs';

const env = loadEnv();
const token = env.TELEGRAM_BOT_TOKEN, secret = env.TELEGRAM_WEBHOOK_SECRET;
if (!token || !secret) { console.error('TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET are required in .env.local'); process.exit(1); }
// Telegram only accepts A-Z a-z 0-9 _ - (1-256 chars) as the secret. Catch a bad value here instead of getting a vague 400.
if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
  const bad = [...new Set(secret.replace(/[A-Za-z0-9_-]/g, '').split(''))].map((c) => JSON.stringify(c)).join(' ');
  console.error(`TELEGRAM_WEBHOOK_SECRET has characters Telegram rejects: ${bad || '(too long)'}. Use only A-Z a-z 0-9 _ -  (e.g. \`openssl rand -hex 32\`), the same value on Vercel.`);
  process.exit(1);
}
if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(token)) { console.error('TELEGRAM_BOT_TOKEN does not look like a BotFather token (digits:letters). Check for quotes or spaces.'); process.exit(1); }
const arg = process.argv[2];
const api = (method, body) => fetch(`https://api.telegram.org/bot${token}/${method}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(15000),
}).then((r) => r.json());

if (arg === '--info') {
  const r = await api('getWebhookInfo');
  console.log(JSON.stringify({ ...r, result: { ...r.result, url: r.result?.url } }, null, 2));
} else {
  if (!arg || !/^https:\/\//.test(arg)) { console.error('Usage: node scripts/telegram-webhook.mjs https://your-site.vercel.app'); process.exit(1); }
  const url = new URL('/api/telegram/webhook', arg).toString();
  console.log('setWebhook ->', url);
  console.log(JSON.stringify(await api('setWebhook', { url, secret_token: secret, allowed_updates: ['message'], drop_pending_updates: true }), null, 2));
}
