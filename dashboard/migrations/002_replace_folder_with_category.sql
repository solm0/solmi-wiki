-- Apply only to the test copy that received migration 001 before the Folder
-- design was removed. The original Keystone database is not a target.

DROP TABLE IF EXISTS "Folder" CASCADE;
ALTER TABLE "DashboardPostMeta" DROP COLUMN IF EXISTS "folderId";
ALTER TABLE "DashboardPostMeta" DROP COLUMN IF EXISTS "sortKey";

CREATE TABLE IF NOT EXISTS "Category" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "categoryId" TEXT REFERENCES "Category"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "Post_categoryId_idx" ON "Post"("categoryId");
