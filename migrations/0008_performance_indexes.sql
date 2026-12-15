-- Database Performance Optimization Migration
-- Adds indexes for frequently queried columns to improve query performance

-- ============================================
-- BUGS TABLE INDEXES
-- ============================================

-- Index for status filtering (most common filter)
CREATE INDEX IF NOT EXISTS idx_bugs_status ON bugs(status);

-- Index for priority filtering
CREATE INDEX IF NOT EXISTS idx_bugs_priority ON bugs(priority);

-- Index for severity filtering
CREATE INDEX IF NOT EXISTS idx_bugs_severity ON bugs(severity);

-- Index for environment filtering
CREATE INDEX IF NOT EXISTS idx_bugs_environment ON bugs(environment);

-- Index for service filtering
CREATE INDEX IF NOT EXISTS idx_bugs_service ON bugs(service);

-- Index for project name filtering
CREATE INDEX IF NOT EXISTS idx_bugs_project_name ON bugs(project_name);

-- Index for reporter ID (foreign key lookups)
CREATE INDEX IF NOT EXISTS idx_bugs_reporter_id ON bugs(reporter_id);

-- Index for assignee ID (foreign key lookups and null checks)
CREATE INDEX IF NOT EXISTS idx_bugs_assignee_id ON bugs(assignee_id);

-- Index for created date (date range queries and ordering)
CREATE INDEX IF NOT EXISTS idx_bugs_created_at ON bugs(created_at DESC);

-- Index for updated date
CREATE INDEX IF NOT EXISTS idx_bugs_updated_at ON bugs(updated_at DESC);

-- Composite index for common status + priority queries
CREATE INDEX IF NOT EXISTS idx_bugs_status_priority ON bugs(status, priority);

-- Composite index for status + created_at (common dashboard queries)
CREATE INDEX IF NOT EXISTS idx_bugs_status_created_at ON bugs(status, created_at DESC);

-- Composite index for assignee + status (assigned bugs view)
CREATE INDEX IF NOT EXISTS idx_bugs_assignee_status ON bugs(assignee_id, status);

-- Composite index for reporter + created_at (user activity)
CREATE INDEX IF NOT EXISTS idx_bugs_reporter_created_at ON bugs(reporter_id, created_at DESC);

-- ============================================
-- USERS TABLE INDEXES
-- ============================================

-- Index for username lookups (login)
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

-- Index for email lookups (login and notifications)
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Index for role filtering
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- ============================================
-- COMMENTS TABLE INDEXES
-- ============================================

-- Index for bug ID (foreign key and filtering)
CREATE INDEX IF NOT EXISTS idx_comments_bug_id ON comments(bug_id);

-- Index for user ID (foreign key)
CREATE INDEX IF NOT EXISTS idx_comments_user_id ON comments(user_id);

-- Index for created date (ordering)
CREATE INDEX IF NOT EXISTS idx_comments_created_at ON comments(created_at);

-- Composite index for bug comments (most common query)
CREATE INDEX IF NOT EXISTS idx_comments_bug_created ON comments(bug_id, created_at);

-- ============================================
-- ACTIVITY LOGS TABLE INDEXES
-- ============================================

-- Index for bug ID (foreign key and filtering)
CREATE INDEX IF NOT EXISTS idx_activity_logs_bug_id ON activity_logs(bug_id);

-- Index for user ID (foreign key)
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_id ON activity_logs(user_id);

-- Index for created date (ordering)
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON activity_logs(created_at);

-- Composite index for bug activity (most common query)
CREATE INDEX IF NOT EXISTS idx_activity_logs_bug_created ON activity_logs(bug_id, created_at);

-- ============================================
-- ATTACHMENTS TABLE INDEXES
-- ============================================

-- Index for bug ID (foreign key and filtering)
CREATE INDEX IF NOT EXISTS idx_attachments_bug_id ON attachments(bug_id);

-- Index for user ID (foreign key)
CREATE INDEX IF NOT EXISTS idx_attachments_user_id ON attachments(user_id);

-- Index for created date (ordering)
CREATE INDEX IF NOT EXISTS idx_attachments_created_at ON attachments(created_at);

-- ============================================
-- NOTIFICATIONS TABLE INDEXES
-- ============================================

-- Index for user ID (foreign key and filtering)
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);

-- Index for is_read status (unread count queries)
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);

-- Index for created date (ordering)
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC);

-- Composite index for user notifications (most common query)
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);

-- Composite index for unread notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);

-- ============================================
-- PERMISSIONS TABLE INDEXES
-- ============================================

-- Index for permission ID (unique lookups)
CREATE INDEX IF NOT EXISTS idx_permissions_permission_id ON permissions(permission_id);

-- Index for category filtering
CREATE INDEX IF NOT EXISTS idx_permissions_category ON permissions(category);

-- ============================================
-- ROLES TABLE INDEXES
-- ============================================

-- Index for name (unique lookups)
CREATE INDEX IF NOT EXISTS idx_roles_name ON roles(name);

-- ============================================
-- BUG PARAMETERS TABLE INDEXES
-- ============================================

-- Index for field name (unique lookups)
CREATE INDEX IF NOT EXISTS idx_bug_parameters_field ON bug_parameters(field);

-- Index for type filtering
CREATE INDEX IF NOT EXISTS idx_bug_parameters_type ON bug_parameters(type);

-- Index for is_active filtering
CREATE INDEX IF NOT EXISTS idx_bug_parameters_is_active ON bug_parameters(is_active);

-- Index for order (sorting)
CREATE INDEX IF NOT EXISTS idx_bug_parameters_order ON bug_parameters(order);

-- ============================================
-- SECURITY TABLES INDEXES
-- ============================================

-- Security Incidents
CREATE INDEX IF NOT EXISTS idx_security_incidents_type ON security_incidents(type);
CREATE INDEX IF NOT EXISTS idx_security_incidents_severity ON security_incidents(severity);
CREATE INDEX IF NOT EXISTS idx_security_incidents_status ON security_incidents(status);
CREATE INDEX IF NOT EXISTS idx_security_incidents_created_at ON security_incidents(created_at DESC);

-- Vulnerabilities
CREATE INDEX IF NOT EXISTS idx_vulnerabilities_severity ON vulnerabilities(severity);
CREATE INDEX IF NOT EXISTS idx_vulnerabilities_status ON vulnerabilities(status);
CREATE INDEX IF NOT EXISTS idx_vulnerabilities_created_at ON vulnerabilities(created_at DESC);

-- Notification Logs
CREATE INDEX IF NOT EXISTS idx_notification_logs_notification_id ON notification_logs(notification_id);
CREATE INDEX IF NOT EXISTS idx_notification_logs_created_at ON notification_logs(created_at);