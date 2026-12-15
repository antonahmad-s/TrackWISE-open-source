-- Fix updated_by column type in email_provider_settings and email_templates
-- The column should be varchar(36) to match users.id type (UUID)

-- Drop existing foreign key constraints if they exist
DO $$ 
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'email_provider_settings_updated_by_users_id_fk'
    ) THEN
        ALTER TABLE "email_provider_settings" 
        DROP CONSTRAINT "email_provider_settings_updated_by_users_id_fk";
        RAISE NOTICE 'Dropped email_provider_settings FK constraint';
    END IF;
    
    IF EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'email_templates_updated_by_users_id_fk'
    ) THEN
        ALTER TABLE "email_templates" 
        DROP CONSTRAINT "email_templates_updated_by_users_id_fk";
        RAISE NOTICE 'Dropped email_templates FK constraint';
    END IF;
END $$;

-- Make sure columns are nullable first (in case they were NOT NULL)
ALTER TABLE "email_provider_settings" 
ALTER COLUMN "updated_by" DROP NOT NULL;

ALTER TABLE "email_templates" 
ALTER COLUMN "updated_by" DROP NOT NULL;

-- Clear any invalid data (in case there are integers or invalid values)
UPDATE "email_provider_settings" SET "updated_by" = NULL WHERE "updated_by" IS NOT NULL AND LENGTH("updated_by") != 36;
UPDATE "email_templates" SET "updated_by" = NULL WHERE "updated_by" IS NOT NULL AND LENGTH("updated_by") != 36;

-- Ensure column type is varchar(36) to match users.id
ALTER TABLE "email_provider_settings" 
ALTER COLUMN "updated_by" TYPE varchar(36);

ALTER TABLE "email_templates" 
ALTER COLUMN "updated_by" TYPE varchar(36);

-- Re-add foreign key constraints
DO $$ 
BEGIN
    BEGIN
        ALTER TABLE "email_provider_settings" 
        ADD CONSTRAINT "email_provider_settings_updated_by_users_id_fk" 
        FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") 
        ON DELETE SET NULL ON UPDATE no action;
        RAISE NOTICE 'Added email_provider_settings FK constraint';
    EXCEPTION
        WHEN others THEN
            RAISE NOTICE 'Could not add FK constraint for email_provider_settings: %', SQLERRM;
    END;
    
    BEGIN
        ALTER TABLE "email_templates" 
        ADD CONSTRAINT "email_templates_updated_by_users_id_fk" 
        FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") 
        ON DELETE SET NULL ON UPDATE no action;
        RAISE NOTICE 'Added email_templates FK constraint';
    EXCEPTION
        WHEN others THEN
            RAISE NOTICE 'Could not add FK constraint for email_templates: %', SQLERRM;
    END;
END $$;

-- Success message
SELECT 'Email tables updated_by column fixed successfully!' as message;
