import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { local } from "@/lib/media-local";
import { mediaLibrary } from "@/lib/media-library";
import { emptyLocation, validLocation } from "@/lib/photo-location";
import { saveLocations } from "@/lib/photo-sidecars";

const fail = (message: string, status = 400) =>
  NextResponse.json({ message }, { status });
export async function PATCH(req: NextRequest) {
  if (!local(req) || !req.headers.get("origin"))
    return fail("Local access required.", 403);
  const body = await req.json().catch(() => null);
  const patch = body?.patch;
  if (
    !Array.isArray(body?.ids) ||
    !body.ids.length ||
    typeof body.fillOnly !== "boolean" ||
    !patch ||
    !Object.keys(patch).length ||
    Object.keys(patch).some((k) => k !== "country" && k !== "city") ||
    !validLocation({ ...emptyLocation, ...patch })
  )
    return fail("Select images and enter a valid location.");
  if (patch.city) patch.city = patch.city.trim().normalize();
  try {
    const ids = [...new Set<string>(body.ids)];
    const { assets, groups } = await mediaLibrary(getPool());
    const available = new Set(groups.flatMap((g) => g.ids));
    for (const a of assets) if (a.excludeFromPhotobook) available.delete(a.id);
    if (ids.some((id) => !available.has(id)))
      return fail(
        "The selection changed. Reload the photobook and try again.",
        409,
      );
    const changes = await saveLocations(ids, patch, body.fillOnly);
    return NextResponse.json({ changes });
  } catch {
    return fail(
      "Could not finish saving. Check Google Drive and reload to review the selected photos.",
      500,
    );
  }
}
