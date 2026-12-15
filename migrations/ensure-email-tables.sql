-- Ensure email_provider_settings table exists
CREATE TABLE IF NOT EXISTS "email_provider_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider" varchar(20) DEFAULT 'smtp',
	"smtp_host" varchar(255),
	"smtp_port" integer DEFAULT 587,
	"smtp_secure" boolean DEFAULT false,
	"smtp_user" varchar(255),
	"smtp_pass" varchar(255),
	"api_key" text,
	"mailersend_base_url" varchar(255) DEFAULT 'https://api.mailersend.com/v1',
	"mailersend_from_email" varchar(255),
	"mailersend_from_name" varchar(255) DEFAULT 'TrackWise',
	"mailersend_template_bug_assigned" varchar(255),
	"mailersend_template_bug_status_changed" varchar(255),
	"mailersend_template_bug_commented" varchar(255),
	"mailersend_template_bug_created" varchar(255),
	"mailersend_template_bug_updated" varchar(255),
	"mailersend_template_test_email" varchar(255),
	"from_email" varchar(255),
	"from_name" varchar(255),
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(36)
);

-- Ensure email_templates table exists
CREATE TABLE IF NOT EXISTS "email_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"unified_subject" text DEFAULT 'TrackWISE — Bug Notification: {bug_title}',
	"unified_body" text,
	"unified_text" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(36)
);

-- Add foreign key constraints if they don't exist (optional - can be skipped for simplicity)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'email_provider_settings_updated_by_users_id_fk'
    ) THEN
        BEGIN
            ALTER TABLE "email_provider_settings" 
            ADD CONSTRAINT "email_provider_settings_updated_by_users_id_fk" 
            FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") 
            ON DELETE SET NULL ON UPDATE no action;
        EXCEPTION
            WHEN others THEN
                -- Ignore if constraint cannot be added
                RAISE NOTICE 'Could not add foreign key constraint for email_provider_settings';
        END;
    END IF;
    
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'email_templates_updated_by_users_id_fk'
    ) THEN
        BEGIN
            ALTER TABLE "email_templates" 
            ADD CONSTRAINT "email_templates_updated_by_users_id_fk" 
            FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") 
            ON DELETE SET NULL ON UPDATE no action;
        EXCEPTION
            WHEN others THEN
                -- Ignore if constraint cannot be added
                RAISE NOTICE 'Could not add foreign key constraint for email_templates';
        END;
    END IF;
END $$;

-- Ensure user_notification_preferences table exists
CREATE TABLE IF NOT EXISTS "user_notification_preferences" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(36) NOT NULL UNIQUE,
	"bug_assigned" boolean DEFAULT true,
	"bug_status_changed" boolean DEFAULT true,
	"bug_status_qa_changed" boolean DEFAULT true,
	"bug_commented" boolean DEFAULT true,
	"bug_created" boolean DEFAULT false,
	"bug_updated" boolean DEFAULT false,
	"email_frequency" varchar(20) DEFAULT 'immediate',
	"email_enabled" boolean DEFAULT true,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

-- Add foreign key constraint for user_notification_preferences if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'user_notification_preferences_user_id_users_id_fk'
    ) THEN
        ALTER TABLE "user_notification_preferences" 
        ADD CONSTRAINT "user_notification_preferences_user_id_users_id_fk" 
        FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") 
        ON DELETE CASCADE ON UPDATE no action;
    END IF;
END $$;

-- Success message
SELECT 'Email tables ensured successfully!' as message;
