// server/types/index.ts - Shared TypeScript types
import type { R2Bucket, KVNamespace } from '@cloudflare/workers-types';

export type Env = {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  JWT_SECRET: string;
  SESSION_MAX_AGE_DAYS?: string;
  UPLOADS_BUCKET: R2Bucket;
  RATE_LIMIT?: KVNamespace;
  METRICS_KV?: KVNamespace;
  VERSION?: string;
  SHEET_SYNC_TOKEN?: string;
  SHEET_SYNC_REPORTER_ID?: string;
  SHEET_SYNC_REPORTER_EMAIL?: string;
  SHEET_SYNC_REPORTER_USERNAME?: string;
  SHEET_SYNC_USER_ID?: string;
};

export type User = {
  id: number;
  email: string;
  username: string;
  password: string;
  role: string; // 'admin', 'qa', 'be', 'fe', 'mobile', 'pm', 'superadmin'
};

export type HonoContext = {
  Bindings: Env;
  Variables: { user: any };
};

export type UserSummary = {
  id: string | null;
  name: string;
  username?: string;
  email?: string;
  fullName?: string;
  profilePicture?: string;
};

export type BugRecord = {
  id: number;
  bugNumber: string | null;
  title: string;
  description: string;
  stepsToReproduce: string | null;
  expectedBehavior: string | null;
  actualBehavior: string | null;
  status: string;
  priority: string;
  severity: string;
  reporterId: string | null;
  assigneeId: string | null;
  environment: string | null;
  projectName: string | null;
  service: string | null;
  serviceType: string | null;
  browser: string | null;
  version: string | null;
  tags: string[];
  customFields: Record<string, any>;
  createdAt: string | null;
  updatedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  reporter?: UserSummary;
  assignee?: UserSummary;
};
