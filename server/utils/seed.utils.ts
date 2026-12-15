/**
 * Password used for demo/seed users.
 * Set SEED_DEMO_PASSWORD to choose your own. Otherwise a random password is
 * generated for this process and printed once so you can log in during development.
 * Never seed demo users in production.
 */
let cachedSeedPassword: string | undefined;

export function getSeedPassword(): string {
  if (cachedSeedPassword) return cachedSeedPassword;

  const fromEnv =
    typeof process !== 'undefined' ? process.env?.SEED_DEMO_PASSWORD : undefined;

  if (fromEnv && fromEnv.length >= 8) {
    cachedSeedPassword = fromEnv;
  } else {
    cachedSeedPassword = globalThis.crypto.randomUUID();
    console.warn(
      `[seed] SEED_DEMO_PASSWORD not set. Generated demo password: ${cachedSeedPassword}`
    );
  }
  return cachedSeedPassword;
}