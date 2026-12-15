import jwt from 'jsonwebtoken';
import type { User } from '../shared/schema';
import { logger } from './lib/logger';

// JWT Configuration
if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
  logger.error(
    'FATAL ERROR: JWT secrets are not defined. Please set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET environment variables.'
  );
  process.exit(1);
}

const JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

// Token Expiry Times (configurable via env)
const ACCESS_TOKEN_EXPIRY = process.env.JWT_ACCESS_EXPIRY || '15m'; // 15 minutes
const REFRESH_TOKEN_EXPIRY = process.env.JWT_REFRESH_EXPIRY || '7d'; // 7 days (legacy)

// New: Keep me signed in expiry times
const KEEP_ME_SIGNED_IN_EXPIRY = '1d'; // 1 day when keepMeSignedIn is true
const SESSION_ONLY_EXPIRY = '1h'; // 1 hour when keepMeSignedIn is false

// JWT Payload Interface
export interface JwtPayload {
  userId: string;
  username: string;
  email: string;
  role: User['role'];
  iat?: number;
  exp?: number;
}

// Generate Access Token (short-lived)
export function generateAccessToken(
  user: Pick<User, 'id' | 'username' | 'email' | 'role'>
): string {
  const payload: JwtPayload = {
    userId: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
  };

  return jwt.sign(payload, JWT_ACCESS_SECRET, {
    expiresIn: ACCESS_TOKEN_EXPIRY as string,
    issuer: 'TrackWISE',
    audience: 'TrackWISE-api',
  } as jwt.SignOptions);
}

// Generate Refresh Token (long-lived)
export function generateRefreshToken(
  user: Pick<User, 'id' | 'username' | 'email' | 'role'>,
  keepMeSignedIn = false
): string {
  const payload: JwtPayload = {
    userId: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
  };

  // Use different expiry based on keepMeSignedIn option
  const expiresIn = keepMeSignedIn
    ? KEEP_ME_SIGNED_IN_EXPIRY // 1 day
    : SESSION_ONLY_EXPIRY; // 1 hour

  return jwt.sign(payload, JWT_REFRESH_SECRET, {
    expiresIn: expiresIn,
    issuer: 'TrackWISE',
    audience: 'TrackWISE-api',
  } as jwt.SignOptions);
}

// Verify Access Token
export function verifyAccessToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_ACCESS_SECRET, {
      issuer: 'TrackWISE',
      audience: 'TrackWISE-api',
    }) as JwtPayload;
    return decoded;
  } catch (error) {
    return null;
  }
}

// Verify Refresh Token
export function verifyRefreshToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_REFRESH_SECRET, {
      issuer: 'TrackWISE',
      audience: 'TrackWISE-api',
    }) as JwtPayload;
    return decoded;
  } catch (error) {
    return null;
  }
}

// Decode Token without Verification (for debugging)
export function decodeToken(token: string): JwtPayload | null {
  try {
    return jwt.decode(token) as JwtPayload;
  } catch (error) {
    return null;
  }
}
