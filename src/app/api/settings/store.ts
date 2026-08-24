import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  defaultSettings,
  mergePatch,
  normalise,
  type AppSettings,
  type SettingsPatch,
} from "@/lib/settings";

/**
 * Server side persistence for merchant settings.
 *
 * A plain JSON file under the project root. Not the DB, on purpose: the
 * multi-tenant migration will lift this whole document into a per-store row,
 * and until then a file keeps the schema out of it.
 *
 * Kept out of src/lib so the node built ins can never reach the client bundle.
 */

const DATA_DIR = path.join(process.cwd(), ".data");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");

/** Falls back to defaults when the file is missing, empty or malformed. */
export async function readSettings(): Promise<AppSettings> {
  try {
    const text = await readFile(SETTINGS_FILE, "utf8");
    return normalise(JSON.parse(text) as unknown);
  } catch {
    return defaultSettings();
  }
}

export async function writeSettings(next: AppSettings): Promise<AppSettings> {
  const clean = normalise(next);
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(SETTINGS_FILE, `${JSON.stringify(clean, null, 2)}\n`, "utf8");
  return clean;
}

export async function patchSettings(patch: SettingsPatch): Promise<AppSettings> {
  const current = await readSettings();
  return writeSettings(mergePatch(current, patch));
}

export const SETTINGS_PATH = SETTINGS_FILE;
