"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, LoaderCircle, PencilLine, ThumbsDown, ThumbsUp } from "lucide-react";
import { StatusTag } from "@/components/dashboard-ui";

type RecordItem = Record<string, unknown> & { id: string; document_id: string; filename: string; review_status: string; amount_cents: number | null };
type SourceDocument = { id: string; filename: string; document_type: "revenue" | "expense" | "unknown" };
type Queue = { revenue: RecordItem[]; expenses: RecordItem[]; documents: SourceDocument[] };

async function api(path: string, options?: RequestInit) { const response = await fetch(path, options); const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.error || "The review action failed."); return body; }

export function LocalReview() {
  const [queue, setQueue] = useState<Queue>({ revenue: [], expenses: [], documents: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => { setLoading(true); try { setQueue(await api("/api/local/review")); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Could not read review queue."); } finally { setLoading(false); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return <div className="space-y-6">
    <div className="rounded-xl border border-[#f0d69e] bg-[#fff7e6] p-4 text-sm text-[#765721]">Pages whose rows match their own written totals are approved automatically. Anything marked "Check" needs you to compare it with the original, correct it and approve it. Approved records are never silently overwritten.</div>
    {error && <p className="rounded-xl bg-[#fde5e1] p-3 text-sm text-[#a33e35]">{error}</p>}
    <ManualEntry documents={queue.documents} onCreated={refresh} />
    <ReviewTable title="Revenue transaction review" type="revenue" rows={queue.revenue} loading={loading} onChanged={refresh} />
    <ReviewTable title="Expense entry review" type="expense" rows={queue.expenses} loading={loading} onChanged={refresh} />
  </div>;
}

function ManualEntry({ documents, onCreated }: { documents: SourceDocument[]; onCreated: () => Promise<void> }) {
  const [type, setType] = useState<"revenue" | "expense">("revenue"); const [documentId, setDocumentId] = useState(""); const [date, setDate] = useState(""); const [description, setDescription] = useState(""); const [secondary, setSecondary] = useState(""); const [amount, setAmount] = useState(""); const [message, setMessage] = useState(""); const [saving, setSaving] = useState(false);
  const allowedDocuments = documents.filter((document) => document.document_type === type || document.document_type === "unknown");
  const submit = async () => { setSaving(true); try { const fields = type === "revenue" ? { transaction_date: date, treatment_name: description, employee_name: secondary, amount_cents: amount, notes: "Manually transcribed from source document" } : { expense_date: date, description, category: secondary, amount_cents: amount, notes: "Manually transcribed from source document" }; await api("/api/local/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, documentId, fields }) }); setMessage("Manual entry added as Pending Review. Approve it explicitly in the table below."); setDate(""); setDescription(""); setSecondary(""); setAmount(""); await onCreated(); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not add manual entry."); } finally { setSaving(false); } };
  return <section className="panel p-5"><p className="section-title">Add a manual entry</p><p className="mt-1 text-sm muted">Use this when handwriting could not be extracted. Every entry must remain linked to its original local document.</p>{documents.length ? <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"><label className="text-xs muted">Record type<select className="field mt-1" value={type} onChange={(event) => { setType(event.target.value as "revenue" | "expense"); setDocumentId(""); }}><option value="revenue">Revenue treatment</option><option value="expense">Expense</option></select></label><label className="text-xs muted">Original document<select className="field mt-1" value={documentId} onChange={(event) => setDocumentId(event.target.value)}><option value="">Select source document</option>{allowedDocuments.map((document) => <option key={document.id} value={document.id}>{document.filename}</option>)}</select></label><label className="text-xs muted">Date<input className="field mt-1" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label className="text-xs muted">{type === "revenue" ? "Treatment" : "Description"}<input className="field mt-1" value={description} onChange={(event) => setDescription(event.target.value)} /></label><label className="text-xs muted">{type === "revenue" ? "Employee" : "Expense category"}<input className="field mt-1" value={secondary} onChange={(event) => setSecondary(event.target.value)} /></label><label className="text-xs muted">Amount AED<input className="field mt-1" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label></div> : <p className="mt-4 text-sm text-[#8a5c16]">Scan at least one source document before adding a manual entry.</p>}<div className="mt-4 flex flex-wrap items-center gap-3"><button className="button" disabled={saving || !documents.length} onClick={() => void submit()}>{saving ? <LoaderCircle size={16} className="animate-spin" /> : <PencilLine size={16} />} Add pending-review entry</button>{message && <span className="text-sm muted">{message}</span>}</div></section>;
}

function ReviewTable({ title, type, rows, loading, onChanged }: { title: string; type: "revenue" | "expense"; rows: RecordItem[]; loading: boolean; onChanged: () => Promise<void> }) {
  return <section className="panel overflow-hidden"><div className="flex items-center justify-between p-5"><div><p className="section-title">{title}</p><p className="mt-1 text-sm muted">Editable values are captured in the correction history.</p></div><span className="tag pending_review">{rows.length} record(s)</span></div>{loading ? <div className="empty"><LoaderCircle className="animate-spin" /></div> : rows.length ? <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Source</th><th>{type === "revenue" ? "Date / employee" : "Date / category"}</th><th>{type === "revenue" ? "Treatment" : "Description"}</th><th>Amount AED</th><th>Status</th><th>Review</th></tr></thead><tbody>{rows.map((row) => <ReviewRow key={row.id} row={row} type={type} onChanged={onChanged} />)}</tbody></table></div> : <div className="empty">Nothing waiting in this review queue.</div>}</section>;
}

function ReviewRow({ row, type, onChanged }: { row: RecordItem; type: "revenue" | "expense"; onChanged: () => Promise<void> }) {
  const dateKey = type === "revenue" ? "transaction_date" : "expense_date";
  const labelKey = type === "revenue" ? "treatment_name" : "description";
  const secondaryKey = type === "revenue" ? "employee_name" : "category";
  const [date, setDate] = useState(String(row[dateKey] ?? ""));
  const [label, setLabel] = useState(String(row[labelKey] ?? ""));
  const [secondary, setSecondary] = useState(String(row[secondaryKey] ?? ""));
  const [amount, setAmount] = useState(row.amount_cents === null ? "" : String(Number(row.amount_cents) / 100));
  const [working, setWorking] = useState(false);
  const submit = async (action: "approve" | "reject" | "correct") => { setWorking(true); try { await api("/api/local/review", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, id: row.id, action, changes: action === "reject" ? {} : { [dateKey]: date, [labelKey]: label, [secondaryKey]: secondary, amount_cents: amount } }) }); await onChanged(); } finally { setWorking(false); } };
  return <tr><td><a className="inline-flex items-center gap-1 text-[var(--teal)] underline" target="_blank" href={`/api/local/documents/${row.document_id}`}>{row.filename}<ExternalLink size={12} /></a><p className="mt-1 max-w-52 text-xs muted">{String(row.notes ?? row.extraction_notes ?? "")}</p></td><td><input className="field min-w-30" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><input className="field mt-1 min-w-30" placeholder={type === "revenue" ? "Employee" : "Category"} value={secondary} onChange={(e) => setSecondary(e.target.value)} /></td><td><input className="field min-w-42" placeholder={type === "revenue" ? "Treatment" : "Description"} value={label} onChange={(e) => setLabel(e.target.value)} /></td><td><input className="field w-24" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></td><td><StatusTag status={row.review_status} /></td><td><div className="flex gap-1"><button title="Approve" className="button px-2" disabled={working} onClick={() => void submit("approve")}>{working ? <LoaderCircle size={15} className="animate-spin" /> : <ThumbsUp size={15} />}</button><button title="Requires correction" className="button secondary px-2" disabled={working} onClick={() => void submit("correct")}><PencilLine size={15} /></button><button title="Reject" className="button danger px-2" disabled={working} onClick={() => void submit("reject")}><ThumbsDown size={15} /></button></div></td></tr>;
}
