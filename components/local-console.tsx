"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, FileScan, LoaderCircle, Send, Upload } from "lucide-react";
import { format } from "date-fns";

type Summary = { documents: number; processed: number; failed: number; pendingRevenue: number; pendingExpenses: number; recentLogs: { event_type: string; message: string; created_at: string }[] };

async function request(path: string, options?: RequestInit) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "The local action could not be completed.");
  return body;
}

export function LocalConsole() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [message, setMessage] = useState("Configure your local folder, then scan for new documents.");
  const [working, setWorking] = useState<"scan" | "publish" | null>(null);
  const refresh = useCallback(async () => { try { setSummary(await request("/api/local/summary")); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to read local processing status."); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const run = async (action: "scan" | "publish") => {
    setWorking(action);
    try {
      const response = await request(action === "scan" ? "/api/local/scan" : "/api/local/publish", { method: "POST" });
      setMessage(action === "scan" ? `Scan complete: ${response.result.processed} processed, ${response.result.duplicates} duplicate(s), ${response.result.failed} failed.` : `Published ${response.data.summary.transactionCount} approved transaction(s) to the aggregate dashboard dataset.`);
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Action failed."); }
    finally { setWorking(null); }
  };
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-3"><button className="button" disabled={!!working} onClick={() => void run("scan")}>{working === "scan" ? <LoaderCircle className="animate-spin" size={16} /> : <FileScan size={16} />} Scan & process new files</button><button className="button secondary" disabled={!!working} onClick={() => void run("publish")}>{working === "publish" ? <LoaderCircle className="animate-spin" size={16} /> : <Send size={16} />} Publish approved aggregate</button></div>
    <p className="rounded-xl border border-[#d4e8df] bg-[#eaf7f1] p-3 text-sm text-[#286157]">{message}</p>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Source documents" value={summary?.documents ?? "—"} /><Stat label="Documents processed" value={summary?.processed ?? "—"} /><Stat label="Revenue awaiting review" value={summary?.pendingRevenue ?? "—"} /><Stat label="Expenses awaiting review" value={summary?.pendingExpenses ?? "—"} tone="warn" />
    </div>
    <section className="panel overflow-hidden"><div className="flex items-center gap-2 p-5"><Upload size={18} className="text-[var(--teal)]" /><div><p className="section-title">Processing log</p><p className="mt-1 text-sm muted">Duplicate documents are fingerprinted and skipped automatically.</p></div></div>{summary?.recentLogs.length ? <ul className="divide-y divide-[#edf1f0]">{summary.recentLogs.map((item, index) => <li key={`${item.created_at}-${index}`} className="flex gap-3 px-5 py-3 text-sm"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--teal)]" /><span className="flex-1">{item.message}</span><time className="shrink-0 text-xs muted">{format(new Date(item.created_at), "d MMM, HH:mm")}</time></li>)}</ul> : <div className="empty">No local processing events yet.</div>}</section>
  </div>;
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: "warn" }) { return <section className="panel metric"><p className="text-sm muted">{label}</p><p className="metric-value">{value}</p>{tone && <p className="mt-2 flex gap-1 text-xs text-[#8a5c16]"><CircleAlert size={13} /> Needs action</p>}</section>; }
