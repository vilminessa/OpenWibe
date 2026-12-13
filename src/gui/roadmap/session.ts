/**
 * Reading and writing the roadmap file over the server's file API: the bytes of `.openwibe/roadmap.json` under the
 * project root, bounded by ROADMAP_MAX_BYTES, and a save that refuses a roadmap the core cannot parse back.
 */
import type { Context } from "@opencode/plugin/gui"
import type { RoadmapFile } from "./model"
import { serializeRoadmap } from "./model"
import { canWriteRoadmap, decodeRoadmap, ROADMAP_MAX_BYTES, ROADMAP_PATH } from "./source"

/** A message that names a missing file, as servers and runtimes spell it. */
const MISSING_FILE = /file not found|enoent|\b404\b/i

/**
 * Whether a failed file call means the file does not exist (yet), rather than that it could not be read. Servers
 * report it as a tagged error or an HTTP status, and an older host may pass the runtime's text through.
 */
export function isMissingFileError(error: unknown): boolean {
  if (typeof error === "string") return MISSING_FILE.test(error)
  if (typeof error !== "object" || error === null) return false
  const record = error as { _tag?: unknown; message?: unknown; detail?: unknown }
  if (record._tag === "FileNotFoundError") return true
  const message = typeof record.message === "string" ? record.message : ""
  const detail = typeof record.detail === "string" ? record.detail : ""
  // A bare "not found" is left out on purpose: a location that does not exist is a different failure than a file.
  return MISSING_FILE.test(message) || MISSING_FILE.test(detail)
}

/**
 * Reads the roadmap's text from `root`. Rejects when the file is missing (see `isMissingFileError`), unreadable, or
 * larger than ROADMAP_MAX_BYTES; the caller parses the text with `parseRoadmap`.
 */
export async function readRoadmap(ctx: Context, root: string, signal?: AbortSignal): Promise<string> {
  const bytes = await ctx.client.file.read({ location: { directory: root }, path: ROADMAP_PATH }, { signal })
  if (bytes.byteLength > ROADMAP_MAX_BYTES) {
    throw new Error(`roadmap is too large: ${bytes.byteLength} bytes (max ${ROADMAP_MAX_BYTES})`)
  }
  return decodeRoadmap(bytes)
}

/** A write of one text to the roadmap path under a root. */
type FileWrite = (root: string, text: string) => Promise<void>

/**
 * The client's file write, or undefined when this client has none. The current API is `experimental.file.write`;
 * older clients only have the deprecated `file.write` alias, which takes the same input.
 */
function fileWrite(ctx: Context): FileWrite | undefined {
  const client = ctx.client
  const experimental = client.experimental?.file
  if (experimental !== undefined && typeof experimental.write === "function") {
    const write = experimental.write.bind(experimental)
    return (root, text) =>
      write({
        location: { directory: root },
        path: ROADMAP_PATH,
        payload: new TextEncoder().encode(text),
      }).then(() => undefined)
  }
  const file = client.file
  if (typeof file?.write === "function") {
    const write = file.write.bind(file)
    return (root, text) =>
      write({
        location: { directory: root },
        path: ROADMAP_PATH,
        payload: new TextEncoder().encode(text),
      }).then(() => undefined)
  }
  return undefined
}

/** Whether this client can write files at all; without it the roadmap stays read-only. */
export function canWriteRoadmapFile(ctx: Context): boolean {
  return fileWrite(ctx) !== undefined
}

/**
 * Saves a roadmap under `root`. The roadmap must pass `canWriteRoadmap` (it parses back and fits the size limit), and
 * the client must have a file write; otherwise the promise rejects and the file is left untouched.
 */
export async function writeRoadmap(ctx: Context, root: string, roadmap: RoadmapFile): Promise<void> {
  const check = canWriteRoadmap(roadmap)
  if (!check.ok) throw new Error(check.error)
  const write = fileWrite(ctx)
  if (write === undefined) throw new Error("this client cannot write files")
  await write(root, serializeRoadmap(roadmap))
}
