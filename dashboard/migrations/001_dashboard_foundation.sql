-- Apply to solmi_wiki_test first. Do not run against the original Keystone DB
-- until the migration report has been reviewed.

CREATE TABLE IF NOT EXISTS "Category" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "Category_name_unique" UNIQUE ("name")
);

ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "categoryId" TEXT REFERENCES "Category"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "Post_categoryId_idx" ON "Post"("categoryId");

-- Keep new dashboard metadata separate until Keystone retirement. This permits
-- both applications to read the copied database during the transition.
CREATE TABLE IF NOT EXISTS "DashboardPostMeta" (
  "postId" TEXT PRIMARY KEY REFERENCES "Post"("id") ON DELETE CASCADE,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The first conversion is non-destructive: legacy JSON remains in Post.content.
CREATE TABLE IF NOT EXISTS "DashboardPostContent" (
  "postId" TEXT PRIMARY KEY REFERENCES "Post"("id") ON DELETE CASCADE,
  "contentVersion" INTEGER NOT NULL DEFAULT 2 CHECK ("contentVersion" = 2),
  "content" JSONB NOT NULL,
  "legacyContent" JSONB NOT NULL,
  "warnings" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "convertedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
