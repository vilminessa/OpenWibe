import { Ipc } from "@opencode/plugin/gui"
import { Schema } from "effect"

/** What a ref decoration points at: the checked-out HEAD, a local branch, a remote-tracking ref, a tag, or other. */
export const RefKindSchema = Schema.Literals(["head", "branch", "remote", "tag", "other"])

/**
 * One ref shown on a commit: its short name, what kind of ref it is, and, for a branch with an upstream, how far
 * it has diverged from it.
 */
export const GraphRefSchema = Schema.Struct({
  name: Schema.String,
  kind: RefKindSchema,
  ahead: Schema.optional(Schema.Number),
  behind: Schema.optional(Schema.Number),
})

/** One commit of the history graph, as git prints it, with whether a remote already has it. */
export const CommitSchema = Schema.Struct({
  hash: Schema.String,
  parents: Schema.Array(Schema.String),
  author: Schema.String,
  time: Schema.Number,
  refs: Schema.Array(GraphRefSchema),
  subject: Schema.String,
  pushed: Schema.optional(Schema.Boolean),
})

/**
 * One page of the history: its commits, whether older ones remain, and why git failed. The remote fields
 * describe the push view: the remotes git knows, the selected one, when the last fetch happened, and why a fetch
 * asked for by the request failed.
 */
export const LogPageSchema = Schema.Struct({
  commits: Schema.Array(CommitSchema),
  hasMore: Schema.Boolean,
  error: Schema.optional(Schema.String),
  remotes: Schema.optional(Schema.Array(Schema.String)),
  selectedRemote: Schema.optional(Schema.String),
  fetchedAt: Schema.optional(Schema.Number),
  fetchError: Schema.optional(Schema.String),
  hasRemotes: Schema.optional(Schema.Boolean),
})

/**
 * What a page request names: the repository directory, which history, where the page starts, and the push view it
 * asks for: one remote or all of them, only commits no remote has, and whether to fetch first.
 */
export const LogQuerySchema = Schema.Struct({
  directory: Schema.String,
  all: Schema.Boolean,
  limit: Schema.Number,
  skip: Schema.Number,
  remote: Schema.optional(Schema.String),
  localOnly: Schema.optional(Schema.Boolean),
  refresh: Schema.optional(Schema.Boolean),
})

/**
 * The graph's bridge from a window to the main process: git history is read where Node runs, and the window only
 * gets the parsed commits. On the web, where no main process runs, every call rejects.
 */
export const GitLog = Ipc.define({
  id: "openwibe.gitlog",
  methods: {
    log: {
      input: LogQuerySchema,
      output: LogPageSchema,
    },
  },
})

/** One ref of the graph. */
export type GraphRef = (typeof GraphRefSchema)["Type"]

/** What a ref is, which picks its badge's look. */
export type RefKind = GraphRef["kind"]

/** One commit of the graph. */
export type GraphCommit = (typeof CommitSchema)["Type"]

/** One page of the graph's history. */
export type GraphPage = (typeof LogPageSchema)["Type"]

/** A page request. */
export type GraphQuery = (typeof LogQuerySchema)["Type"]
