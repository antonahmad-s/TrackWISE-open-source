import { describe, it, expect, vi, beforeEach } from 'vitest';

const query = vi.fn();
const setEx = vi.fn();
const get = vi.fn();

vi.mock('../../server/db', () => ({
  pool: { query: (...a: unknown[]) => query(...a) },
}));
vi.mock('../../server/redis', () => ({
  getRedisClient: () => ({ setEx, get }),
  REDIS_KEYS: { revokedSession: (id: string) => `revoked:${id}` },
}));
vi.mock('../../server/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  revokeSession,
  isSessionRevoked,
} from '../../server/services/session-revocation';

describe('session revocation', () => {
  beforeEach(() => {
    query.mockReset();
    setEx.mockReset();
    get.mockReset();
  });

  it('blacklists in Redis and marks the row revoked in Postgres', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            user_id: 'u1',
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(revokeSession('s1', 'USER_LOGOUT')).resolves.toBeUndefined();

    expect(setEx).toHaveBeenCalledWith('revoked:s1', expect.any(Number), '1');
    const [sql, params] = query.mock.calls[1];
    expect(sql).toContain('is_revoked = true');
    expect(sql).not.toContain("datetime('now')");
    expect(params).toEqual(['s1']);
  });

  it('reports a session revoked when the database flag is set', async () => {
    get.mockResolvedValue(null);
    query.mockResolvedValueOnce({ rows: [{ is_revoked: true }] });
    await expect(isSessionRevoked('s1')).resolves.toBe(true);
  });

  it('fails secure when the check errors', async () => {
    get.mockRejectedValue(new Error('redis down'));
    await expect(isSessionRevoked('s1')).resolves.toBe(true);
  });
});
