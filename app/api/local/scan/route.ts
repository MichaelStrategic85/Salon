import { NextResponse } from "next/server";
import { localApiUnavailable } from "@/lib/local/access";
import { processConfiguredFolder } from "@/lib/local/processor";
export const runtime = "nodejs";
export async function POST() { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); try { return NextResponse.json({ result: await processConfiguredFolder() }); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Scan failed." }, { status: 400 }); } }
