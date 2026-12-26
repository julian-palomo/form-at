import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const NAMES_PLAYS = /\b(?:FROM|JOIN|INTO|UPDATE)\s+(?:plays|listens)\b/i;

/** The code files under `folders` whose SQL reads or writes `plays` or `listens`, relative to `root`. */
export function filesNamingPlays(root: string, folders: string[]): string[] {
  return folders
    .flatMap((folder) =>
      readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.(ts|tsx|js|mjs)$/.test(entry.name))
        .map((entry) => join(entry.parentPath, entry.name)),
    )
    .filter((path) => NAMES_PLAYS.test(readFileSync(path, "utf8")))
    .map((path) => relative(root, path))
    .sort();
}
