-- Migration: Session Tracking and Security Events (PostgreSQL)
-- Date: 2025-12-24
-- Description: Add comprehensive session tracking for production-grade security

-- ============================================
-- USER SESSIONS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  session_id TEXT UNIQUE NOT NULL,
  refresh_token_hash TEXT UNIQUE NOT NULL,
  family_id TEXT NOT NULL,
  
  -- Timestamps
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  last_activity TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  
  -- Session metadata
  keep_me_signed_in BOOLEAN DEFAULT FALSE,
  renewal_count INTEGER DEFAULT 0,
  
  -- Security tracking
  ip_address TEXT,
  user_agent TEXT,
  device_fingerprint TEXT,
  
  -- Revocation
  is_revoked BOOLEAN DEFAULT FALSE,
  revoked_at TIMESTAMP WITH TIME ZONE,
  revocation_reason TEXT,
  
  -- Token rotation (for reuse detection)
  used BOOLEAN DEFAULT FALSE,
  parent_session_id TEXT,
  
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ============================================
-- INDEXES FOR PERFORMANCE
-- ============================================
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_session_id ON user_sessions(session_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at ON user_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_user_sessions_family_id ON user_sessions(family_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_refresh_hash ON user_sessions(refresh_token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_is_revoked ON user_sessions(is_revoked);

-- ============================================
-- SECURITY EVENTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),
  description TEXT,
  metadata JSONB, -- Use JSONB for better query performance
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ============================================
-- INDEXES FOR SECURITY EVENTS
-- ============================================
CREATE INDEX IF NOT EXISTS idx_security_events_user_id ON security_events(user_id);
CREATE INDEX IF NOT EXISTS idx_security_events_created_at ON security_events(created_at);
CREATE INDEX IF NOT EXISTS idx_security_events_severity ON security_events(severity);
CREATE INDEX IF NOT EXISTS idx_security_events_event_type ON security_events(event_type);
CREATE INDEX IF NOT EXISTS idx_security_events_user_time ON security_events(user_id, created_at DESC);

-- JSONB index for metadata queries
CREATE INDEX IF NOT EXISTS idx_security_events_metadata ON security_events USING GIN (metadata);

-- ============================================
-- COMMENTS FOR DOCUMENTATION
-- ============================================
COMMENT ON TABLE user_sessions IS 'Tracks all active user sessions with refresh tokens for production-grade security';
COMMENT ON COLUMN user_sessions.session_id IS 'Unique session identifier (256-bit random)';
COMMENT ON COLUMN user_sessions.refresh_token_hash IS 'SHA-256 hash of refresh token (never store plain token)';
COMMENT ON COLUMN user_sessions.family_id IS 'Token family ID for rotation chain tracking';
COMMENT ON COLUMN user_sessions.used IS 'Marks token as used after refresh (for reuse detection)';

COMMENT ON TABLE security_events IS 'Logs all security-relevant events for monitoring and auditing';
COMMENT ON COLUMN security_events.severity IS 'Event severity: low, medium, high, or critical';
COMMENT ON COLUMN security_events.metadata IS 'Additional event context as JSON';
