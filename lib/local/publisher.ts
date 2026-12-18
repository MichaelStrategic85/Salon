import { writeFile } from "node:fs/promises";
import path from "node:path";
import { rows, withDatabase } from "./database";
import type { PublicDashboardData } from "../public-data";

type RevenueRow = { transaction_date: string | null; treatment_name: string | null; amount_cents: number | null; start_time: string | null; end_time: string | null };
type ExpenseRow = { expense_date: string | null; category: string | null; amount_cents: number | null };

function durationMinutes(start: string | null, end: string | null) {
  if (!start || !end || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return null;
  const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const result = toMinutes(end) - toMinutes(start);
  return result > 0 && result <= 12 * 60 ? result : null;
}

export async function publishDashboardData() {
  const data = await withDatabase((database) => {
    const revenues = rows<RevenueRow>(database, "SELECT transaction_date, treatment_name, amount_cents, start_time, end_time FROM revenue_transactions WHERE review_status = 'approved'");
    const expenses = rows<ExpenseRow>(database, "SELECT expense_date, category, amount_cents FROM expenses WHERE review_status = 'approved'");
    const daily = new Map<string, { revenueCents: number; expenseCents: number; transactionCount: number }>();
    const ensureDay = (date: string) => daily.get(date) ?? { revenueCents: 0, expenseCents: 0, transactionCount: 0 };
    const treatments = new Map<string, { count: number; revenueCents: number; durationTotal: number; durationCount: number }>();
    const categories = new Map<string, number>();
    let revenueCents = 0;
    let expenseCents = 0;
    for (const revenue of revenues) {
      const amount = Number(revenue.amount_cents ?? 0);
      revenueCents += amount;
      if (revenue.transaction_date) {
        const day = ensureDay(revenue.transaction_date);
        day.revenueCents += amount;
        day.transactionCount += 1;
        daily.set(revenue.transaction_date, day);
      }
      const key = revenue.treatment_name?.trim() || "Unmapped treatment";
      const treatment = treatments.get(key) ?? { count: 0, revenueCents: 0, durationTotal: 0, durationCount: 0 };
      treatment.count += 1;
      treatment.revenueCents += amount;
      const duration = durationMinutes(revenue.start_time, revenue.end_time);
      if (duration !== null) { treatment.durationTotal += duration; treatment.durationCount += 1; }
      treatments.set(key, treatment);
    }
    for (const expense of expenses) {
      const amount = Number(expense.amount_cents ?? 0);
      expenseCents += amount;
      if (expense.expense_date) {
        const day = ensureDay(expense.expense_date);
        day.expenseCents += amount;
        daily.set(expense.expense_date, day);
      }
      const category = expense.category?.trim() || "Uncategorised";
      categories.set(category, (categories.get(category) ?? 0) + amount);
    }
    const dates = [...daily.keys()].sort();
    const dashboard: PublicDashboardData = {
      version: 1,
      generatedAt: new Date().toISOString(),
      currency: "AED",
      notice: revenues.length || expenses.length ? "Published from approved local records. This dashboard is management reporting, not audited accounting profit." : "No approved data has been published yet. Values remain zero until local records are reviewed, approved, and published.",
      summary: {
        revenueCents,
        expenseCents,
        operatingResultCents: revenueCents - expenseCents,
        transactionCount: revenues.length,
        averageTransactionCents: revenues.length ? Math.round(revenueCents / revenues.length) : 0,
        expenseToRevenueRatio: revenueCents ? (expenseCents / revenueCents) * 100 : null,
        operatingMargin: revenueCents ? ((revenueCents - expenseCents) / revenueCents) * 100 : null,
      },
      daily: dates.map((date) => ({ date, ...daily.get(date)! })),
      expenseCategories: [...categories.entries()].map(([category, amountCents]) => ({ category, amountCents })).sort((a, b) => b.amountCents - a.amountCents),
      treatments: [...treatments.entries()].map(([treatment, stats]) => ({ treatment, count: stats.count, revenueCents: stats.revenueCents, averagePriceCents: stats.count ? Math.round(stats.revenueCents / stats.count) : 0, averageDurationMinutes: stats.durationCount ? Math.round(stats.durationTotal / stats.durationCount) : null })).sort((a, b) => b.revenueCents - a.revenueCents),
      period: { from: dates[0] ?? null, to: dates.at(-1) ?? null },
    };
    return dashboard;
  });
  await writeFile(path.join(process.cwd(), "data", "public-dashboard.json"), `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return data;
}
