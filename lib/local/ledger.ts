import type { ExtractedExpense, ExtractedRevenue, SalonSettings } from "./types";

/** What the AI reader returns for one photographed page, exactly as written. Amounts are AED. */
export type PageReading = {
  pageType: "revenue" | "expense" | "other";
  date: string | null;
  weekday: string | null;
  rows: { staff: string | null; service: string | null; timeIn: string | null; timeOut: string | null; cash: number | null; card: number | null; vat: number | null; tf: number | null; uncertain: boolean }[];
  totals: { total: number | null; cash: number | null; card: number | null; vat: number | null; tf: number | null };
  expenseGroups: { recap: boolean; statedTotal: number | null; entries: { date: string | null; description: string; amount: number | null; category: string | null; paymentMethod: string | null; nonOperating: boolean; uncertain: boolean }[] }[];
};

export type Checked<T> = { records: (T & { approved: boolean })[]; problems: string[]; remark?: string };

const columns = ["cash", "card", "tf"] as const;
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const cents = (value: number | null | undefined) => Math.round((value ?? 0) * 100);
const aed = (value: number) => (value / 100).toFixed(2);

export function validDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value) ? value : null;
}

/** "12. December 2026" in a folder path -> "2026-12". */
export function folderMonth(sourcePath: string): string | null {
  const match = sourcePath.toLowerCase().match(new RegExp(`(${months.join("|")})\\s+(20\\d{2})[^\\\\/]*[\\\\/]`));
  return match ? `${match[2]}-${String(months.indexOf(match[1]) + 1).padStart(2, "0")}` : null;
}

const titleCase = (value: string) => value.toLowerCase().replace(/(^|[\s&/-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());

function canonical(value: string, mappings: Record<string, string>) {
  return Object.entries(mappings).find(([alias]) => alias.toLowerCase() === value.toLowerCase())?.[1];
}

/** Groups "NAILS [FRENCH] + REMOVAL" under "Nails"; the full wording is kept in the notes. */
export function treatmentGroup(service: string | null, mappings: Record<string, string>) {
  const full = service?.trim();
  if (!full) return null;
  const base = full.replace(/[[(].*?([\])]|$)/g, " ").split("+")[0].replace(/\s+/g, " ").trim() || full;
  return canonical(full, mappings) ?? canonical(base, mappings) ?? titleCase(base).replace(/^Removals$/, "Removal");
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

function readTime(value: string | null) {
  const match = value?.trim().match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return { hour: Number(match[1]), minute: Number(match[2]), suffix: match[3]?.toLowerCase() };
}

/** The ledger often omits am/pm. Opening hours settle the start; the finish is the next match after it. */
export function treatmentTimes(timeIn: string | null, timeOut: string | null): [string | null, string | null] {
  const start = readTime(timeIn);
  if (!start) return [null, null];
  const pm = start.suffix ? start.suffix === "pm" : start.hour < 9 || start.hour === 12;
  const from = (start.hour > 12 ? start.hour : (start.hour % 12) + (pm ? 12 : 0)) * 60 + start.minute;
  const end = readTime(timeOut);
  if (!end) return [clock(from), null];
  const hours = end.hour > 12 ? [end.hour] : end.suffix ? [(end.hour % 12) + (end.suffix === "pm" ? 12 : 0)] : [end.hour % 12, (end.hour % 12) + 12];
  const to = hours.map((hour) => hour * 60 + end.minute).find((minutes) => minutes > from && minutes - from <= 720);
  return [clock(from), to === undefined ? null : clock(to)];
}

/**
 * Rows are approved only if the page's date is consistent and cash, card and
 * ClassPass each add up to the totals written on the same page. Nothing is
 * adjusted to fit. VAT is not revenue and is often mis-added by a few fils, so a
 * VAT difference is remarked on but does not hold the page.
 */
export function checkRevenue(page: PageReading, settings: SalonSettings, sourcePath: string, today: string): Checked<ExtractedRevenue> {
  const problems: string[] = [];
  const date = validDate(page.date);
  if (!date) problems.push("the page date could not be read");
  else {
    const weekday = weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()];
    if (page.weekday && page.weekday.trim().toLowerCase() !== weekday) problems.push(`${date} is a ${weekday}, but the page says ${page.weekday}`);
    const month = folderMonth(sourcePath);
    if (month && !date.startsWith(month)) problems.push(`the page is dated ${date} but is filed under ${month}`);
    if (date > today) problems.push(`the page date ${date} is in the future`);
  }
  if (!page.rows.length) problems.push("no treatments could be read");
  const sum = { cash: 0, card: 0, vat: 0, tf: 0 };
  for (const row of page.rows) for (const key of [...columns, "vat"] as const) sum[key] += cents(row[key]);
  const grand = sum.cash + sum.card + sum.tf + sum.vat;
  const statedVat = cents(page.totals.vat);
  const vatDiffers = Math.abs(statedVat - sum.vat) > 1;
  const totalFits = [sum.vat, statedVat].some((vat) => Math.abs(cents(page.totals.total) - (grand - sum.vat + vat)) <= 1);
  if (page.totals.total === null) problems.push("no written total to check against");
  else if (!totalFits) problems.push(`rows add up to ${aed(grand)} but the written total is ${aed(cents(page.totals.total))}`);
  for (const key of columns) {
    // A column left out of the written summary must be empty.
    const stated = page.totals[key];
    if (Math.abs(cents(stated) - sum[key]) > 1) problems.push(`${key === "tf" ? "ClassPass/TF" : key} rows add up to ${aed(sum[key])} but the page says ${stated === null ? "nothing" : aed(cents(stated))}`);
  }
  if (page.rows.some((row) => cents(row.cash) + cents(row.card) + cents(row.tf) <= 0)) problems.push("a treatment has no amount");
  const approved = problems.length === 0;
  const records = page.rows.map((row, index) => {
    const [startTime, endTime] = treatmentTimes(row.timeIn, row.timeOut);
    const staff = row.staff?.trim() || null;
    return {
      lineNumber: index + 1,
      transactionDate: date,
      employeeName: staff && (canonical(staff, settings.employeeMappings) ?? titleCase(staff)),
      treatmentName: treatmentGroup(row.service, settings.treatmentMappings),
      treatmentCategory: null,
      amountCents: cents(row.cash) + cents(row.card) + cents(row.tf) || null,
      cashCents: cents(row.cash),
      cardCents: cents(row.card),
      vatCents: cents(row.vat),
      otherCents: cents(row.tf),
      paymentMethod: [row.cash ? "Cash" : "", row.card ? "Card" : "", row.tf ? "ClassPass / transfer" : ""].filter(Boolean).join(" + ") || null,
      startTime,
      endTime,
      notes: [row.service?.trim(), approved ? "" : `Check: ${problems.join("; ")}`].filter(Boolean).join(" | ") || null,
      confidence: approved ? 1 : row.uncertain ? 0.3 : 0.6,
      approved,
    };
  });
  return { records, problems, remark: vatDiffers ? `VAT rows add up to ${aed(sum.vat)} but the page says ${aed(statedVat)}` : undefined };
}

/** Each group of expenses is approved only if it adds up to a total written on the page. */
export function checkExpenses(page: PageReading, settings: SalonSettings, today: string): Checked<ExtractedExpense> {
  const problems: string[] = [];
  const records: Checked<ExtractedExpense>["records"] = [];
  for (const group of page.expenseGroups) {
    if (group.recap) continue;
    const total = group.entries.reduce((value, entry) => value + cents(entry.amount), 0);
    const groupProblem = group.statedTotal === null ? "no written total to check against"
      : Math.abs(cents(group.statedTotal) - total) > 1 ? `entries add up to ${aed(total)} but the written total is ${aed(cents(group.statedTotal))}` : null;
    if (groupProblem) problems.push(groupProblem);
    let previousDate: string | null = null;
    for (const entry of group.entries) {
      const date: string | null = validDate(entry.date) ?? (entry.date ? null : previousDate);
      previousDate = date ?? previousDate;
      const issues = [
        groupProblem,
        !date && "the date could not be read",
        date && date > today && "the date is in the future",
        !cents(entry.amount) && "no amount could be read",
        entry.nonOperating && "looks like an owner payment, not a running cost",
      ].filter((issue): issue is string => !!issue);
      records.push({
        lineNumber: records.length + 1,
        expenseDate: date,
        description: entry.description.trim() || null,
        category: settings.expenseCategories.find((item) => item.toLowerCase() === entry.category?.trim().toLowerCase()) ?? "Other expenses",
        supplier: null,
        amountCents: cents(entry.amount) || null,
        paymentMethod: entry.paymentMethod,
        notes: [!entry.date && date ? "Undated; used the date above it" : "", issues.length ? `Check: ${issues.join("; ")}` : ""].filter(Boolean).join(" | ") || null,
        confidence: issues.length ? 0.5 : 1,
        approved: issues.length === 0,
      });
    }
  }
  if (!records.length) problems.push("no expenses could be read");
  return { records, problems };
}
