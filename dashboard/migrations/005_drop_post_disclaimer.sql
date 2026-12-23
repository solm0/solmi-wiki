-- The dashboard no longer exposes or exports the legacy disclaimer flag.
-- This is intentionally limited to the dashboard test database.
ALTER TABLE "Post" DROP COLUMN IF EXISTS "disclaimerOn";
