/**
 * Installing the Vilminessa agent from the widget's Settings view: where the agent file lives under the project
 * root, whether the server already lists it, and what the install button offers. Pure data logic; the file write
 * itself is done by the view.
 */

/** The agent file's path, relative to the project root. */
export const AGENT_TARGET = ".opencode/agents/vilminessa.md"

/** The agent's name in the server's agent list, matched regardless of case. */
const AGENT_NAME = "vilminessa"

/** The parts of a listed agent this module reads: its display name and its id. */
export interface ListedAgent {
  name?: string
  id?: string
}

/**
 * Whether the server's agent list contains Vilminessa. Agents are matched by name and by id, ignoring case: the
 * server derives the id from the file name, while the name comes from the agent's own declaration.
 */
export function isVilminessaInstalled(agents: readonly ListedAgent[]): boolean {
  return agents.some((agent) =>
    [agent.name, agent.id].some((value) => value !== undefined && value.trim().toLowerCase() === AGENT_NAME),
  )
}

/**
 * What the install button offers:
 * - `install`: the agent is missing and can be written.
 * - `reinstall`: the agent is installed and can be rewritten.
 * - `installed`: the agent is installed but this client cannot write files, so it can only be shown.
 * - `unavailable`: there is no session to locate the project, or the missing agent cannot be written.
 */
export type AgentInstallState = "install" | "reinstall" | "installed" | "unavailable"

/** The button's state from what the view knows: a mounted session, a file write, and the listed agent. */
export function agentInstallState(input: {
  hasSession: boolean
  canWrite: boolean
  installed: boolean
}): AgentInstallState {
  if (!input.hasSession) return "unavailable"
  if (input.installed) return input.canWrite ? "reinstall" : "installed"
  return input.canWrite ? "install" : "unavailable"
}
