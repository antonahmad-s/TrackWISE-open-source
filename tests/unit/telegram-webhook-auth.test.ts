import { describe, it, expect } from 'vitest';
import app from '../../server/worker';

const baseEnv = {
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_ANON_KEY: 'x',
  SUPABASE_SERVICE_ROLE_KEY: 'x',
  JWT_SECRET: 'x'.repeat(64),
};

const update = JSON.stringify({
  message: { text: '/start', chat: { id: 1 }, from: { id: 1, username: 'u' } },
});

async function post(
  env: Record<string, unknown>,
  headers: Record<string, string> = {}
) {
  return app.fetch(
    new Request('http://localhost/api/telegram/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: update,
    }),
    env as never
  );
}

describe('POST /api/telegram/webhook authentication', () => {
  it('fails closed when TELEGRAM_WEBHOOK_SECRET is not configured', async () => {
    const res = await post(baseEnv);
    expect(res.status).toBe(503);
  });

  it('rejects a request without the secret header', async () => {
    const res = await post({ ...baseEnv, TELEGRAM_WEBHOOK_SECRET: 'expected' });
    expect(res.status).toBe(401);
  });

  it('rejects a request with a wrong secret header', async () => {
    const res = await post(
      { ...baseEnv, TELEGRAM_WEBHOOK_SECRET: 'expected' },
      { 'X-Telegram-Bot-Api-Secret-Token': 'wrong' }
    );
    expect(res.status).toBe(401);
  });

  it('passes the authentication gate with the correct secret header', async () => {
    const res = await post(
      { ...baseEnv, TELEGRAM_WEBHOOK_SECRET: 'expected' },
      { 'X-Telegram-Bot-Api-Secret-Token': 'expected' }
    );
    const body = (await res.json()) as { message?: string };
    expect(body.message).not.toBe('Unauthorized');
    expect(body.message).not.toBe('Telegram webhook not configured');
  });
});
