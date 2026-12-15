import { randomBytes, createHash } from 'crypto';
import { SignJWT, jwtVerify } from 'jose';
import { pool } from '../db';
import { logger } from '../lib/logger';
import { SESSION_CONFIG } from '../config/session-config';

// Define user_sessions schema inline (will be added to db/schema.ts later)
// This is a temporary definition for TypeScript
interface UserSession {
  id?: string;
  userId: string;
  sessionId: string;
  refreshTokenHash: string;
  familyId: string;
  createdAt?: Date;
  lastActivity?: Date;
  expiresAt: Date;
  keepMeSignedIn: boolean;
  renewalCount?: number;
  ipAddress?: string | null;
  userAgent?: string | null;
  deviceFingerprint?: string | null;
  isRevoked?: boolean;
  revokedAt?: Date | null;
  revocationReason?: string | null;
  used?: boolean;
  parentSessionId?: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  expiresIn: number;
}

export class TokenService {
  private jwtSecret: Uint8Array;

  constructor() {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET environment variable is required');
    }
    this.jwtSecret = new TextEncoder().encode(secret);
  }

  /**
   * Generate cryptographically secure token pair
   *
   * @param userId - User ID
   * @param keepMeSignedIn - Whether to use extended expiration
   * @param ipAddress - Client IP address for security tracking
   * @param userAgent - Client user agent for device tracking
   * @param parentSessionId - Parent session ID for token rotation chain
   * @returns Token pair with access and refresh tokens
   */
  async generateTokenPair(
    userId: string,
    keepMeSignedIn: boolean,
    ipAddress?: string,
    userAgent?: string,
    parentSessionId?: string
  ): Promise<TokenPair> {
    try {
      // Generate session ID (32 bytes = 256 bits of entropy)
      const sessionId = randomBytes(32).toString('base64url');

      // Generate refresh token (64 bytes = 512 bits of entropy)
      const refreshToken = randomBytes(64).toString('base64url');

      // Hash refresh token for storage (NEVER store plain token)
      const refreshTokenHash = this.hashRefreshToken(refreshToken);

      // Generate or inherit family ID for rotation tracking
      const familyId = parentSessionId
        ? await this.getFamilyId(parentSessionId)
        : randomBytes(16).toString('base64url');

      // Calculate expiration time
      const expirySeconds = keepMeSignedIn
        ? SESSION_CONFIG.refreshToken.expiry.rememberMe
        : SESSION_CONFIG.refreshToken.expiry.default;

      const expiresAt = new Date(Date.now() + expirySeconds * 1000);

      // Store session in database
      const sessionData: UserSession = {
        userId,
        sessionId,
        refreshTokenHash,
        familyId,
        expiresAt,
        keepMeSignedIn,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
        parentSessionId: parentSessionId || null,
        lastActivity: new Date(),
        renewalCount: 0,
      };

      // Insert into database using PostgreSQL
      await pool.query(
        `INSERT INTO user_sessions (
          user_id, session_id, refresh_token_hash, family_id,
          expires_at, keep_me_signed_in, ip_address, user_agent,
          parent_session_id, last_activity, renewal_count
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          userId,
          sessionId,
          refreshTokenHash,
          familyId,
          expiresAt,
          keepMeSignedIn,
          ipAddress || null,
          userAgent || null,
          parentSessionId || null,
          new Date(),
          0,
        ]
      );

      // Generate short-lived access token (JWT)
      const accessToken = await new SignJWT({
        sub: userId,
        sid: sessionId,
        fid: familyId,
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime(
          Math.floor(Date.now() / 1000) + SESSION_CONFIG.accessToken.expiry
        )
        .sign(this.jwtSecret);

      logger.info('Token pair generated', {
        userId,
        sessionId,
        keepMeSignedIn,
        expiresAt: expiresAt.toISOString(),
        familyId,
      });

      return {
        accessToken,
        refreshToken,
        sessionId,
        expiresIn: SESSION_CONFIG.accessToken.expiry,
      };
    } catch (error: any) {
      logger.error('Token generation failed', {
        error: error.message,
        userId,
      });
      throw new Error('Failed to generate token pair');
    }
  }

  /**
   * Verify and decode JWT access token
   *
   * @param token - JWT access token
   * @returns Decoded payload or null if invalid
   */
  async verifyAccessToken(token: string): Promise<any> {
    try {
      const { payload } = await jwtVerify(token, this.jwtSecret, {
        algorithms: ['HS256'],
      });
      return payload;
    } catch (error: any) {
      logger.warn('Access token verification failed', {
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Hash refresh token for secure storage
   * Uses SHA-256 to create one-way hash
   *
   * @param token - Plain refresh token
   * @returns Hashed token (hex string)
   */
  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Get family ID for token rotation chain
   *
   * @param sessionId - Session ID
   * @returns Family ID or new random ID if not found
   */
  private async getFamilyId(sessionId: string): Promise<string> {
    try {
      const result = await pool.query(
        'SELECT family_id FROM user_sessions WHERE session_id = $1',
        [sessionId]
      );

      return result.rows[0]?.family_id || randomBytes(16).toString('base64url');
    } catch (error) {
      logger.warn('Failed to get family ID, generating new one', {
        sessionId,
        error,
      });
      return randomBytes(16).toString('base64url');
    }
  }
}

// Export singleton instance
export const tokenService = new TokenService();
