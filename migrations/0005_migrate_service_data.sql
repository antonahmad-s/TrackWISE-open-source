-- Migration script to safely migrate server data to service before dropping the column
-- This should be run before applying the main migration

-- First, check if the server column exists and copy its data to service if service is empty
-- Note: This is a safe migration that won't overwrite existing service data
DO $$
BEGIN
    -- Only proceed if server column exists
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'bugs' AND column_name = 'server'
    ) THEN
        -- Update service column with server data where service might be empty or needs migration
        -- This is a safety measure to preserve any existing server data
        UPDATE bugs 
        SET service = COALESCE(service, server)
        WHERE server IS NOT NULL;
        
        RAISE NOTICE 'Server data migrated to service column successfully';
    END IF;
END $$;
