-- Dates become real timestamps (timestamptz) or days (date), and JSON details become jsonb, so the database can sort,
-- compare and query them properly. Existing values are ISO-8601 text and JSON text, which convert as they are.

ALTER TABLE profiles          ALTER COLUMN created_at    TYPE TIMESTAMPTZ USING created_at::timestamptz,
                              ALTER COLUMN last_login_at TYPE TIMESTAMPTZ USING last_login_at::timestamptz;
ALTER TABLE legal_acceptance  ALTER COLUMN accepted_at   TYPE TIMESTAMPTZ USING accepted_at::timestamptz;
ALTER TABLE api_keys          ALTER COLUMN created_at    TYPE TIMESTAMPTZ USING created_at::timestamptz,
                              ALTER COLUMN last_used_at  TYPE TIMESTAMPTZ USING last_used_at::timestamptz;
ALTER TABLE audit             ALTER COLUMN at            TYPE TIMESTAMPTZ USING at::timestamptz;
ALTER TABLE outbox            ALTER COLUMN at            TYPE TIMESTAMPTZ USING at::timestamptz;
ALTER TABLE invasive_species  ALTER COLUMN created_at    TYPE TIMESTAMPTZ USING created_at::timestamptz,
                              ALTER COLUMN updated_at    TYPE TIMESTAMPTZ USING updated_at::timestamptz,
                              ALTER COLUMN details       TYPE JSONB       USING details::jsonb;
ALTER TABLE native_plants     ALTER COLUMN updated_at    TYPE TIMESTAMPTZ USING updated_at::timestamptz,
                              ALTER COLUMN details       TYPE JSONB       USING details::jsonb;
ALTER TABLE scans             ALTER COLUMN created_at    TYPE TIMESTAMPTZ USING created_at::timestamptz,
                              ALTER COLUMN alternatives  DROP DEFAULT;
ALTER TABLE scans             ALTER COLUMN alternatives  TYPE JSONB       USING alternatives::jsonb,
                              ALTER COLUMN alternatives  SET DEFAULT '[]'::jsonb;
ALTER TABLE scan_quota        ALTER COLUMN day           TYPE DATE        USING day::date;
ALTER TABLE plantnet_usage    ALTER COLUMN day           TYPE DATE        USING day::date;
ALTER TABLE llm_usage         ALTER COLUMN at            TYPE TIMESTAMPTZ USING at::timestamptz;
ALTER TABLE llm_drafts        ALTER COLUMN created_at    TYPE TIMESTAMPTZ USING created_at::timestamptz,
                              ALTER COLUMN draft         TYPE JSONB       USING draft::jsonb;
ALTER TABLE demo_sessions     ALTER COLUMN expires_at    TYPE TIMESTAMPTZ USING expires_at::timestamptz;
