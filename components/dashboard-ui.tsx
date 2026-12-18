import { ArrowDownRight, ArrowUpRight, Info } from "lucide-react";
import { cn, formatMoney } from "@/lib/utils";

export function MetricCard({ label, cents, detail, tone = "neutral" }: { label: string; cents: number; detail?: string; tone?: "neutral" | "positive" | "negative" }) {
  return <section className="panel metric">
    <p className="text-sm font-medium muted">{label}</p>
    <p className={cn("metric-value", tone === "positive" && "text-[var(--teal)]", tone === "negative" && "text-[var(--coral)]")}>{formatMoney(cents)}</p>
    {detail && <p className="mt-2 flex items-center gap-1 text-xs muted">{tone === "positive" ? <ArrowUpRight size={13} className="text-[var(--teal)]" /> : tone === "negative" ? <ArrowDownRight size={13} className="text-[var(--coral)]" /> : <Info size={13} />}{detail}</p>}
  </section>;
}

export function EmptyData({ children = "There is no approved data for this view yet." }: { children?: React.ReactNode }) {
  return <div className="empty"><div><Info className="mx-auto mb-3 text-[var(--teal)]" size={25} /><p>{children}</p></div></div>;
}

export function StatusTag({ status }: { status: string }) {
  return <span className={cn("tag", status)}>{status.replaceAll("_", " ")}</span>;
}
