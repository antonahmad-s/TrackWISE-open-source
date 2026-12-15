-- Add comment history tracking table
-- This table stores the history of all comment changes (edits and deletes)

CREATE TABLE IF NOT EXISTS comment_history (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id VARCHAR(36) NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id),
  action VARCHAR(20) NOT NULL, -- 'created', 'edited', 'deleted'
  content_before TEXT, -- Previous content before edit
  content_after TEXT, -- New content after edit
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Add index for better query performance
CREATE INDEX idx_comment_history_comment_id ON comment_history(comment_id);
CREATE INDEX idx_comment_history_user_id ON comment_history(user_id);
CREATE INDEX idx_comment_history_created_at ON comment_history(created_at);

-- Add edited_by field to comments table to track last editor
ALTER TABLE comments ADD COLUMN IF NOT EXISTS edited_by VARCHAR(36) REFERENCES users(id);
ALTER TABLE comments ADD COLUMN IF NOT EXISTS edit_count INTEGER DEFAULT 0;

-- Add index
CREATE INDEX IF NOT EXISTS idx_comments_edited_by ON comments(edited_by);

-- Comment on table for documentation
COMMENT ON TABLE comment_history IS 'Stores complete audit trail of comment changes including edits and deletions';
COMMENT ON COLUMN comment_history.action IS 'Type of action: created, edited, or deleted';
COMMENT ON COLUMN comment_history.content_before IS 'Content before the change (null for creation)';
COMMENT ON COLUMN comment_history.content_after IS 'Content after the change (null for deletion)';
