import dashboard from "@/data/public-dashboard.json";

export type DailyMetric = {
  date: string;
  revenueCents: number;
  expenseCents: number;
  transactionCount: number;
  /** How the day was paid. Cash + card + other = revenue; VAT was collected on top. */
  cashCents: number;
  cardCents: number;
  otherCents: number;
  vatCents: number;
};

export type PublicDashboardData = {
  version: number;
  generatedAt: string | null;
  currency: string;
  notice: string | null;
  summary: {
    revenueCents: number;
    expenseCents: number;
    operatingResultCents: number;
    transactionCount: number;
    averageTransactionCents: number;
    expenseToRevenueRatio: number | null;
    operatingMargin: number | null;
  };
  daily: DailyMetric[];
  expenseCategories: { category: string; amountCents: number }[];
  treatments: {
    treatment: string;
    count: number;
    revenueCents: number;
    averagePriceCents: number;
    averageDurationMinutes: number | null;
  }[];
  /** Recorded on paper but left out of every figure until someone checks them. */
  awaitingReview: { dates: string[]; undatedPages: number; expenseEntries: number };
  period: { from: string | null; to: string | null };
};

export function getPublicDashboard(): PublicDashboardData {
  return dashboard as unknown as PublicDashboardData;
}
