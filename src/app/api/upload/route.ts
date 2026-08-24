import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 512 * 1024;
const ALLOWED: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};

/**
 * Accepts a data URL and stores it under .data/uploads.
 *
 * Deliberately not written into public/: that directory is a build artefact,
 * so anything added at runtime is easy to lose on redeploy. Files are served
 * back through /api/uploads/[file] instead.
 */
export async function POST(req: NextRequest) {
  try {
    const { dataUrl } = (await req.json()) ?? {};
    const m = /^data:([^;,]+);base64,(.+)$/.exec(String(dataUrl ?? ""));
    if (!m) {
      return NextResponse.json({ error: "Expected a base64 data URL." }, { status: 400 });
    }
    const ext = ALLOWED[m[1].toLowerCase()];
    if (!ext) {
      return NextResponse.json(
        { error: `Unsupported type ${m[1]}. Use PNG, JPG, WEBP, GIF or SVG.` },
        { status: 400 }
      );
    }
    const buf = Buffer.from(m[2], "base64");
    if (buf.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: `Image is ${Math.round(buf.byteLength / 1024)}KB. Keep it under 512KB.` },
        { status: 413 }
      );
    }

    const dir = path.join(process.cwd(), ".data", "uploads");
    await mkdir(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    await writeFile(path.join(dir, name), buf);

    return NextResponse.json({ ok: true, url: `/api/uploads/${name}`, bytes: buf.byteLength });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
