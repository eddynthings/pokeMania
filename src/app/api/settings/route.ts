import { NextRequest, NextResponse } from "next/server";
import type { SettingsPatch } from "@/lib/settings";
import { patchSettings, readSettings } from "./store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Everything the merchant can tune except the release matrix. */
export async function GET() {
  const settings = await readSettings();
  return NextResponse.json({ settings });
}

/** Section level patch. Send only the sections you changed. */
export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as SettingsPatch;
    if (typeof body !== "object" || body === null) {
      return NextResponse.json({ error: "Body must be an object" }, { status: 400 });
    }
    const settings = await patchSettings(body);
    return NextResponse.json({ ok: true, settings });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
