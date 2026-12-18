import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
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

export async function withDatabase<T>(work: (database: Database) => Promise<T> | T): Promise<T> {
  await mkdir(localDataDirectory, { recursive: true });
  const SQL = await getSql();
  const file = databasePath();
  const database = existsSync(file) ? new SQL.Database(await readFile(file)) : new SQL.Database();
  const schema = await readFile(path.join(process.cwd(), "local-data", "schema.sql"), "utf8");
  database.run(schema);
  try {
    const result = await work(database);
    await writeFile(file, Buffer.from(database.export()));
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
