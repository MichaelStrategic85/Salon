import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import initSqlJs, { type Database } from "sql.js";
import { databasePath, localDataDirectory } from "./config";

let sqlPromise: ReturnType<typeof initSqlJs> | undefined;

async function getSql() {
  sqlPromise ??= initSqlJs({
    locateFile: (file) => path.join(process.cwd(), "node_modules", "sql.js", "dist", file),
  });
  return sqlPromise;
}

// Added after the first release, so existing databases are upgraded in place.
const addedColumns: [table: string, column: string, type: string][] = [
  ["revenue_transactions", "cash_cents", "INTEGER"],
  ["revenue_transactions", "card_cents", "INTEGER"],
  ["revenue_transactions", "vat_cents", "INTEGER"],
  ["revenue_transactions", "other_cents", "INTEGER"],
  ["documents", "source_size", "INTEGER"],
  ["documents", "source_mtime", "INTEGER"],
  ["documents", "page_date", "TEXT"],
];

function upgrade(database: Database) {
  for (const [table, column, type] of addedColumns) {
    if (!rows<{ name: string }>(database, `PRAGMA table_info(${table})`).some((item) => item.name === column)) database.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

let queue: Promise<unknown> = Promise.resolve();

/** The whole file is read and rewritten each time, so calls must run one after another. */
export function withDatabase<T>(work: (database: Database) => Promise<T> | T): Promise<T> {
  const next = queue.then(() => runWithDatabase(work));
  queue = next.catch(() => undefined);
  return next;
}

async function runWithDatabase<T>(work: (database: Database) => Promise<T> | T): Promise<T> {
  await mkdir(localDataDirectory, { recursive: true });
  const SQL = await getSql();
  const file = databasePath();
  const database = existsSync(file) ? new SQL.Database(await readFile(file)) : new SQL.Database();
  const schema = await readFile(path.join(process.cwd(), "local-data", "schema.sql"), "utf8");
  database.run(schema);
  upgrade(database);
  try {
    const result = await work(database);
    // Written beside the original then swapped, so an interrupted run cannot leave half a database.
    await writeFile(`${file}.tmp`, Buffer.from(database.export()));
    await rename(`${file}.tmp`, file);
    return result;
  } finally {
    database.close();
  }
}

export function rows<T>(database: Database, sql: string, params: unknown[] = []): T[] {
  const statement = database.prepare(sql);
  try {
    statement.bind(params as never[]);
    const output: T[] = [];
    while (statement.step()) output.push(statement.getAsObject() as T);
    return output;
  } finally {
    statement.free();
  }
}

export function row<T>(database: Database, sql: string, params: unknown[] = []): T | undefined {
  return rows<T>(database, sql, params)[0];
}

export function newId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function now() {
  return new Date().toISOString();
}

export function log(database: Database, eventType: string, message: string, documentId?: string) {
  database.run(
    "INSERT INTO processing_logs (id, event_type, message, document_id, created_at) VALUES (?, ?, ?, ?, ?)",
    [newId("log"), eventType, message, documentId ?? null, now()]
  );
}
