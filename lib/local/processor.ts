import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getSettings } from "./config";
import { log, newId, now, row, rows, withDatabase } from "./database";
import { extractExpenses, extractRevenue } from "./parser";
import type { DocumentType, ExtractedExpense, ExtractedRevenue, SalonSettings } from "./types";

const supportedExtensions = new Set([".png", ".jpg", ".jpeg", ".pdf"]);

export type ProcessingResult = {
  scanned: number;
  newFiles: number;
  processed: number;
  duplicates: number;
  failed: number;
  pendingReview: number;
  messages: string[];
};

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

function classify(filename: string, settings: SalonSettings): DocumentType {
  const candidate = filename.toLowerCase();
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

function insertRevenue(database: Parameters<typeof withDatabase>[0] extends (db: infer T) => unknown ? T : never, documentId: string, records: ExtractedRevenue[]) {
  for (const record of records) {
    const stamp = now();
    database.run(
      `INSERT INTO revenue_transactions (id, document_id, line_number, transaction_date, employee_name, treatment_name, treatment_category, amount_cents, payment_method, start_time, end_time, notes, confidence, review_status, original_extracted, correction_history, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, '[]', ?, ?)`,
      [newId("rev"), documentId, record.lineNumber, record.transactionDate, record.employeeName, record.treatmentName, record.treatmentCategory, record.amountCents, record.paymentMethod, record.startTime, record.endTime, record.notes, record.confidence, JSON.stringify(record), stamp, stamp]
    );
  }
}

function insertExpenses(database: Parameters<typeof withDatabase>[0] extends (db: infer T) => unknown ? T : never, documentId: string, records: ExtractedExpense[]) {
  for (const record of records) {
    const stamp = now();
    database.run(
      `INSERT INTO expenses (id, document_id, line_number, expense_date, description, category, supplier, amount_cents, payment_method, notes, confidence, review_status, original_extracted, correction_history, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, '[]', ?, ?)`,
      [newId("exp"), documentId, record.lineNumber, record.expenseDate, record.description, record.category, record.supplier, record.amountCents, record.paymentMethod, record.notes, record.confidence, JSON.stringify(record), stamp, stamp]
    );
  }
}

export async function processConfiguredFolder(): Promise<ProcessingResult> {
  const settings = await getSettings();
  if (!settings.sourceFolder) throw new Error("No source folder is configured. Set one in the local Settings screen or SALON_SOURCE_FOLDER.");
  if (!existsSync(settings.sourceFolder)) throw new Error("The configured source folder cannot be found. Update the local folder setting.");

  const files = await listSupportedFiles(settings.sourceFolder);
  const result: ProcessingResult = { scanned: files.length, newFiles: 0, processed: 0, duplicates: 0, failed: 0, pendingReview: 0, messages: [] };

  for (const sourcePath of files) {
    try {
      const content = await readFile(sourcePath);
      const sha256 = createHash("sha256").update(content).digest("hex");
      const duplicate = await withDatabase((database) => row<StoredDocument>(database, "SELECT id, sha256, source_path, filename, document_type FROM documents WHERE sha256 = ?", [sha256]));
      if (duplicate) {
        result.duplicates += 1;
        result.messages.push(`Skipped duplicate: ${path.basename(sourcePath)}`);
        await withDatabase((database) => log(database, "duplicate", `Duplicate source skipped: ${path.basename(sourcePath)}`, duplicate.id));
        continue;
      }

      result.newFiles += 1;
      const documentType = classify(path.basename(sourcePath), settings);
      const ocr = await recogniseDocument(sourcePath);
      const documentId = newId("doc");
      const revenue = documentType === "revenue" ? extractRevenue(ocr.text, settings) : [];
      const expenses = documentType === "expense" ? extractExpenses(ocr.text, settings) : [];
      const stamp = now();
      await withDatabase((database) => {
        database.run(
          `INSERT INTO documents (id, filename, source_path, sha256, extension, document_type, processing_status, ocr_text, extraction_notes, created_at, processed_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending_review', ?, ?, ?, ?, ?)`,
          [documentId, path.basename(sourcePath), sourcePath, sha256, path.extname(sourcePath).toLowerCase(), documentType, ocr.text, ocr.note, stamp, stamp, stamp]
        );
        if (documentType === "revenue") insertRevenue(database, documentId, revenue);
        if (documentType === "expense") insertExpenses(database, documentId, expenses);
        log(database, "processed", `Processed ${path.basename(sourcePath)} as ${documentType}. ${revenue.length + expenses.length} record(s) await review.`, documentId);
      });
      result.processed += 1;
      result.pendingReview += revenue.length + expenses.length;
      result.messages.push(`Processed: ${path.basename(sourcePath)}`);
    } catch (error) {
      result.failed += 1;
      result.messages.push(`Failed: ${path.basename(sourcePath)} — ${error instanceof Error ? error.message : "unknown error"}`);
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
