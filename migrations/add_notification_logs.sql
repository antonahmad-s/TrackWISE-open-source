-- Create notification_logs table for debugging and monitoring

CREATE TABLE IF NOT EXISTS notification_logs (
  id SERIAL PRIMARY KEY,
  notification_id VARCHAR(36) REFERENCES notifications(id) ON DELETE CASCADE,
  event_type VARCHAR(50) NOT NULL, -- 'created', 'sent', 'read', 'error'
  status VARCHAR(20) NOT NULL, -- 'success', 'failed', 'pending'
  message TEXT,
  details JSONB, -- Store additional metadata (recipient, error details, etc.)
  created_at TIMESTAMP DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_notification_logs_notification_id ON notification_logs(notification_id);
CREATE INDEX IF NOT EXISTS idx_notification_logs_event_type ON notification_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_notification_logs_status ON notification_logs(status);
CREATE INDEX IF NOT EXISTS idx_notification_logs_created_at ON notification_logs(created_at DESC);

-- Add comment
COMMENT ON TABLE notification_logs IS 'Logs all notification events for debugging and monitoring';
COMMENT ON COLUMN notification_logs.event_type IS 'Type of event: created, sent, read, error';
COMMENT ON COLUMN notification_logs.status IS 'Status: success, failed, pending';
COMMENT ON COLUMN notification_logs.details IS 'JSON metadata: recipient email, error message, request payload, etc.';

-- Example query to get notification logs with notification details
-- SELECT 
--   nl.*,
--   n.type as notification_type,
--   n.title as notification_title,
--   u.email as user_email
-- FROM notification_logs nl
-- LEFT JOIN notifications n ON nl.notification_id = n.id
-- LEFT JOIN users u ON n.user_id = u.id
-- ORDER BY nl.created_at DESC
-- LIMIT 50;
