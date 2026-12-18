import { NextResponse } from "next/server";
import { localApiUnavailable } from "@/lib/local/access";
import { publishDashboardData } from "@/lib/local/publisher";
export const runtime = "nodejs";
export async function POST() { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); try { return NextResponse.json({ data: await publishDashboardData() }); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Publishing failed." }, { status: 400 }); } }
