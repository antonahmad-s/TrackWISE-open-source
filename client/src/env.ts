import { z } from 'zod';

const envSchema = z.object({
  VITE_API_URL: z.string().url().optional(),
  MODE: z.string().default('development'),
  DEV: z.boolean().optional(),
  PROD: z.boolean().optional(),
  SSR: z.boolean().optional(),
});

// Validate import.meta.env
// We need to manually construct the object because import.meta.env is not a plain object
const processEnv = {
  VITE_API_URL: import.meta.env.VITE_API_URL,
  MODE: import.meta.env.MODE,
  DEV: import.meta.env.DEV,
  PROD: import.meta.env.PROD,
  SSR: import.meta.env.SSR,
};

const parsed = envSchema.safeParse(processEnv);

if (!parsed.success) {
  console.error(
    '❌ Invalid environment variables:',
    JSON.stringify(parsed.error.format(), null, 4)
  );
  throw new Error('Invalid environment variables');
}

export const env = parsed.data;
