-- Apply to solmi_wiki_test before the production database.
-- This preserves the legacy Keystone relation table during the transition.

BEGIN;

ALTER TABLE "Post"
  ADD COLUMN IF NOT EXISTS "parentPostId" TEXT,
  ADD COLUMN IF NOT EXISTS "childOrder" INTEGER;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "_Post_backlinks"
    GROUP BY "A"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot migrate Post links: a child has more than one parent.';
  END IF;

  IF EXISTS (SELECT 1 FROM "_Post_backlinks" WHERE "A" = "B") THEN
    RAISE EXCEPTION 'Cannot migrate Post links: a post cannot be its own parent.';
  END IF;
END $$;

-- In Keystone's self-relation table, B is the authored `links` side (parent)
-- and A is the derived `backlinks` side (child).
UPDATE "Post" child
SET "parentPostId" = relation."B"
FROM "_Post_backlinks" relation
WHERE relation."A" = child."id";

DO $$
BEGIN
  IF EXISTS (
    WITH RECURSIVE walk AS (
      SELECT p."id" AS start_id, p."parentPostId" AS parent_id, ARRAY[p."id"] AS path, false AS cycle
      FROM "Post" p
      WHERE p."parentPostId" IS NOT NULL
      UNION ALL
      SELECT walk.start_id, parent."parentPostId", walk.path || parent."id", parent."id" = ANY(walk.path)
      FROM walk
      JOIN "Post" parent ON parent."id" = walk.parent_id
      WHERE walk.parent_id IS NOT NULL AND NOT walk.cycle
    )
    SELECT 1 FROM walk WHERE cycle
  ) THEN
    RAISE EXCEPTION 'Cannot migrate Post links: a parent-child cycle exists.';
  END IF;
END $$;

-- The old order was the child position. Fill every sibling position deterministically,
-- including legacy null or duplicate values.
WITH numbered_children AS (
  SELECT "id", row_number() OVER (
    PARTITION BY "parentPostId"
    ORDER BY "order" NULLS LAST, "id"
  ) - 1 AS position
  FROM "Post"
  WHERE "parentPostId" IS NOT NULL
)
UPDATE "Post" child
SET "childOrder" = numbered_children.position
FROM numbered_children
WHERE child."id" = numbered_children."id";

ALTER TABLE "Post"
  DROP CONSTRAINT IF EXISTS "Post_parentPostId_fkey",
  ADD CONSTRAINT "Post_parentPostId_fkey"
    FOREIGN KEY ("parentPostId") REFERENCES "Post"("id") ON DELETE RESTRICT,
  DROP CONSTRAINT IF EXISTS "Post_parentPostId_not_self",
  ADD CONSTRAINT "Post_parentPostId_not_self"
    CHECK ("parentPostId" IS NULL OR "parentPostId" <> "id");

CREATE INDEX IF NOT EXISTS "Post_parentPostId_childOrder_idx"
  ON "Post" ("parentPostId", "childOrder");

COMMIT;
