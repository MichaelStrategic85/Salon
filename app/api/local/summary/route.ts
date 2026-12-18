import { NextResponse } from "next/server";
import { localApiUnavailable } from "@/lib/local/access";
import { getProcessingSummary } from "@/lib/local/processor";
export const runtime = "nodejs";
export async function GET() { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); return NextResponse.json(await getProcessingSummary()); }
