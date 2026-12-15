import { describe, it, expect, vi } from 'vitest';
import { createHmac } from 'node:crypto';
// jose rejects jsdom's Uint8Array realm, so signature verification is stubbed:
// these tests target the handlers' authorization logic, not the JWT library.
vi.mock('jose', () => ({
  jwtVerify: async (token: string) => ({
    payload: JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString()
    ),
  }),
  SignJWT: class {},
}));

import app from '../../server/worker';

const JWT_SECRET = 'x'.repeat(64);
const env = {
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_ANON_KEY: 'x',
  SUPABASE_SERVICE_ROLE_KEY: 'x',
  JWT_SECRET,
  ALLOWED_ORIGINS: 'https://app.example.test',
};

async function token(role: string) {
  const b64 = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({
    sub: 'u-admin',
    role,
    permissions: ['*'],
    exp: Math.floor(Date.now() / 1000) + 600,
  });
  const sig = createHmac('sha256', JWT_SECRET)
    .update(head + '.' + body)
    .digest('base64url');
  return head + '.' + body + '.' + sig;
}

function call(path: string, init: RequestInit) {
  return app.fetch(new Request(`http://localhost${path}`, init), env as never);
}

describe('CORS and CSRF origin handling', () => {
  it('does not reflect a non-allowlisted Origin with credentials', async () => {
    const res = await call('/api/health', {
      headers: { Origin: 'https://evil.test' },
    });
    expect(res.headers.get('access-control-allow-origin')).not.toBe(
      'https://evil.test'
    );
  });

  it('reflects an allowlisted Origin', async () => {
    const res = await call('/api/health', {
      headers: { Origin: 'https://app.example.test' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'https://app.example.test'
    );
  });

  it('rejects a state-changing request from a non-allowlisted Origin', async () => {
    const res = await call('/api/auth/logout', {
      method: 'POST',
      headers: { Origin: 'https://evil.test', 'Content-Type': 'text/plain' },
      body: '{}',
    });
    expect(res.status).toBe(403);
  });

  it('accepts a state-changing request without an Origin header', async () => {
    const res = await call('/api/auth/logout', { method: 'POST' });
    expect(res.status).not.toBe(403);
  });
});

describe('admin user management privilege ceiling', () => {
  it('stops an admin from creating a superadmin', async () => {
    const res = await call('/api/admin/users', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await token('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: 'x',
        email: 'x@example.test',
        password: 'Dummy#12345',
        role: 'superadmin',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('stops an admin from promoting an account to superadmin', async () => {
    const res = await call('/api/admin/users/some-id', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${await token('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'superadmin' }),
    });
    expect(res.status).toBe(403);
  });
});
