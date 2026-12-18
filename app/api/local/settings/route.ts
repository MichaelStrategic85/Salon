import { NextResponse } from "next/server";
import { z } from "zod";
import { localApiUnavailable } from "@/lib/local/access";
import { getSettings, saveSettings } from "@/lib/local/config";
export const runtime = "nodejs";
const settingsSchema = z.object({ sourceFolder: z.string().min(1).max(1000).optional(), revenueFilePatterns: z.array(z.string().min(1)).optional(), expenseFilePatterns: z.array(z.string().min(1)).optional(), expenseCategories: z.array(z.string().min(1)).optional(), employeeMappings: z.record(z.string().min(1), z.string().min(1)).optional(), treatmentMappings: z.record(z.string().min(1), z.string().min(1)).optional(), ownershipTakeoverDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), timingExceptionEndsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export async function GET() { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); return NextResponse.json(await getSettings()); }
export async function PATCH(request: Request) { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); try { return NextResponse.json(await saveSettings(settingsSchema.parse(await request.json()))); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Settings update failed." }, { status: 400 }); } }
