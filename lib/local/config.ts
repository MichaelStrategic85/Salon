import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_SETTINGS, type SalonSettings } from "./types";

export const localDataDirectory = path.join(process.cwd(), "local-data");
const settingsPath = path.join(localDataDirectory, "settings.json");

export async function getSettings(): Promise<SalonSettings> {
  try {
    const stored = JSON.parse(await readFile(settingsPath, "utf8")) as Partial<SalonSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      sourceFolder: process.env.SALON_SOURCE_FOLDER || stored.sourceFolder,
      revenueFilePatterns: stored.revenueFilePatterns ?? DEFAULT_SETTINGS.revenueFilePatterns,
      expenseFilePatterns: stored.expenseFilePatterns ?? DEFAULT_SETTINGS.expenseFilePatterns,
      expenseCategories: stored.expenseCategories ?? DEFAULT_SETTINGS.expenseCategories,
      employeeMappings: stored.employeeMappings ?? {},
      treatmentMappings: stored.treatmentMappings ?? {}
    };
  } catch {
    return { ...DEFAULT_SETTINGS, sourceFolder: process.env.SALON_SOURCE_FOLDER };
  }
}

export async function saveSettings(patch: Partial<SalonSettings>) {
  const settings = { ...(await getSettings()), ...patch };
  await mkdir(localDataDirectory, { recursive: true });
  await writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  return settings;
}

export function databasePath() {
  return path.join(localDataDirectory, "salon.db");
}
