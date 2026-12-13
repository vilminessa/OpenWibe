/**
 * The roadmap file (`.openwibe/roadmap.json`): a local, uncommitted plan of stages with their state. This module is
 * the pure data core - parsing, normalizing and serializing - with no UI and no I/O.
 */

/** The statuses a stage can have. */
export const STAGE_STATUSES = ["planned", "in_progress", "blocked", "review", "done", "cancelled"] as const

/** One stage status. */
export type StageStatus = (typeof STAGE_STATUSES)[number]

/** Whether a value is a known stage status. */
export function isStageStatus(value: unknown): value is StageStatus {
  return typeof value === "string" && (STAGE_STATUSES as readonly string[]).includes(value)
}

/** Who works on a stage: the subagent claim on it. */
export interface StageOwner {
  agent?: string
  sessionID?: string
  jobID?: string
  claimedAt?: string
}

/** One stage of the roadmap. */
export interface RoadmapStage {
  id: string
  title: string
  description?: string
  status: StageStatus
  order: number
  phase?: string
  dependsOn?: string[]
  owner?: StageOwner
  notes?: string
  createdAt?: string
  updatedAt: string
  statusChangedAt?: string
  finishedAt?: string
}

/**
 * The parsed roadmap file. Unknown fields of the file and of its stages survive parse and serialize, so an edited
 * file keeps data written by another tool.
 */
export interface RoadmapFile {
  version: 1
  protocol?: "roadmap.v1"
  title?: string
  updatedAt?: string
  stages: RoadmapStage[]
}

/** The outcome of parsing a roadmap text: the roadmap with its warnings, or the reason it cannot be read. */
export type ParseResult =
  | { ok: true; roadmap: RoadmapFile; warnings: string[] }
  | { ok: false; error: string }

const STAGE_KEYS: ReadonlySet<string> = new Set([
  "id",
  "title",
  "description",
  "status",
  "order",
  "phase",
  "dependsOn",
  "owner",
  "notes",
  "createdAt",
  "updatedAt",
  "statusChangedAt",
  "finishedAt",
])

const FILE_KEYS: ReadonlySet<string> = new Set(["version", "protocol", "title", "updatedAt", "stages"])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The text without a leading UTF-8 BOM, which editors on Windows like to add. */
function stripBom(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text
}

/** Copies the keys of `raw` that are not known into `known`, keeping their values as they came from JSON. */
function withExtras<T extends object>(known: T, raw: Record<string, unknown>, keys: ReadonlySet<string>): T {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(known)) result[key] = value
  for (const key of Object.keys(raw)) {
    if (keys.has(key)) continue
    result[key] = raw[key]
  }
  return result as T
}

function parseOwner(raw: unknown): StageOwner | undefined {
  if (!isRecord(raw)) return undefined
  const owner: StageOwner = {}
  if (typeof raw.agent === "string") owner.agent = raw.agent
  if (typeof raw.sessionID === "string") owner.sessionID = raw.sessionID
  if (typeof raw.jobID === "string") owner.jobID = raw.jobID
  if (typeof raw.claimedAt === "string") owner.claimedAt = raw.claimedAt
  return Object.keys(owner).length === 0 ? undefined : owner
}

/**
 * One stage normalized: identity and structure are kept, presentation fields fall back to safe defaults. Unknown
 * fields are kept as they came. A missing or unknown status reads as planned with a warning, and a missing order
 * falls back to the stage's index in the file.
 */
function parseStage(
  raw: Record<string, unknown>,
  index: number,
  now: string,
  ids: ReadonlySet<string>,
  warnings: string[],
): RoadmapStage {
  const id = raw.id as string

  let title = ""
  if (typeof raw.title === "string") title = raw.title
  else warnings.push(`stage "${id}": missing title`)

  let status: StageStatus = "planned"
  if (isStageStatus(raw.status)) status = raw.status
  else if (raw.status === undefined) warnings.push(`stage "${id}": missing status, using planned`)
  else warnings.push(`stage "${id}": unknown status ${JSON.stringify(raw.status)}, using planned`)

  let order = index
  if (typeof raw.order === "number" && Number.isFinite(raw.order)) order = raw.order
  else if (raw.order !== undefined) warnings.push(`stage "${id}": invalid order, using ${index}`)

  let dependsOn: string[] | undefined
  if (Array.isArray(raw.dependsOn)) {
    dependsOn = raw.dependsOn.filter((dependency): dependency is string => typeof dependency === "string")
    for (const dependency of dependsOn) {
      if (!ids.has(dependency)) warnings.push(`stage "${id}": depends on missing stage "${dependency}"`)
    }
  } else if (raw.dependsOn !== undefined) {
    warnings.push(`stage "${id}": invalid dependsOn`)
  }

  const stage: RoadmapStage = {
    id,
    title,
    status,
    order,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now,
  }
  if (typeof raw.description === "string") stage.description = raw.description
  if (typeof raw.phase === "string") stage.phase = raw.phase
  if (dependsOn !== undefined) stage.dependsOn = dependsOn
  const owner = parseOwner(raw.owner)
  if (owner !== undefined) stage.owner = owner
  if (typeof raw.notes === "string") stage.notes = raw.notes
  if (typeof raw.createdAt === "string") stage.createdAt = raw.createdAt
  if (typeof raw.statusChangedAt === "string") stage.statusChangedAt = raw.statusChangedAt
  if (typeof raw.finishedAt === "string") stage.finishedAt = raw.finishedAt
  return withExtras(stage, raw, STAGE_KEYS)
}

/**
 * Reads a roadmap text. A leading BOM is ignored and the JSON must be an object with `version: 1` and an array of
 * stages whose ids are unique and non-empty; anything else is an error. Stages with a missing or unknown status
 * become planned, dependencies on stages the file does not define are reported, and every warning is returned
 * beside the roadmap. `now` fills a stage's missing `updatedAt`, so a caller that cares about time passes it.
 */
export function parseRoadmap(text: string, now = ""): ParseResult {
  let data: unknown
  try {
    data = JSON.parse(stripBom(text))
  } catch (error) {
    return { ok: false, error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (!isRecord(data)) return { ok: false, error: "roadmap must be a JSON object" }
  if (data.version !== 1) {
    return { ok: false, error: `unsupported roadmap version: ${JSON.stringify(data.version)} (expected 1)` }
  }
  if (!Array.isArray(data.stages)) return { ok: false, error: "roadmap stages must be an array" }

  const warnings: string[] = []
  const ids = new Set<string>()
  for (let index = 0; index < data.stages.length; index += 1) {
    const raw: unknown = data.stages[index]
    if (!isRecord(raw)) return { ok: false, error: `stage ${index} must be an object` }
    const id = raw.id
    if (typeof id !== "string" || id === "") return { ok: false, error: `stage ${index} has no id` }
    if (ids.has(id)) return { ok: false, error: `duplicate stage id: ${id}` }
    ids.add(id)
  }

  const stages = data.stages.map((raw, index) =>
    parseStage(raw as Record<string, unknown>, index, now, ids, warnings),
  )

  let protocol: "roadmap.v1" | undefined
  if (data.protocol !== undefined) {
    if (data.protocol === "roadmap.v1") protocol = data.protocol
    else warnings.push(`unknown protocol ${JSON.stringify(data.protocol)}, ignoring`)
  }

  const roadmap: RoadmapFile = { version: 1, stages }
  if (protocol !== undefined) roadmap.protocol = protocol
  if (typeof data.title === "string") roadmap.title = data.title
  if (typeof data.updatedAt === "string") roadmap.updatedAt = data.updatedAt
  return { ok: true, roadmap: withExtras(roadmap, data, FILE_KEYS), warnings }
}

function ownerObject(owner: StageOwner): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (owner.agent !== undefined) out.agent = owner.agent
  if (owner.sessionID !== undefined) out.sessionID = owner.sessionID
  if (owner.jobID !== undefined) out.jobID = owner.jobID
  if (owner.claimedAt !== undefined) out.claimedAt = owner.claimedAt
  return out
}

/** One stage as JSON, with its known fields in a fixed order and its unknown fields after them. */
function stageObject(stage: RoadmapStage): Record<string, unknown> {
  const out: Record<string, unknown> = { id: stage.id, title: stage.title }
  if (stage.description !== undefined) out.description = stage.description
  out.status = stage.status
  out.order = stage.order
  if (stage.phase !== undefined) out.phase = stage.phase
  if (stage.dependsOn !== undefined) out.dependsOn = [...stage.dependsOn]
  if (stage.owner !== undefined) out.owner = ownerObject(stage.owner)
  if (stage.notes !== undefined) out.notes = stage.notes
  if (stage.createdAt !== undefined) out.createdAt = stage.createdAt
  out.updatedAt = stage.updatedAt
  if (stage.statusChangedAt !== undefined) out.statusChangedAt = stage.statusChangedAt
  if (stage.finishedAt !== undefined) out.finishedAt = stage.finishedAt
  for (const key of Object.keys(stage)) {
    if (STAGE_KEYS.has(key)) continue
    out[key] = (stage as unknown as Record<string, unknown>)[key]
  }
  return out
}

/**
 * Writes a roadmap as JSON: two-space indentation, a fixed order for the known fields of the file and of every
 * stage (unknown fields follow them), and a trailing newline. Undefined fields are left out, so the output is
 * stable for a given roadmap.
 */
export function serializeRoadmap(roadmap: RoadmapFile): string {
  const file: Record<string, unknown> = { version: roadmap.version }
  if (roadmap.protocol !== undefined) file.protocol = roadmap.protocol
  if (roadmap.title !== undefined) file.title = roadmap.title
  if (roadmap.updatedAt !== undefined) file.updatedAt = roadmap.updatedAt
  file.stages = roadmap.stages.map(stageObject)
  for (const key of Object.keys(roadmap)) {
    if (FILE_KEYS.has(key)) continue
    file[key] = (roadmap as unknown as Record<string, unknown>)[key]
  }
  return `${JSON.stringify(file, null, 2)}\n`
}

/** A roadmap with no stages, ready to be filled in. */
export function emptyRoadmap(title?: string): RoadmapFile {
  const roadmap: RoadmapFile = { version: 1, protocol: "roadmap.v1", stages: [] }
  if (title !== undefined) roadmap.title = title
  return roadmap
}
