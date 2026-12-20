"use client";

import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarRange, Download, FileSpreadsheet, Filter, Landmark, Printer, TrendingUp } from "lucide-react";
import type { PublicDashboardData } from "@/lib/public-data";
import { formatMoney, formatPercent } from "@/lib/utils";
import { EmptyData, MetricCard } from "@/components/dashboard-ui";

type View = "overview" | "revenue" | "expenses" | "treatments" | "calendar";
const palette = ["#127a70", "#c99942", "#e77960", "#547dba", "#7a5b91", "#75a66d"];

function exportCsv(data: PublicDashboardData) {
  const rows = ["date,revenue_aed,expenses_aed,transactions", ...data.daily.map((day) => `${day.date},${(day.revenueCents / 100).toFixed(2)},${(day.expenseCents / 100).toFixed(2)},${day.transactionCount}`)];
  const href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
  const link = document.createElement("a"); link.href = href; link.download = "krg-salon-aggregated-report.csv"; link.click(); URL.revokeObjectURL(href);
}

function exportExcel(data: PublicDashboardData) {
  const rows = data.daily.map((day) => `<tr><td>${day.date}</td><td>${(day.revenueCents / 100).toFixed(2)}</td><td>${(day.expenseCents / 100).toFixed(2)}</td><td>${day.transactionCount}</td></tr>`).join("");
  const workbook = `<!doctype html><html><head><meta charset="utf-8"></head><body><table><thead><tr><th>Date</th><th>Revenue AED</th><th>Expenses AED</th><th>Treatments</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
  const href = URL.createObjectURL(new Blob([workbook], { type: "application/vnd.ms-excel" }));
  const link = document.createElement("a"); link.href = href; link.download = "krg-salon-aggregated-report.xls"; link.click(); URL.revokeObjectURL(href);
}

export function PublicAnalytics({ data, view }: { data: PublicDashboardData; view: View }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [month, setMonth] = useState("");
  const [weekday, setWeekday] = useState("");
  const scoped = useMemo(() => {
    const daily = data.daily.filter((day) => (!from || day.date >= from) && (!to || day.date <= to) && (!month || day.date.startsWith(month)) && (!weekday || new Date(`${day.date}T00:00:00`).getDay() === Number(weekday)));
    const revenueCents = daily.reduce((total, day) => total + day.revenueCents, 0);
    const expenseCents = daily.reduce((total, day) => total + day.expenseCents, 0);
    const transactionCount = daily.reduce((total, day) => total + day.transactionCount, 0);
    return { daily, revenueCents, expenseCents, transactionCount, operatingResultCents: revenueCents - expenseCents };
  }, [data.daily, from, to, month, weekday]);
  const hasData = scoped.daily.length > 0;
  const title = { overview: "Executive overview", revenue: "Revenue analytics", expenses: "Expense analytics", treatments: "Treatment analytics", calendar: "Calendar reporting" }[view];
  const subtitle = view === "overview" ? "Approved financial intelligence, ready for a clear decision." : "All figures respond to the selected reporting period.";

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="eyebrow">KRG Ladies Salon · Dubai</p><h1 className="font-display mt-1 text-4xl font-bold tracking-tight">{title}</h1><p className="mt-2 max-w-xl text-sm muted">{subtitle}</p></div>
      <div className="no-print flex flex-wrap gap-2"><button className="button secondary" onClick={() => exportCsv(data)}><Download size={16} /> CSV</button><button className="button secondary" onClick={() => exportExcel(data)}><FileSpreadsheet size={16} /> Excel</button><button className="button secondary" onClick={() => window.print()}><Printer size={16} /> Print / PDF</button></div>
    </header>
    {data.notice && <div className="rounded-xl border border-[#d4e8df] bg-[#eaf7f1] px-4 py-3 text-sm text-[#286157]">{data.notice}</div>}
    <AwaitingReview waiting={data.awaitingReview} />
    <section className="panel flex flex-wrap items-end gap-3 p-4">
      <span className="flex items-center gap-2 text-sm font-bold"><Filter size={16} className="text-[var(--teal)]" /> Reporting period</span>
      <label className="text-xs muted">From<input type="date" className="field mt-1 block" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label className="text-xs muted">To<input type="date" className="field mt-1 block" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <label className="text-xs muted">Month / year<input type="month" className="field mt-1 block" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
      <label className="text-xs muted">Weekday<select className="field mt-1 block" value={weekday} onChange={(event) => setWeekday(event.target.value)}><option value="">All days</option><option value="0">Sunday</option><option value="1">Monday</option><option value="2">Tuesday</option><option value="3">Wednesday</option><option value="4">Thursday</option><option value="5">Friday</option><option value="6">Saturday</option></select></label>
      {(from || to || month || weekday) && <button className="button secondary" onClick={() => { setFrom(""); setTo(""); setMonth(""); setWeekday(""); }}>Clear</button>}
    </section>
    {view === "overview" && <Overview data={data} scoped={scoped} hasData={hasData} />}
    {view === "revenue" && <Revenue data={data} scoped={scoped} hasData={hasData} />}
    {view === "expenses" && <Expenses data={data} scoped={scoped} hasData={hasData} />}
    {view === "treatments" && <Treatments data={data} hasData={data.treatments.length > 0} />}
    {view === "calendar" && <Calendar data={data} scoped={scoped} hasData={hasData} />}
  </div>;
}

const shortDate = (date: string) => format(parseISO(date), "d MMM");
const collected = (day: PublicDashboardData["daily"][number]) => day.revenueCents + day.vatCents;

function AwaitingReview({ waiting }: { waiting: PublicDashboardData["awaitingReview"] }) {
  const parts = [
    waiting.dates.length ? `${waiting.dates.length} day(s) of sales (${waiting.dates.map(shortDate).join(", ")})` : "",
    waiting.undatedPages ? `${waiting.undatedPages} sales page(s) without a readable date` : "",
    waiting.expenseEntries ? `${waiting.expenseEntries} expense entries` : "",
  ].filter(Boolean);
  return parts.length ? <div className="rounded-xl border border-[#f0d69e] bg-[#fff7e6] px-4 py-3 text-sm text-[#765721]">Not included in these figures until checked: {parts.join("; ")}.</div> : null;
}

function LatestDay({ daily }: { daily: PublicDashboardData["daily"] }) {
  const day = daily.filter((item) => item.transactionCount > 0).at(-1);
  if (!day) return null;
  const items = [["Cash", day.cashCents], ["Card", day.cardCents], ["ClassPass / transfer", day.otherCents], ["Revenue", day.revenueCents], ["VAT collected", day.vatCents], ["Total taken", collected(day)]] as const;
  return <section className="panel p-5"><p className="section-title">Latest recorded day: {format(parseISO(day.date), "EEEE, d MMMM yyyy")}</p><p className="mt-1 text-sm muted">{day.transactionCount} treatments. VAT is shown separately and is not counted as revenue.</p><dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">{items.map(([label, value]) => <div key={label}><dt className="text-xs muted">{label}</dt><dd className="mt-1 font-bold">{formatMoney(value)}</dd></div>)}</dl></section>;
}

function Overview({ data, scoped, hasData }: { data: PublicDashboardData; scoped: { revenueCents: number; expenseCents: number; transactionCount: number; operatingResultCents: number; daily: PublicDashboardData["daily"] }; hasData: boolean }) {
  return <>
    <LatestDay daily={scoped.daily} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Approved revenue" cents={scoped.revenueCents} detail={`${scoped.transactionCount} treatment records`} tone="positive" />
      <MetricCard label="Operating expenses" cents={scoped.expenseCents} detail="Approved operating entries" tone="negative" />
      <MetricCard label="Net operating result" cents={scoped.operatingResultCents} detail="Management reporting, not audited profit" tone={scoped.operatingResultCents >= 0 ? "positive" : "negative"} />
      <MetricCard label="Average transaction" cents={scoped.transactionCount ? Math.round(scoped.revenueCents / scoped.transactionCount) : 0} detail={`Expense-to-revenue ${formatPercent(scoped.revenueCents ? scoped.expenseCents / scoped.revenueCents * 100 : null)}`} />
    </div>
    <section className="panel overflow-hidden"><div className="flex items-center justify-between p-5"><div><p className="section-title">Cash movement</p><p className="mt-1 text-sm muted">Revenue and expenses by approved-record date.</p></div><Landmark className="text-[var(--teal)]" /></div>{hasData ? <RevenueExpenseChart daily={scoped.daily} /> : <EmptyData />}</section>
    <section className="grid gap-5 xl:grid-cols-2"><CategoryPanel categories={data.expenseCategories} /><TreatmentPanel treatments={data.treatments.slice(0, 5)} /></section>
  </>;
}

function Revenue({ data, scoped, hasData }: { data: PublicDashboardData; scoped: { revenueCents: number; transactionCount: number; daily: PublicDashboardData["daily"] }; hasData: boolean }) {
  return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-3"><MetricCard label="Revenue" cents={scoped.revenueCents} detail="Approved treatments only" tone="positive" /><MetricCard label="Daily average" cents={scoped.daily.length ? Math.round(scoped.revenueCents / scoped.daily.length) : 0} detail={`${scoped.daily.length} active day(s)`} /><MetricCard label="Average transaction" cents={scoped.transactionCount ? Math.round(scoped.revenueCents / scoped.transactionCount) : 0} detail={`${scoped.transactionCount} transactions`} /></div><section className="panel overflow-hidden"><div className="p-5"><p className="section-title">Daily revenue</p></div>{hasData ? <RevenueChart daily={scoped.daily} /> : <EmptyData />}</section><TreatmentPanel treatments={data.treatments} /></div>;
}

function Expenses({ data, scoped, hasData }: { data: PublicDashboardData; scoped: { expenseCents: number; revenueCents: number; daily: PublicDashboardData["daily"] }; hasData: boolean }) {
  return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-3"><MetricCard label="Operating expenses" cents={scoped.expenseCents} detail="Approved expense records" tone="negative" /><MetricCard label="Expense-to-revenue" cents={0} detail={formatPercent(scoped.revenueCents ? scoped.expenseCents / scoped.revenueCents * 100 : null)} /><MetricCard label="Active expense days" cents={0} detail={`${scoped.daily.filter((day) => day.expenseCents > 0).length} day(s)`} /></div><section className="grid gap-5 xl:grid-cols-2"><CategoryPanel categories={data.expenseCategories} /><section className="panel overflow-hidden"><div className="p-5"><p className="section-title">Expense trend</p></div>{hasData ? <ExpenseChart daily={scoped.daily} /> : <EmptyData />}</section></section></div>;
}

function Treatments({ data, hasData }: { data: PublicDashboardData; hasData: boolean }) { return <section className="panel overflow-hidden"><div className="flex items-center justify-between p-5"><div><p className="section-title">Treatment performance</p><p className="mt-1 text-sm muted">Duration excludes records with incomplete or invalid timings.</p></div><TrendingUp className="text-[var(--teal)]" /></div>{hasData ? <TreatmentTable treatments={data.treatments} /> : <EmptyData />}</section>; }

function Calendar({ data, scoped, hasData }: { data: PublicDashboardData; scoped: { daily: PublicDashboardData["daily"] }; hasData: boolean }) { return <section className="panel overflow-hidden"><div className="p-5"><p className="section-title">Daily calendar ledger</p><p className="mt-1 text-sm muted">Newest day first. Source images and individual entries remain local.</p></div>{hasData ? <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Date</th><th>Treatments</th><th>Cash</th><th>Card</th><th>ClassPass / transfer</th><th>Revenue</th><th>VAT</th><th>Total taken</th><th>Expenses</th><th>Operating result</th></tr></thead><tbody>{[...scoped.daily].reverse().map((day) => <tr key={day.date}><td><CalendarRange size={14} className="mr-2 inline text-[var(--teal)]" />{format(parseISO(day.date), "EEE, d MMM yyyy")}</td><td>{day.transactionCount}</td><td>{formatMoney(day.cashCents)}</td><td>{formatMoney(day.cardCents)}</td><td>{formatMoney(day.otherCents)}</td><td>{formatMoney(day.revenueCents)}</td><td>{formatMoney(day.vatCents)}</td><td>{formatMoney(collected(day))}</td><td>{formatMoney(day.expenseCents)}</td><td className={day.revenueCents - day.expenseCents >= 0 ? "text-[var(--teal)]" : "text-[var(--coral)]"}>{formatMoney(day.revenueCents - day.expenseCents)}</td></tr>)}</tbody></table></div> : <EmptyData />}</section>; }

function RevenueExpenseChart({ daily }: { daily: PublicDashboardData["daily"] }) { return <div className="h-72 px-1 pb-3"><ResponsiveContainer><BarChart data={daily}><CartesianGrid vertical={false} stroke="#e4ece9" /><XAxis dataKey="date" tickFormatter={(value) => value.slice(5)} tickLine={false} axisLine={false} /><YAxis tickFormatter={(value) => `${value / 100000}k`} tickLine={false} axisLine={false} /><Tooltip formatter={(value) => formatMoney(Number(value))} /><Bar dataKey="revenueCents" name="Revenue" fill="#127a70" radius={[5, 5, 0, 0]} /><Bar dataKey="expenseCents" name="Expenses" fill="#e77960" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div>; }
function RevenueChart({ daily }: { daily: PublicDashboardData["daily"] }) { return <div className="h-80 px-1 pb-3"><ResponsiveContainer><AreaChart data={daily}><defs><linearGradient id="rev" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#127a70" stopOpacity=".38" /><stop offset="100%" stopColor="#127a70" stopOpacity=".03" /></linearGradient></defs><CartesianGrid vertical={false} stroke="#e4ece9" /><XAxis dataKey="date" tickFormatter={(value) => value.slice(5)} tickLine={false} axisLine={false} /><YAxis tickFormatter={(value) => `${value / 100000}k`} tickLine={false} axisLine={false} /><Tooltip formatter={(value) => formatMoney(Number(value))} /><Area type="monotone" dataKey="revenueCents" name="Revenue" stroke="#127a70" strokeWidth={3} fill="url(#rev)" /></AreaChart></ResponsiveContainer></div>; }
function ExpenseChart({ daily }: { daily: PublicDashboardData["daily"] }) { return <div className="h-72 px-1 pb-3"><ResponsiveContainer><AreaChart data={daily}><CartesianGrid vertical={false} stroke="#e4ece9" /><XAxis dataKey="date" tickFormatter={(value) => value.slice(5)} tickLine={false} axisLine={false} /><YAxis tickFormatter={(value) => `${value / 100000}k`} tickLine={false} axisLine={false} /><Tooltip formatter={(value) => formatMoney(Number(value))} /><Area type="monotone" dataKey="expenseCents" name="Expenses" stroke="#e77960" strokeWidth={3} fill="#e7796033" /></AreaChart></ResponsiveContainer></div>; }
function CategoryPanel({ categories }: { categories: PublicDashboardData["expenseCategories"] }) { return <section className="panel overflow-hidden"><div className="p-5"><p className="section-title">Expense categories</p><p className="mt-1 text-sm muted">Largest approved spending areas.</p></div>{categories.length ? <div className="grid items-center gap-2 px-2 pb-4 sm:grid-cols-2"><div className="h-52"><ResponsiveContainer><PieChart><Pie data={categories} dataKey="amountCents" nameKey="category" innerRadius={52} outerRadius={78}>{categories.map((item, index) => <Cell key={item.category} fill={palette[index % palette.length]} />)}</Pie><Tooltip formatter={(value) => formatMoney(Number(value))} /></PieChart></ResponsiveContainer></div><ul className="space-y-2 pr-4 text-sm">{categories.slice(0, 5).map((item, index) => <li key={item.category} className="flex items-center justify-between gap-3"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: palette[index % palette.length] }} />{item.category}</span><b>{formatMoney(item.amountCents)}</b></li>)}</ul></div> : <EmptyData />}</section>; }
function TreatmentPanel({ treatments }: { treatments: PublicDashboardData["treatments"] }) { return <section className="panel overflow-hidden"><div className="p-5"><p className="section-title">Top treatments</p><p className="mt-1 text-sm muted">Revenue contribution from approved records.</p></div>{treatments.length ? <TreatmentTable treatments={treatments} /> : <EmptyData />}</section>; }
function TreatmentTable({ treatments }: { treatments: PublicDashboardData["treatments"] }) { return <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Treatment</th><th>Volume</th><th>Revenue</th><th>Avg. price</th><th>Avg. duration</th></tr></thead><tbody>{treatments.map((item) => <tr key={item.treatment}><td className="font-semibold">{item.treatment}</td><td>{item.count}</td><td>{formatMoney(item.revenueCents)}</td><td>{formatMoney(item.averagePriceCents)}</td><td>{item.averageDurationMinutes ? `${item.averageDurationMinutes} min` : "—"}</td></tr>)}</tbody></table></div>; }
