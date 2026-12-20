import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { Database } from "sql.js";
import { getSettings } from "./config";
import { log, newId, now, row, rows, withDatabase } from "./database";
import { checkExpenses, checkRevenue, validDate } from "./ledger";
import { extractExpenses, extractRevenue } from "./parser";
import { readPage, ReaderUnavailableError } from "./reader";
import type { DocumentType, ExtractedExpense, ExtractedRevenue, SalonSettings } from "./types";

const supportedExtensions = new Set([".png", ".jpg", ".jpeg", ".pdf"]);

export type ProcessingResult = {
  scanned: number;
  newFiles: number;
  processed: number;
  duplicates: number;
  failed: number;
  pendingReview: number;
  approved: number;
  stopped: string | null;
  messages: string[];
};

type Candidate<T> = T & { approved?: boolean };
type StoredDocument = { id: string; sha256: string; source_path: string; filename: string; document_type: DocumentType };

async function listSupportedFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return listSupportedFiles(file);
    return entry.isFile() && supportedExtensions.has(path.extname(entry.name).toLowerCase()) ? [file] : [];
  }));
  return nested.flat();
}

/** Looks at the folder names as well, since phone photos have no useful filename. */
function classify(relativePath: string, settings: SalonSettings): DocumentType {
  const candidate = relativePath.toLowerCase();
  if (settings.expenseFilePatterns.some((term) => candidate.includes(term.toLowerCase()))) return "expense";
  if (settings.revenueFilePatterns.some((term) => candidate.includes(term.toLowerCase()))) return "revenue";
  return "unknown";
}

async function recogniseDocument(sourcePath: string) {
  if (process.env.OCR_ENABLED !== "true") {
    return { text: "", note: "OCR is disabled. Enter or correct the records during local review." };
  }
  if (path.extname(sourcePath).toLowerCase() === ".pdf") {
    return { text: "", note: "PDF OCR is not enabled in this local installation; review this document manually." };
  }
  try {
    const { recognize } = await import("tesseract.js");
    const result = await recognize(sourcePath, "eng");
    return { text: result.data.text, note: "Tesseract OCR completed. All financial fields require review." };
  } catch (error) {
    return { text: "", note: `OCR could not complete: ${error instanceof Error ? error.message : "unknown error"}` };
  }
}

function auditAutoApproval(database: Database, table: string, id: string, record: unknown) {
  database.run("INSERT INTO audit_events (id, entity_type, entity_id, action, before_value, after_value, created_at) VALUES (?, ?, ?, 'auto_approved', NULL, ?, ?)", [newId("audit"), table, id, JSON.stringify(record), now()]);
}

function insertRevenue(database: Database, documentId: string, records: Candidate<ExtractedRevenue>[]) {
  for (const record of records) {
    const stamp = now();
    const id = newId("rev");
    database.run(
      `INSERT INTO revenue_transactions (id, document_id, line_number, transaction_date, employee_name, treatment_name, treatment_category, amount_cents, payment_method, start_time, end_time, notes, confidence, cash_cents, card_cents, vat_cents, other_cents, review_status, original_extracted, correction_history, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
      [id, documentId, record.lineNumber, record.transactionDate, record.employeeName, record.treatmentName, record.treatmentCategory, record.amountCents, record.paymentMethod, record.startTime, record.endTime, record.notes, record.confidence, record.cashCents ?? null, record.cardCents ?? null, record.vatCents ?? null, record.otherCents ?? null, record.approved ? "approved" : "pending_review", JSON.stringify(record), stamp, stamp]
    );
    if (record.approved) auditAutoApproval(database, "revenue_transactions", id, record);
  }
}

function insertExpenses(database: Database, documentId: string, records: Candidate<ExtractedExpense>[]) {
  for (const record of records) {
    const stamp = now();
    const id = newId("exp");
    database.run(
      `INSERT INTO expenses (id, document_id, line_number, expense_date, description, category, supplier, amount_cents, payment_method, notes, confidence, review_status, original_extracted, correction_history, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
      [id, documentId, record.lineNumber, record.expenseDate, record.description, record.category, record.supplier, record.amountCents, record.paymentMethod, record.notes, record.confidence, record.approved ? "approved" : "pending_review", JSON.stringify(record), stamp, stamp]
    );
    if (record.approved) auditAutoApproval(database, "expenses", id, record);
  }
}

type Extraction = { type: DocumentType; text: string; note: string; pageDate: string | null; revenue: Candidate<ExtractedRevenue>[]; expenses: Candidate<ExtractedExpense>[] };

async function extractWithAi(sourcePath: string, folderType: DocumentType, settings: SalonSettings): Promise<Extraction> {
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
  const attempt = async (model: string) => {
    const page = await readPage(sourcePath, model, settings.expenseCategories);
    const type: DocumentType = folderType !== "unknown" ? folderType : page.pageType === "other" ? "unknown" : page.pageType;
    const revenue = type === "revenue" ? checkRevenue(page, settings, sourcePath, today) : { records: [], problems: [] };
    const expenses = type === "expense" ? checkExpenses(page, settings, today) : { records: [], problems: [] };
    return { page, type, revenue: revenue.records, expenses: expenses.records, problems: [...revenue.problems, ...expenses.problems], remark: "remark" in revenue ? revenue.remark : undefined };
  };
  let best = await attempt(process.env.AI_READER_MODEL || "sonnet");
  if (best.problems.length) {
    // A stronger model gets one independent look. It is not told what failed, so it cannot fit the figures.
    const second = await attempt(process.env.AI_READER_RETRY_MODEL || "opus");
    if (second.problems.length <= best.problems.length) best = second;
  }
  return {
    type: best.type,
    text: JSON.stringify(best.page),
    note: [best.problems.length ? `Needs checking: ${best.problems.join("; ")}` : "The figures match the totals written on the page.", best.remark].filter(Boolean).join(" | "),
    pageDate: best.type === "revenue" ? validDate(best.page.date) : null,
    revenue: best.revenue,
    expenses: best.expenses,
  };
}

async function extract(sourcePath: string, type: DocumentType, settings: SalonSettings): Promise<Extraction> {
  if (process.env.AI_READER_ENABLED === "true" && path.extname(sourcePath).toLowerCase() !== ".pdf") return extractWithAi(sourcePath, type, settings);
  const ocr = await recogniseDocument(sourcePath);
  return { type, text: ocr.text, note: ocr.note, pageDate: null, revenue: type === "revenue" ? extractRevenue(ocr.text, settings) : [], expenses: type === "expense" ? extractExpenses(ocr.text, settings) : [] };
}

/** Holds back anything already recorded from another photo, such as a page photographed twice. */
function holdRepeats(database: Database, extraction: Extraction) {
  const hold = (record: Candidate<{ notes: string | null }>, reason: string) => {
    record.approved = false;
    record.notes = [record.notes, `Check: ${reason}`].filter(Boolean).join(" | ");
  };
  const sameDay = extraction.pageDate && row<{ filename: string }>(database, "SELECT d.filename FROM revenue_transactions r JOIN documents d ON d.id = r.document_id WHERE r.transaction_date = ? AND r.review_status != 'rejected' LIMIT 1", [extraction.pageDate]);
  if (sameDay) {
    const reason = `${extraction.pageDate} was already recorded from ${sameDay.filename}`;
    extraction.note = `Needs checking: ${reason}`;
    extraction.revenue.forEach((record) => hold(record, reason));
  }
  for (const expense of extraction.expenses) {
    const same = row<{ filename: string }>(database, "SELECT d.filename FROM expenses e JOIN documents d ON d.id = e.document_id WHERE e.expense_date = ? AND e.amount_cents = ? AND e.review_status != 'rejected' LIMIT 1", [expense.expenseDate, expense.amountCents]);
    if (same) hold(expense, `the same date and amount was already recorded from ${same.filename}`);
  }
}

export async function processConfiguredFolder(onMessage: (message: string) => void = () => undefined): Promise<ProcessingResult> {
  const settings = await getSettings();
  const sourceFolder = settings.sourceFolder;
  if (!sourceFolder) throw new Error("No source folder is configured. Set one in the local Settings screen or SALON_SOURCE_FOLDER.");
  if (!existsSync(sourceFolder)) throw new Error("The configured source folder cannot be found. Update the local folder setting.");

  const files = (await listSupportedFiles(sourceFolder)).sort();
  const result: ProcessingResult = { scanned: files.length, newFiles: 0, processed: 0, duplicates: 0, failed: 0, pendingReview: 0, approved: 0, stopped: null, messages: [] };
  const report = (message: string) => { result.messages.push(message); onMessage(message); };

  for (const sourcePath of files) {
    const name = path.basename(sourcePath);
    try {
      const { size, mtimeMs } = await stat(sourcePath);
      const mtime = Math.round(mtimeMs);
      // Unchanged files are skipped without opening them, so OneDrive need not download them again.
      const known = await withDatabase((database) => row(database, "SELECT id FROM documents WHERE source_path = ? AND source_size = ? AND source_mtime = ?", [sourcePath, size, mtime]));
      if (known) { result.duplicates += 1; continue; }
      const sha256 = createHash("sha256").update(await readFile(sourcePath)).digest("hex");
      const duplicate = await withDatabase((database) => {
        const found = row<StoredDocument>(database, "SELECT id, sha256, source_path, filename, document_type FROM documents WHERE sha256 = ?", [sha256]);
        if (found?.source_path === sourcePath) database.run("UPDATE documents SET source_size = ?, source_mtime = ? WHERE id = ?", [size, mtime, found.id]);
        return found;
      });
      if (duplicate) { result.duplicates += 1; continue; }

      result.newFiles += 1;
      const extraction = await extract(sourcePath, classify(path.relative(sourceFolder, sourcePath), settings), settings);
      const documentId = newId("doc");
      const stamp = now();
      const counts = await withDatabase((database) => {
        holdRepeats(database, extraction);
        const records = [...extraction.revenue, ...extraction.expenses];
        const approved = records.filter((record) => record.approved).length;
        const pending = records.length - approved;
        database.run(
          `INSERT INTO documents (id, filename, source_path, sha256, extension, document_type, processing_status, ocr_text, extraction_notes, page_date, source_size, source_mtime, created_at, processed_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [documentId, name, sourcePath, sha256, path.extname(sourcePath).toLowerCase(), extraction.type, approved && !pending ? "processed" : "pending_review", extraction.text, extraction.note, extraction.pageDate, size, mtime, stamp, stamp, stamp]
        );
        insertRevenue(database, documentId, extraction.revenue);
        insertExpenses(database, documentId, extraction.expenses);
        log(database, "processed", `${name}: ${approved} approved, ${pending} to review. ${extraction.note}`, documentId);
        return { approved, pending };
      });
      result.processed += 1;
      result.approved += counts.approved;
      result.pendingReview += counts.pending;
      report(`${name} (${extraction.pageDate ?? extraction.type}): ${counts.approved} approved, ${counts.pending} to review. ${extraction.note}`);
    } catch (error) {
      // Nothing is stored for a failed file, so the next run tries it again.
      const message = `${name} failed: ${error instanceof Error ? error.message : "unknown error"}`;
      result.failed += 1;
      report(message);
      await withDatabase((database) => log(database, "failed", message));
      if (error instanceof ReaderUnavailableError) { result.stopped = error.message; break; }
    }
  }
  return result;
}

export async function getProcessingSummary() {
  return withDatabase((database) => {
    const count = (sql: string) => Number((row<{ count: number }>(database, sql)?.count ?? 0));
    return {
      documents: count("SELECT COUNT(*) AS count FROM documents"),
      processed: count("SELECT COUNT(*) AS count FROM documents WHERE processing_status = 'pending_review' OR processing_status = 'processed'"),
      failed: count("SELECT COUNT(*) AS count FROM documents WHERE processing_status = 'failed'"),
      pendingRevenue: count("SELECT COUNT(*) AS count FROM revenue_transactions WHERE review_status IN ('pending_review', 'requires_correction')"),
      pendingExpenses: count("SELECT COUNT(*) AS count FROM expenses WHERE review_status IN ('pending_review', 'requires_correction')"),
      recentLogs: rows<{ event_type: string; message: string; created_at: string }>(database, "SELECT event_type, message, created_at FROM processing_logs ORDER BY created_at DESC LIMIT 8")
    };
  });
}

export async function getReviewQueue() {
  return withDatabase((database) => ({
    revenue: rows<Record<string, unknown>>(database, `SELECT r.*, d.filename, d.extraction_notes FROM revenue_transactions r JOIN documents d ON d.id = r.document_id WHERE r.review_status != 'rejected' ORDER BY r.updated_at DESC`),
    expenses: rows<Record<string, unknown>>(database, `SELECT e.*, d.filename, d.extraction_notes FROM expenses e JOIN documents d ON d.id = e.document_id WHERE e.review_status != 'rejected' ORDER BY e.updated_at DESC`),
    documents: rows<{ id: string; filename: string; document_type: string }>(database, "SELECT id, filename, document_type FROM documents ORDER BY created_at DESC"),
  }));
}

export async function getDocumentPath(documentId: string) {
  return withDatabase((database) => row<{ source_path: string; filename: string }>(database, "SELECT source_path, filename FROM documents WHERE id = ?", [documentId]));
}
