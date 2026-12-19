-- Category data was never populated.
BEGIN;
ALTER TABLE "Post" DROP COLUMN IF EXISTS "categoryId";
DROP TABLE IF EXISTS "Category";
COMMIT;
