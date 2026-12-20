export type DocumentType = "revenue" | "expense" | "unknown";
export type ReviewStatus = "pending_review" | "approved" | "rejected" | "requires_correction";

export type SalonSettings = {
  sourceFolder?: string;
  revenueFilePatterns: string[];
  expenseFilePatterns: string[];
  expenseCategories: string[];
  employeeMappings: Record<string, string>;
  treatmentMappings: Record<string, string>;
  ownershipTakeoverDate: string;
  timingExceptionEndsOn: string;
};

export const DEFAULT_SETTINGS: SalonSettings = {
  revenueFilePatterns: ["revenue", "sales", "ledger", "daily", "income"],
  expenseFilePatterns: ["expense", "expenditure", "receipt", "invoice", "rent", "salary", "utility", "supplies"],
  expenseCategories: [
    "Rent",
    "Salaries",
    "Utilities",
    "Salon supplies",
    "Beauty products",
    "Maintenance",
    "Marketing",
    "Cleaning",
    "Pest control",
    "Laundry",
    "Professional fees",
    "Other expenses"
  ],
  employeeMappings: {},
  treatmentMappings: {},
  ownershipTakeoverDate: "2026-09-24",
  timingExceptionEndsOn: "2026-11-23"
};

export type ExtractedRevenue = {
  lineNumber: number;
  transactionDate: string | null;
  employeeName: string | null;
  treatmentName: string | null;
  treatmentCategory: string | null;
  /** Cash + card + ClassPass/transfer. VAT is held separately because it is not salon income. */
  amountCents: number | null;
  cashCents?: number;
  cardCents?: number;
  vatCents?: number;
  otherCents?: number;
  paymentMethod: string | null;
  startTime: string | null;
  endTime: string | null;
  notes: string | null;
  confidence: number;
};

export type ExtractedExpense = {
  lineNumber: number;
  expenseDate: string | null;
  description: string | null;
  category: string | null;
  supplier: string | null;
  amountCents: number | null;
  paymentMethod: string | null;
  notes: string | null;
  confidence: number;
};
