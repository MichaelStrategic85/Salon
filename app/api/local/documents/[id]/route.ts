import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { localApiUnavailable } from "@/lib/local/access";
import { getDocumentPath } from "@/lib/local/processor";
export const runtime = "nodejs";
const mimeTypes: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".pdf": "application/pdf" };
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 });
  const document = await getDocumentPath((await params).id);
  if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });
  try { return new NextResponse(await readFile(document.source_path), { headers: { "Content-Type": mimeTypes[path.extname(document.filename).toLowerCase()] ?? "application/octet-stream", "Content-Disposition": `inline; filename=\"${document.filename.replaceAll('"', "")}\"` } }); }
  catch { return NextResponse.json({ error: "The local source file is no longer available." }, { status: 404 }); }
}
