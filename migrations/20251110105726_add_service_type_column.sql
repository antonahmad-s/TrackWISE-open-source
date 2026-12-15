-- Migration: Add serviceType column to bugs table
-- Date: 2025-11-10
-- Description: Add service_type column to support dynamic service type parameter

-- Add service_type column (nullable to allow existing records)
ALTER TABLE bugs 
ADD COLUMN IF NOT EXISTS service_type TEXT;

-- Create index for performance on service_type queries
CREATE INDEX IF NOT EXISTS idx_bugs_service_type ON bugs(service_type);

-- Add comment
COMMENT ON COLUMN bugs.service_type IS 'Dynamic service type from bug_parameters table';
