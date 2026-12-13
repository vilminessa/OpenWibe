import { Ipc } from "@opencode/plugin/gui"
import { Schema } from "effect"

/** What a ref decoration points at: the checked-out HEAD, a local branch, a remote-tracking ref, a tag, or other. */
export const RefKindSchema = Schema.Literals(["head", "branch", "remote", "tag", "other"])

/** One ref shown on a commit: its short name and what kind of ref it is. */
export const GraphRefSchema = Schema.Struct({
  name: Schema.String,
  kind: RefKindSchema,
})

/** One commit of the history graph, as git prints it. */
export const CommitSchema = Schema.Struct({
  hash: Schema.String,
  parents: Schema.Array(Schema.String),
  author: Schema.String,
  time: Schema.Number,
  refs: Schema.Array(GraphRefSchema),
  subject: Schema.String,
})

/** One page of the history: its commits, whether older ones remain, and why git failed. */
export const LogPageSchema = Schema.Struct({
  commits: Schema.Array(CommitSchema),
  hasMore: Schema.Boolean,
  error: Schema.optional(Schema.String),
})

/** What a page request names: the repository directory, which history, and where the page starts. */
export const LogQuerySchema = Schema.Struct({
  directory: Schema.String,
  all: Schema.Boolean,
  limit: Schema.Number,
  skip: Schema.Number,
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
