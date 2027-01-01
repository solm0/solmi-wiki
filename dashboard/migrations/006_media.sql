CREATE TABLE IF NOT EXISTS "Media" (
  id uuid PRIMARY KEY,
  "relativePath" text NOT NULL UNIQUE,
  "homePostId" text,
  "originalName" text NOT NULL,
  "legacyPublicId" text UNIQUE,
  "sourceMediaId" uuid REFERENCES "Media"(id),
  kind text NOT NULL CHECK (kind IN ('image','video','audio')),
  checksum text NOT NULL,
  size bigint NOT NULL,
  "mtimeMs" double precision NOT NULL,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','missing','archived')),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS media_checksum ON "Media"(checksum);
