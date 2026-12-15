-- Ensure bugs.environment accepts parameter-managed values (e.g., TO) instead of being limited by the old enum
DO $$
BEGIN
  -- If the column still uses the old enum type, convert it to text
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'bugs'
      AND column_name = 'environment'
      AND udt_name = 'environment'
  ) THEN
    ALTER TABLE public.bugs ALTER COLUMN environment DROP DEFAULT;
    ALTER TABLE public.bugs
      ALTER COLUMN environment TYPE text USING environment::text;
    ALTER TABLE public.bugs ALTER COLUMN environment SET DEFAULT 'staging';
  END IF;

  -- Best-effort cleanup of the old enum type (ignore if still referenced elsewhere)
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'environment') THEN
    BEGIN
      DROP TYPE public.environment;
    EXCEPTION
      WHEN dependent_objects_still_exist THEN
        NULL;
    END;
  END IF;
END $$;
