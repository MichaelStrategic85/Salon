import type { Database } from "sql.js";
import { newId, now, row, withDatabase } from "./database";
import { normaliseDate, toCents } from "./parser";
import type { ReviewStatus } from "./types";

const allowedRevenue = new Set(["transaction_date", "employee_name", "treatment_name", "treatment_category", "amount_cents", "payment_method", "start_time", "end_time", "notes"]);
const allowedExpense = new Set(["expense_date", "description", "category", "supplier", "amount_cents", "payment_method", "notes"]);

export type ReviewRequest = { type: "revenue" | "expense"; id: string; action: "approve" | "reject" | "correct"; changes?: Record<string, string | number | null> };
export type CreateReviewRequest = { type: "revenue" | "expense"; documentId: string; fields: Record<string, string | number | null> };

function cleanChanges(type: ReviewRequest["type"], changes: ReviewRequest["changes"] = {}) {
  const allowed = type === "revenue" ? allowedRevenue : allowedExpense;
  const output: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (!allowed.has(key)) continue;
    if (key === "amount_cents") {
      const cents = toCents(value);
      if (cents === null) throw new Error("Amount must be a valid non-negative number.");
      output[key] = cents;
    } else if (key.endsWith("_date")) {
      const date = normaliseDate(String(value ?? ""));
      if (!date) throw new Error("Date must use a valid YYYY-MM-DD format.");
      output[key] = date;
    } else {
      output[key] = value === "" ? null : value;
    }
  }
  return output;
}

function updateRecord(database: Database, request: ReviewRequest) {
  const table = request.type === "revenue" ? "revenue_transactions" : "expenses";
  const before = row<Record<string, unknown>>(database, `SELECT * FROM ${table} WHERE id = ?`, [request.id]);
  if (!before) throw new Error("Review record was not found.");
  const changes = cleanChanges(request.type, request.changes);
  const status: ReviewStatus = request.action === "approve" ? "approved" : request.action === "reject" ? "rejected" : "requires_correction";
  const history = JSON.parse(String(before.correction_history ?? "[]")) as unknown[];
  const updatedAt = now();
  const entries = Object.entries(changes);
  if (entries.length) {
    const assignment = entries.map(([key]) => `${key} = ?`).join(", ");
    database.run(`UPDATE ${table} SET ${assignment}, review_status = ?, correction_history = ?, updated_at = ? WHERE id = ?`, [
      ...entries.map(([, value]) => value), status, JSON.stringify([...history, { changedAt: updatedAt, changes, previous: Object.fromEntries(entries.map(([key]) => [key, before[key]])) }]), updatedAt, request.id
    ]);
  } else {
    database.run(`UPDATE ${table} SET review_status = ?, updated_at = ? WHERE id = ?`, [status, updatedAt, request.id]);
  }
  database.run("INSERT INTO audit_events (id, entity_type, entity_id, action, before_value, after_value, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
    newId("audit"), table, request.id, request.action, JSON.stringify(before), JSON.stringify({ changes, status }), updatedAt
  ]);
  return { status, changes };
}

export async function reviewRecord(request: ReviewRequest) {
  return withDatabase((database) => updateRecord(database, request));
}

export async function createReviewRecord(request: CreateReviewRequest) {
  return withDatabase((database) => {
    const document = row<{ id: string; document_type: string }>(database, "SELECT id, document_type FROM documents WHERE id = ?", [request.documentId]);
    if (!document) throw new Error("Choose an existing source document for the manual entry.");
    if (document.document_type !== "unknown" && document.document_type !== request.type) throw new Error("The chosen source document is classified for the other workflow. Reclassify it or choose the matching entry type.");
    const fields = cleanChanges(request.type, request.fields);
    const dateKey = request.type === "revenue" ? "transaction_date" : "expense_date";
    if (fields.amount_cents === undefined || fields.amount_cents === null || !fields[dateKey]) throw new Error("A valid date and amount are required for a manual financial entry.");
    const table = request.type === "revenue" ? "revenue_transactions" : "expenses";
    const id = newId(request.type === "revenue" ? "rev" : "exp");
    const stamp = now();
    if (request.type === "revenue") {
      database.run(
        `INSERT INTO revenue_transactions (id, document_id, transaction_date, employee_name, treatment_name, treatment_category, amount_cents, payment_method, start_time, end_time, notes, confidence, review_status, original_extracted, correction_history, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending_review', ?, ?, ?, ?)`,
        [id, document.id, fields.transaction_date ?? null, fields.employee_name ?? null, fields.treatment_name ?? null, fields.treatment_category ?? null, fields.amount_cents, fields.payment_method ?? null, fields.start_time ?? null, fields.end_time ?? null, fields.notes ?? "Manual entry", JSON.stringify({ manualEntry: true, fields }), JSON.stringify([{ createdAt: stamp, action: "manual_entry" }]), stamp, stamp]
      );
    } else {
      database.run(
        `INSERT INTO expenses (id, document_id, expense_date, description, category, supplier, amount_cents, payment_method, notes, confidence, review_status, original_extracted, correction_history, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending_review', ?, ?, ?, ?)`,
        [id, document.id, fields.expense_date ?? null, fields.description ?? null, fields.category ?? null, fields.supplier ?? null, fields.amount_cents, fields.payment_method ?? null, fields.notes ?? "Manual entry", JSON.stringify({ manualEntry: true, fields }), JSON.stringify([{ createdAt: stamp, action: "manual_entry" }]), stamp, stamp]
      );
    }
    database.run("INSERT INTO audit_events (id, entity_type, entity_id, action, before_value, after_value, created_at) VALUES (?, ?, ?, 'manual_entry_created', NULL, ?, ?)", [newId("audit"), table, id, JSON.stringify(fields), stamp]);
    return { id, reviewStatus: "pending_review" };
  });
}
