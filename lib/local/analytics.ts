import { rows, withDatabase } from "./database";

type Revenue = { employee_name: string | null; amount_cents: number | null; start_time: string | null; end_time: string | null };

function duration(start: string | null, end: string | null) {
  if (!start || !end || !/^\d\d:\d\d$/.test(start) || !/^\d\d:\d\d$/.test(end)) return null;
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const result = minutes(end) - minutes(start);
  return result > 0 && result <= 720 ? result : null;
}

export async function getEmployeeMetrics() {
  return withDatabase((database) => {
    const entries = rows<Revenue>(database, "SELECT employee_name, amount_cents, start_time, end_time FROM revenue_transactions WHERE review_status = 'approved'");
    const map = new Map<string, { count: number; revenueCents: number; durationMinutes: number; durationCount: number }>();
    for (const item of entries) {
      const name = item.employee_name?.trim() || "Unmapped employee";
      const value = map.get(name) ?? { count: 0, revenueCents: 0, durationMinutes: 0, durationCount: 0 };
      value.count += 1; value.revenueCents += Number(item.amount_cents ?? 0);
      const elapsed = duration(item.start_time, item.end_time);
      if (elapsed !== null) { value.durationMinutes += elapsed; value.durationCount += 1; }
      map.set(name, value);
    }
    const totalRevenue = entries.reduce((sum, item) => sum + Number(item.amount_cents ?? 0), 0);
    return [...map.entries()].map(([name, stats]) => ({
      name, count: stats.count, revenueCents: stats.revenueCents,
      averageTransactionCents: stats.count ? Math.round(stats.revenueCents / stats.count) : 0,
      revenueContribution: totalRevenue ? stats.revenueCents / totalRevenue * 100 : 0,
      averageDurationMinutes: stats.durationCount ? Math.round(stats.durationMinutes / stats.durationCount) : null,
      totalServiceHours: Number((stats.durationMinutes / 60).toFixed(1)),
    })).sort((a, b) => b.revenueCents - a.revenueCents);
  });
}
