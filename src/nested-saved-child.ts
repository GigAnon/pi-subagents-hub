/**
 * nested-saved-child.ts — find a nested child's saved conversation on disk.
 *
 * A nested child lives in memory: when its record is gone (a reload, a parent
 * reopened from its saved session), the id on its `Agent ID:` line names
 * nothing. Its conversation may still be on disk — a child whose agent sets
 * `persist_session` writes a session file whose header names the parent's
 * session file as `parentSession`, and whose name is `<type>#<first 8 id chars>`.
 * That is enough to reopen it for the same parent, and only for that parent.
 */

import { closeSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import { dirname, join } from "node:path";

/** A child's saved conversation, as found next to its parent's session file. */
export interface SavedChild {
  /** The child's session file. */
  sessionFile: string;
  /** The agent type its session name records. */
  type: string;
  /** Its full agent id, when the reference or the parent's transcript gives it; else the reopen takes a new one. */
  id?: string;
}

/** Agent ids are 17 characters (`randomUUID().slice(0, 17)`). */
const ID_LENGTH = 17;
/** A reference must carry the 8 characters the child's session name records. */
const NAME_ID_CHARS = 8;
/** The session header and name come before any message; this much of a file holds them. */
const HEAD_BYTES = 256 * 1024;

function head(file: string): string {
  const fd = openSync(file, "r");
  try {
    const buffer = Buffer.alloc(HEAD_BYTES);
    const read = readSync(fd, buffer, 0, HEAD_BYTES, 0);
    return buffer.subarray(0, read).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

function parseLine(line: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The child session's header and its latest `<type>#<id8>` name, from the head of the file. */
function childOf(file: string, parentSessionFile: string): { type: string; idChars: string } | undefined {
  let text: string;
  try {
    text = head(file);
  } catch {
    return undefined;
  }
  const lines = text.split("\n");
  const header = parseLine(lines[0] ?? "");
  if (header?.type !== "session" || header.parentSession !== parentSessionFile) return undefined;
  let named: { type: string; idChars: string } | undefined;
  for (const line of lines.slice(1)) {
    if (!line.includes('"session_info"')) continue;
    const entry = parseLine(line);
    const match = typeof entry?.name === "string" ? /^(.+)#([0-9a-f]{8})$/.exec(entry.name) : null;
    if (entry?.type === "session_info" && match) named = { type: match[1], idChars: match[2] };
  }
  return named;
}

/** The full id the parent's own transcript reported for `ref`, when it reported exactly one. */
function fullIdFromTranscript(parentSessionFile: string, ref: string): string | undefined {
  let text: string;
  try {
    text = readFileSync(parentSessionFile, "utf8");
  } catch {
    return undefined;
  }
  const ids = new Set<string>();
  const pattern = new RegExp(`Agent ID: (${ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[0-9a-f-]*)`, "g");
  for (const match of text.matchAll(pattern)) {
    if (match[1].length === ID_LENGTH) ids.add(match[1]);
  }
  return ids.size === 1 ? [...ids][0] : undefined;
}

/**
 * The saved conversation of the child `ref` names — a full id or a prefix of at
 * least 8 characters — among the sessions next to `parentSessionFile` whose
 * header names that file as their parent. `"ambiguous"` when several fit.
 */
export function findSavedChild(parentSessionFile: string | undefined, ref: string): SavedChild | "ambiguous" | undefined {
  if (parentSessionFile === undefined || ref.length < NAME_ID_CHARS || ref.length > ID_LENGTH) return undefined;
  const dir = dirname(parentSessionFile);
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return undefined;
  }
  const idChars = ref.slice(0, NAME_ID_CHARS);
  const found: SavedChild[] = [];
  for (const name of names) {
    if (!name.endsWith(".jsonl")) continue;
    const file = join(dir, name);
    if (file === parentSessionFile) continue;
    const child = childOf(file, parentSessionFile);
    if (child?.idChars === idChars) found.push({ sessionFile: file, type: child.type });
  }
  if (found.length > 1) return "ambiguous";
  if (found.length === 0) return undefined;
  const id = ref.length === ID_LENGTH ? ref : fullIdFromTranscript(parentSessionFile, ref);
  return { ...found[0], ...(id !== undefined && { id }) };
}
