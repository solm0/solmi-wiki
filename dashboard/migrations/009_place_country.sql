ALTER TABLE "Place" ADD COLUMN IF NOT EXISTS "country" text
  CHECK ("country" ~ '^[A-Z]{2}$');
