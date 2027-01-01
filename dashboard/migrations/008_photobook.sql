BEGIN;
ALTER TABLE "Media" ADD COLUMN IF NOT EXISTS "excludeFromPhotobook" boolean NOT NULL DEFAULT false;

-- Both legacy component blocks and editor nodes contain arrays of media references.
-- Keep the original legacyContent snapshots untouched.
CREATE OR REPLACE FUNCTION pg_temp.trim_media_refs(doc jsonb) RETURNS jsonb
LANGUAGE plpgsql STRICT AS $$
BEGIN
  IF jsonb_typeof(doc) = 'array' THEN
    RETURN COALESCE((SELECT jsonb_agg(pg_temp.trim_media_refs(elem) ORDER BY pos)
      FROM jsonb_array_elements(doc) WITH ORDINALITY AS a(elem,pos)), '[]'::jsonb);
  ELSIF jsonb_typeof(doc) = 'object' THEN
    IF doc ? 'mediaId' THEN RETURN doc - 'type' - 'isGif'; END IF;
    RETURN COALESCE((SELECT jsonb_object_agg(key,pg_temp.trim_media_refs(value))
      FROM jsonb_each(doc)), '{}'::jsonb);
  END IF;
  RETURN doc;
END;
$$;
UPDATE "Post" SET content=pg_temp.trim_media_refs(content::jsonb)
WHERE jsonb_path_exists(content::jsonb, '$.** ? (exists (@.mediaId) && (exists (@.type) || exists (@.isGif)))');
UPDATE "DashboardPostContent" SET content=pg_temp.trim_media_refs(content::jsonb)
WHERE jsonb_path_exists(content::jsonb, '$.** ? (exists (@.mediaId) && (exists (@.type) || exists (@.isGif)))');
COMMIT;
