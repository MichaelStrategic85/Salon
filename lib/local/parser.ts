import type { ExtractedExpense, ExtractedRevenue, SalonSettings } from "@/lib/local/types";

const markedMoneyPattern = /(?:AED|DHS?|A\.E\.D\.?|د\.إ\.?)\s*([0-9]{1,5}(?:[,.][0-9]{1,2})?)/i;
const trailingMoneyPattern = /(?:^|[|\t\s])([0-9]{1,5}(?:[,.][0-9]{1,2})?)\s*$/;
const datePattern = /\b(20\d{2})[\/-](\d{1,2})[\/-](\d{1,2})\b|\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})\b/;
const timePattern = /\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/gi;

export function toCents(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const numberValue = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  return Number.isFinite(numberValue) && numberValue >= 0 ? Math.round(numberValue * 100) : null;
}

export function normaliseDate(value: string | null | undefined) {
  if (!value) return null;
  const match = value.match(datePattern);
  if (!match) return null;
  const year = Number(match[1] || match[6]);
  const month = Number(match[2] || match[5]);
  const day = Number(match[3] || match[4]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

function normaliseTime(hourText: string, minuteText: string, suffix?: string) {
  let hour = Number(hourText);
  const minute = Number(minuteText);
  if (suffix?.toLowerCase() === "pm" && hour < 12) hour += 12;
  if (suffix?.toLowerCase() === "am" && hour === 12) hour = 0;
  return hour <= 23 && minute <= 59 ? `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}` : null;
}

function timesIn(line: string) {
  const found: string[] = [];
  for (const match of line.matchAll(timePattern)) {
    const time = normaliseTime(match[1], match[2], match[3]);
    if (time) found.push(time);
  }
  return found;
}

function mappedValue(line: string, mappings: Record<string, string>) {
  const lower = line.toLowerCase();
  const match = Object.entries(mappings).find(([alias]) => lower.includes(alias.toLowerCase()));
  return match?.[1] ?? null;
}

function moneyIn(line: string) {
  // A number in a date or a time is never accepted as an amount. Unmarked
  // values are accepted only when they are the final cell/value on a row.
  const match = line.match(markedMoneyPattern) ?? line.match(trailingMoneyPattern);
  return match ? toCents(match[1]) : null;
}

function paymentMethod(line: string) {
  if (/\b(card|visa|mastercard|pos)\b/i.test(line)) return "Card";
  if (/\b(cash)\b/i.test(line)) return "Cash";
  if (/\b(transfer|bank)\b/i.test(line)) return "Bank transfer";
  return null;
}

/** Conservative parser: it only returns lines with a recognisable monetary amount. */
export function extractRevenue(text: string, settings: SalonSettings): ExtractedRevenue[] {
  const documentDate = normaliseDate(text);
  return text.split(/\r?\n/).flatMap((raw, index) => {
    const line = raw.trim();
    const amountCents = moneyIn(line);
    if (!line || amountCents === null) return [];
    const times = timesIn(line);
    const employeeName = mappedValue(line, settings.employeeMappings);
    const treatmentName = mappedValue(line, settings.treatmentMappings);
    const date = normaliseDate(line) ?? documentDate;
    const confidence = [amountCents !== null, !!date, !!employeeName, !!treatmentName].filter(Boolean).length / 4;
    return [{
      lineNumber: index + 1,
      transactionDate: date,
      employeeName,
      treatmentName,
      treatmentCategory: null,
      amountCents,
      paymentMethod: paymentMethod(line),
      startTime: times[0] ?? null,
      endTime: times[1] ?? null,
      notes: line,
      confidence,
    }];
  });
}

export function extractExpenses(text: string, settings: SalonSettings): ExtractedExpense[] {
  const documentDate = normaliseDate(text);
  return text.split(/\r?\n/).flatMap((raw, index) => {
    const line = raw.trim();
    const amountCents = moneyIn(line);
    if (!line || amountCents === null) return [];
    const category = settings.expenseCategories.find((item) => line.toLowerCase().includes(item.toLowerCase())) ?? null;
    const confidence = [amountCents !== null, !!(normaliseDate(line) ?? documentDate), !!category].filter(Boolean).length / 3;
    return [{
      lineNumber: index + 1,
      expenseDate: normaliseDate(line) ?? documentDate,
      description: line.replace(markedMoneyPattern, "").replace(trailingMoneyPattern, "").trim() || null,
      category,
      supplier: null,
      amountCents,
      paymentMethod: paymentMethod(line),
      notes: line,
      confidence,
    }];
  });
}
