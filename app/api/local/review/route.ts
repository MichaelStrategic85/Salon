import { NextResponse } from "next/server";
import { z } from "zod";
import { localApiUnavailable } from "@/lib/local/access";
import { getReviewQueue } from "@/lib/local/processor";
import { createReviewRecord, reviewRecord } from "@/lib/local/review";
export const runtime = "nodejs";
const bodySchema = z.object({ type: z.enum(["revenue", "expense"]), id: z.string().min(1), action: z.enum(["approve", "reject", "correct"]), changes: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).optional() });
const createSchema = z.object({ type: z.enum(["revenue", "expense"]), documentId: z.string().min(1), fields: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) });
export async function GET() { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); return NextResponse.json(await getReviewQueue()); }
export async function POST(request: Request) { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); try { return NextResponse.json(await createReviewRecord(createSchema.parse(await request.json())), { status: 201 }); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Manual entry failed." }, { status: 400 }); } }
export async function PATCH(request: Request) { if (localApiUnavailable()) return NextResponse.json({ error: "Not available." }, { status: 404 }); try { return NextResponse.json(await reviewRecord(bodySchema.parse(await request.json()))); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Review update failed." }, { status: 400 }); } }
