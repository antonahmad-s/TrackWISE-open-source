// server/utils/db.utils.ts - Database utilities
import { createClient } from '@supabase/supabase-js';
import type { Env } from '../types';

/**
 * Create Supabase client with service role key
 */
export const supabase = (env: Env) =>
  createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
