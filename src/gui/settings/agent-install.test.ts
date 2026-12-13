/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { AGENT_TARGET, agentInstallState, isVilminessaInstalled } from "./agent-install"

// The template is bundled into the GUI with Vite's `?raw`, which bun test does not run: read the source file.
const TEMPLATE = readFileSync(
  new URL("../../../integrations/opencode/agents/vilminessa.md", import.meta.url),
  "utf8",
)

describe("AGENT_TARGET", () => {
  test("is the project-local agent file", () => {
    expect(AGENT_TARGET).toBe(".opencode/agents/vilminessa.md")
  })
})

describe("isVilminessaInstalled", () => {
  test("matches the agent by name, in any case", () => {
    expect(isVilminessaInstalled([{ name: "Vilminessa" }])).toBe(true)
    expect(isVilminessaInstalled([{ name: "vilminessa" }])).toBe(true)
    expect(isVilminessaInstalled([{ name: "VILMINESSA" }])).toBe(true)
  })

  test("matches the agent by id when the name is absent", () => {
    expect(isVilminessaInstalled([{ id: "vilminessa" }])).toBe(true)
    expect(isVilminessaInstalled([{ id: "Vilminessa" }])).toBe(true)
  })

  test("finds it among other agents", () => {
    expect(isVilminessaInstalled([{ name: "build", id: "build" }, { name: "Vilminessa" }])).toBe(true)
  })

  test("is false for other agents and an empty list", () => {
    expect(isVilminessaInstalled([])).toBe(false)
    expect(isVilminessaInstalled([{ name: "build" }, { id: "orchestrator" }])).toBe(false)
    expect(isVilminessaInstalled([{}])).toBe(false)
  })
})

describe("agentInstallState", () => {
  test("offers to install a missing agent when it can be written", () => {
    expect(agentInstallState({ hasSession: true, canWrite: true, installed: false })).toBe("install")
  })

  test("offers to reinstall an installed agent", () => {
    expect(agentInstallState({ hasSession: true, canWrite: true, installed: true })).toBe("reinstall")
  })

  test("only shows an installed agent when this client cannot write files", () => {
    expect(agentInstallState({ hasSession: true, canWrite: false, installed: true })).toBe("installed")
  })

  test("is unavailable without a session to locate the project", () => {
    expect(agentInstallState({ hasSession: false, canWrite: true, installed: false })).toBe("unavailable")
    expect(agentInstallState({ hasSession: false, canWrite: true, installed: true })).toBe("unavailable")
  })

  test("is unavailable when a missing agent cannot be written", () => {
    expect(agentInstallState({ hasSession: true, canWrite: false, installed: false })).toBe("unavailable")
  })
})

describe("the Vilminessa template", () => {
  test("is not empty", () => {
    expect(TEMPLATE.trim().length).toBeGreaterThan(0)
  })

  test("declares a primary agent", () => {
    expect(TEMPLATE).toContain("mode: primary")
    expect(TEMPLATE).toContain("description:")
    expect(TEMPLATE).toMatch(/^color: "#[0-9a-f]{6}"$/m)
  })

  test("names Vilminessa and its roadmap", () => {
    expect(TEMPLATE).toContain("Vilminessa")
    expect(TEMPLATE).toContain("roadmap.json")
  })
})
