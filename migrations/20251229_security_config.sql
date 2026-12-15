-- Migration: Security Configuration Table
-- Description: Store parameterized security settings that can be configured by admins

-- SECURITY CONFIG TABLE
CREATE TABLE IF NOT EXISTS security_config (
  id SERIAL PRIMARY KEY,
  key TEXT UNIQUE NOT NULL,
  value JSONB NOT NULL,
  description TEXT,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Default security settings
INSERT INTO security_config (key, value, description) VALUES
  ('session_timeout', '30', 'Session timeout in minutes'),
  ('max_login_attempts', '5', 'Maximum failed login attempts before lockout'),
  ('lockout_duration', '15', 'Account lockout duration in minutes'),
  ('require_mfa', 'false', 'Require multi-factor authentication'),
  ('password_min_length', '8', 'Minimum password length'),
  ('password_require_uppercase', 'true', 'Require at least one uppercase letter'),
  ('password_require_lowercase', 'true', 'Require at least one lowercase letter'),
  ('password_require_numbers', 'true', 'Require at least one number'),
  ('password_require_symbols', 'false', 'Require at least one special character'),
  ('enable_audit_log', 'true', 'Enable security audit logging'),
  ('audit_log_retention', '90', 'Audit log retention in days'),
  ('enable_rate_limiting', 'true', 'Enable API rate limiting'),
  ('rate_limit', '100', 'Requests per minute per IP')
ON CONFLICT (key) DO NOTHING;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_security_config_key ON security_config(key);
CREATE INDEX IF NOT EXISTS idx_security_config_updated_at ON security_config(updated_at);

-- Comments
COMMENT ON TABLE security_config IS 'Stores configurable security settings for the application';
COMMENT ON COLUMN security_config.key IS 'Configuration key (unique identifier)';
COMMENT ON COLUMN security_config.value IS 'Configuration value stored as JSONB for flexibility';
