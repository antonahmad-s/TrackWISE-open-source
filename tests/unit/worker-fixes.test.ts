import { describe, it, expect, vi, beforeEach } from 'vitest';

type Call = { table: string; op: string; payload?: unknown };
const calls: Call[] = [];
let tables: Record<string, unknown> = {};

function builder(table: string) {
  const result = () => ({
    data: table in tables ? tables[table] : [],
    error: null,
  });
  const b: any = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === 'then') {
          return (res: (v: unknown) => unknown) => res(result());
        }
        if (['update', 'delete', 'insert', 'upsert'].includes(prop)) {
          return (payload?: unknown) => {
            calls.push({ table, op: prop, payload });
            return b;
          };
        }
        if (prop === 'single' || prop === 'maybeSingle') {
          return async () => {
            const r = result();
            return {
              ...r,
              data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
            };
          };
        }
        return () => b;
      },
    }
  );
  return b;
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => builder(table),
    rpc: async () => ({ data: null, error: null }),
  }),
}));
vi.mock('jose', () => ({
  jwtVerify: async (token: string) => ({
    payload: JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString()
    ),
  }),
  SignJWT: class {},
}));

import app from '../../server/worker';

const env = {
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_ANON_KEY: 'x',
  SUPABASE_SERVICE_ROLE_KEY: 'x',
  JWT_SECRET: 'x'.repeat(64),
};

function token(role: string, sub = 'u-caller') {
  const b64 = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64({ sub, role, permissions: ['*'], exp: Math.floor(Date.now() / 1000) + 600 })}.sig`;
}

function call(path: string, init: RequestInit & { role?: string }) {
  const { role, ...rest } = init;
  return app.fetch(
    new Request(`http://localhost${path}`, {
      ...rest,
      headers: {
        Authorization: `Bearer ${token(role || 'admin')}`,
        'Content-Type': 'application/json',
        ...(rest.headers || {}),
      },
    }),
    env as never
  );
}

beforeEach(() => {
  calls.length = 0;
  tables = {};
});

describe('DELETE /api/admin/users/:id', () => {
  it('refuses a user with bugs before deleting any related data', async () => {
    tables = {
      users: { id: 't1', role: 'qa', is_active: 1 },
      bugs: [{ id: 'b1' }],
    };
    const res = await call('/api/admin/users/t1', { method: 'DELETE' });
    expect(res.status).toBe(400);
    expect(calls.filter((c) => c.op === 'delete' || c.op === 'update')).toEqual(
      []
    );
  });

  it('soft-deletes, detaches Telegram and reports success when there are no bugs', async () => {
    tables = { users: { id: 't1', role: 'qa', is_active: 1 }, bugs: [] };
    const res = await call('/api/admin/users/t1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.table === 'users' && c.op === 'update');
    expect(upd?.payload).toMatchObject({
      is_active: 0,
      telegram_chat_id: null,
      telegram_user_id: null,
    });
  });
});

describe('bug custom fields cannot carry sheet row bindings', () => {
  it('drops reserved sheet keys on POST /api/bugs', async () => {
    tables = { users: { id: 'u-caller', role: 'qa', is_active: 1 }, bugs: [] };
    await call('/api/bugs', {
      method: 'POST',
      role: 'qa',
      body: JSON.stringify({
        title: 't',
        description: 'd',
        projectName: 'p',
        service: 'api',
        serviceType: 'web',
        customFields: { sheetRowId: 'ROW-1', externalId: 'x', note: 'keep' },
      }),
    });
    const ins = calls.find((c) => c.table === 'bugs' && c.op === 'insert');
    const cf =
      (ins?.payload as any)?.custom_fields ??
      (ins?.payload as any)?.[0]?.custom_fields;
    expect(cf).toBeDefined();
    expect(cf).not.toHaveProperty('sheetRowId');
    expect(cf).not.toHaveProperty('externalId');
    expect(cf).toMatchObject({ note: 'keep' });
  });
});

describe('sheet import and admin-managed parameters', () => {
  const row = {
    title: 't',
    description: 'd',
    projectName: 'p',
    service: 'api',
    serviceType: 'web',
    browser: 'zz-new-option',
  };
  const params = {
    id: 'p1',
    field: 'browser',
    type: 'select',
    options: ['chrome'],
  };

  async function importAs(role: string) {
    tables = {
      bug_parameters: [params],
      users: { id: 'u-caller', role, is_active: 1 },
      bugs: [],
    };
    return call('/api/integrations/sheets/bugs', {
      method: 'POST',
      role,
      body: JSON.stringify({ rows: [row] }),
    });
  }

  it('does not let a non-admin extend parameter options', async () => {
    await importAs('qa');
    expect(
      calls.filter((c) => c.table === 'bug_parameters' && c.op === 'update')
    ).toEqual([]);
  });

  it('still lets an admin extend parameter options', async () => {
    await importAs('admin');
    expect(
      calls.some((c) => c.table === 'bug_parameters' && c.op === 'update')
    ).toBe(true);
  });
});

describe('PUT /api/telegram/user-settings', () => {
  it('rejects a chat id that is already linked to another account', async () => {
    tables = { users: [{ id: 'someone-else' }] };
    const res = await call('/api/telegram/user-settings', {
      method: 'PUT',
      role: 'qa',
      body: JSON.stringify({ telegram_chat_id: '12345' }),
    });
    expect(res.status).toBe(409);
    expect(calls.filter((c) => c.op === 'update')).toEqual([]);
  });
});
