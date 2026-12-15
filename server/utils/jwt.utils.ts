// server/utils/jwt.utils.ts - JWT signing and verification utilities
import { SignJWT, jwtVerify } from 'jose';

/**
 * Sign a JWT token with the given payload and secret
 * @param payload - The data to encode in the token
 * @param secret - The secret key for signing
 * @param maxAgeDays - Token expiration in days (default: 7)
 * @returns Signed JWT token string
 */
export const signJwt = async (
  payload: object,
  secret: string,
  maxAgeDays = 7
): Promise<string> => {
  const key = new TextEncoder().encode(secret);
  const exp = Math.floor(Date.now() / 1000) + maxAgeDays * 24 * 60 * 60;
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
};

/**
 * Verify and decode a JWT token
 * @param token - The JWT token to verify
 * @param secret - The secret key for verification
 * @returns Decoded payload or null if invalid
 */
export const verifyJwt = async (
  token: string,
  secret: string
): Promise<any | null> => {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    return payload;
  } catch (error) {
    return null;
  }
};
