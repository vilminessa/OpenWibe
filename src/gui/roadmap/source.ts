/**
 * Where the roadmap lives and how its bytes are read and written: the fixed path under the project root, UTF-8
 * decoding with BOM handling, the file-change filter, and the guard run before saving.
 */
import { entryPath, fileInDirectory, resolvePath } from "../panel/rows"
import { normalizePath } from "../worktrees"
import type { RoadmapFile } from "./model"
import { parseRoadmap, serializeRoadmap } from "./model"

/** The roadmap's path, relative to the project root. It is local state and is not committed. */
export const ROADMAP_PATH = ".openwibe/roadmap.json"

/** The largest roadmap accepted for reading or writing. */
export const ROADMAP_MAX_BYTES = 256 * 1024

/** The roadmap text of some bytes: UTF-8, without a leading BOM. */
export function decodeRoadmap(bytes: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(bytes)
  return text.startsWith("\uFEFF") ? text.slice(1) : text
}

/**
 * Whether a changed file is the roadmap: the same file as ROADMAP_PATH inside `root`. Paths compare normalized -
 * case-folded, forward slashes, no trailing separator, `.` and `..` resolved - so a server spelling
 * `C:\\Proj\\.openwibe\\roadmap.json` matches a root of `C:/proj`, while a subdirectory's roadmap or another
 * project's does not.
 */
export function roadmapEvent(root: string, file: string | undefined): boolean {
  if (file === undefined || file === "" || root === "") return false
  if (!fileInDirectory(root, file)) return false
  const target = normalizePath(entryPath(root, ROADMAP_PATH))
  const full = normalizePath(resolvePath(entryPath(root, file)))
  return full === target
}

/**
 * Whether a roadmap may be written: what is serialized must parse back cleanly, and the text must fit in
 * ROADMAP_MAX_BYTES. This catches broken values (a wrong version, duplicate stage ids) before they reach the file.
 */
export function canWriteRoadmap(roadmap: RoadmapFile): { ok: true } | { ok: false; error: string } {
  const text = serializeRoadmap(roadmap)
  const size = new TextEncoder().encode(text).byteLength
  if (size > ROADMAP_MAX_BYTES) {
    return { ok: false, error: `roadmap is too large: ${size} bytes (max ${ROADMAP_MAX_BYTES})` }
  }
  const parsed = parseRoadmap(text)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  return { ok: true }
}
