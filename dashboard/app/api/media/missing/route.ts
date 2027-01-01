import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { local } from "@/lib/media-local";
import { missingReport, repairMedia, MediaConflict } from "@/lib/missing-media";

export async function POST(req: NextRequest) {
  if (!local(req) || !req.headers.get("origin"))
    return NextResponse.json(
      { message: "Local access required." },
      { status: 403 },
    );
  try {
    const body = await req.json();
    if (body.action === "scan")
      return NextResponse.json(await missingReport(getPool()));
    await repairMedia(getPool(), body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        message:
          error instanceof MediaConflict
            ? error.message
            : "Could not access media. Check Google Drive and scan again.",
      },
      { status: 409 },
    );
  }
}
