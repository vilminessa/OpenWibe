/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { ParseResult, RoadmapFile, RoadmapStage } from "./model"
import { emptyRoadmap, isStageStatus, parseRoadmap, serializeRoadmap, STAGE_STATUSES } from "./model"

const NOW = "2026-02-02T00:00:00.000Z"

const minimal = `{
  "version": 1,
  "stages": [
    { "id": "setup", "title": "Setup", "status": "planned", "order": 0, "updatedAt": "2026-01-01T00:00:00.000Z" }
  ]
}`

function parseOk(text: string, now?: string): { roadmap: RoadmapFile; warnings: string[] } {
  const result: ParseResult = parseRoadmap(text, now)
  if (!result.ok) throw new Error(`expected a roadmap, got: ${result.error}`)
  return result
}

function parseError(text: string): string {
  const result = parseRoadmap(text)
  if (result.ok) throw new Error("expected a parse error")
  return result.error
}

describe("parseRoadmap", () => {
  test("reads a valid minimal file without warnings", () => {
    const { roadmap, warnings } = parseOk(minimal)
    expect(roadmap.version).toBe(1)
    expect(warnings).toEqual([])
    expect(roadmap.stages).toEqual([
      {
        id: "setup",
        title: "Setup",
        status: "planned",
        order: 0,
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ])
  })

  test("ignores a leading UTF-8 BOM", () => {
    expect(parseOk(`\uFEFF${minimal}`).roadmap.stages[0].id).toBe("setup")
  })

  test("rejects text that is not JSON", () => {
    expect(parseError("{ nope")).toContain("invalid JSON")
  })

  test("rejects a root that is not an object", () => {
    expect(parseError("[]")).toContain("JSON object")
    expect(parseError("null")).toContain("JSON object")
    expect(parseError('"roadmap"')).toContain("JSON object")
  })

  test("rejects another version", () => {
    expect(parseError('{"version":2,"stages":[]}')).toContain("version")
    expect(parseError('{"stages":[]}')).toContain("version")
  })

  test("rejects stages that are not an array", () => {
    expect(parseError('{"version":1,"stages":{}}')).toContain("stages")
    expect(parseError('{"version":1}')).toContain("stages")
  })

  test("rejects a stage that is not an object", () => {
    expect(parseError('{"version":1,"stages":["a"]}')).toContain("stage 0")
    expect(parseError('{"version":1,"stages":[null]}')).toContain("stage 0")
  })

  test("rejects duplicate ids", () => {
    const text = '{"version":1,"stages":[{"id":"a"},{"id":"a"}]}'
    expect(parseError(text)).toContain("duplicate stage id")
  })

  test("rejects a missing or empty id", () => {
    expect(parseError('{"version":1,"stages":[{"title":"A"}]}')).toContain("no id")
    expect(parseError('{"version":1,"stages":[{"id":""}]}')).toContain("no id")
    expect(parseError('{"version":1,"stages":[{"id":7}]}')).toContain("no id")
  })

  test("turns an unknown status into planned with a warning", () => {
    const { roadmap, warnings } = parseOk(`{"version":1,"stages":[{"id":"a","title":"A","status":"wat"}]}`)
    expect(roadmap.stages[0].status).toBe("planned")
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain("unknown status")
  })

  test("turns a missing status into planned with a warning", () => {
    const { roadmap, warnings } = parseOk('{"version":1,"stages":[{"id":"a"}]}')
    expect(roadmap.stages[0].status).toBe("planned")
    expect(warnings.some((warning) => warning.includes("missing status"))).toBe(true)
  })

  test("keeps every known status", () => {
    for (const status of STAGE_STATUSES) {
      const { roadmap } = parseOk(`{"version":1,"stages":[{"id":"a","status":"${status}"}]}`)
      expect(roadmap.stages[0].status).toBe(status)
    }
  })

  test("defaults order to the stage's index and warns about an invalid one", () => {
    const { roadmap, warnings } = parseOk('{"version":1,"stages":[{"id":"a"},{"id":"b"},{"id":"c","order":"x"}]}')
    expect(roadmap.stages.map((stage) => stage.order)).toEqual([0, 1, 2])
    expect(warnings.filter((warning) => warning.includes("order"))).toHaveLength(1)
  })

  test("keeps a finite order, including negatives and fractions", () => {
    const { roadmap } = parseOk('{"version":1,"stages":[{"id":"a","order":-2.5}]}')
    expect(roadmap.stages[0].order).toBe(-2.5)
  })

  test("fills a missing updatedAt from now, empty by default", () => {
    expect(parseOk('{"version":1,"stages":[{"id":"a"}]}').roadmap.stages[0].updatedAt).toBe("")
    expect(parseOk('{"version":1,"stages":[{"id":"a"}]}', NOW).roadmap.stages[0].updatedAt).toBe(NOW)
  })

  test("warns about a dependency on a stage the file does not define", () => {
    const { roadmap, warnings } = parseOk(
      '{"version":1,"stages":[{"id":"a","title":"A","status":"planned","dependsOn":["b","ghost"]},{"id":"b","title":"B","status":"planned"}]}',
    )
    expect(roadmap.stages[0].dependsOn).toEqual(["b", "ghost"])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('"ghost"')
  })

  test("keeps an empty dependency list and drops a non-array one with a warning", () => {
    const { roadmap, warnings } = parseOk(
      '{"version":1,"stages":[{"id":"a","dependsOn":[]},{"id":"b","dependsOn":"a"}]}',
    )
    expect(roadmap.stages[0].dependsOn).toEqual([])
    expect(roadmap.stages[1].dependsOn).toBeUndefined()
    expect(warnings.some((warning) => warning.includes("dependsOn"))).toBe(true)
  })

  test("keeps a valid owner and drops fields of the wrong type", () => {
    const { roadmap } = parseOk(
      '{"version":1,"stages":[{"id":"a","owner":{"agent":"explore","sessionID":"s1","jobID":7,"claimedAt":"t","junk":1}}]}',
    )
    expect(roadmap.stages[0].owner).toEqual({ agent: "explore", sessionID: "s1", claimedAt: "t" })
  })

  test("drops a non-object owner", () => {
    expect(parseOk('{"version":1,"stages":[{"id":"a","owner":"me"}]}').roadmap.stages[0].owner).toBeUndefined()
  })

  test("keeps only string timestamps and text fields", () => {
    const { roadmap } = parseOk(
      '{"version":1,"stages":[{"id":"a","description":7,"phase":false,"notes":{},"createdAt":1,"statusChangedAt":null,"finishedAt":[]}]}',
    )
    const stage: RoadmapStage = roadmap.stages[0]
    expect(stage.description).toBeUndefined()
    expect(stage.phase).toBeUndefined()
    expect(stage.notes).toBeUndefined()
    expect(stage.createdAt).toBeUndefined()
    expect(stage.statusChangedAt).toBeUndefined()
    expect(stage.finishedAt).toBeUndefined()
  })

  test("keeps unknown fields of the file and of the stages through serialize", () => {
    const text = JSON.stringify({
      version: 1,
      generatedBy: "tool",
      stages: [{ id: "a", title: "A", status: "planned", order: 0, updatedAt: "t", color: "red", meta: { x: 1 } }],
    })
    const { roadmap } = parseOk(text)
    expect((roadmap as unknown as Record<string, unknown>).generatedBy).toBe("tool")
    const parsedStage = roadmap.stages[0] as unknown as Record<string, unknown>
    expect(parsedStage.color).toBe("red")
    expect(parsedStage.meta).toEqual({ x: 1 })

    const serialized = serializeRoadmap(roadmap)
    expect(serialized).toContain('"generatedBy": "tool"')
    expect(serialized).toContain('"color": "red"')
    expect(serializeRoadmap(parseOk(serialized).roadmap)).toBe(serialized)
  })

  test("keeps the protocol marker and warns about an unknown one", () => {
    const known = parseOk('{"version":1,"protocol":"roadmap.v1","stages":[]}')
    expect(known.roadmap.protocol).toBe("roadmap.v1")
    expect(known.warnings).toEqual([])
    const unknown = parseOk('{"version":1,"protocol":"roadmap.v9","stages":[]}')
    expect(unknown.roadmap.protocol).toBeUndefined()
    expect(unknown.warnings[0]).toContain("protocol")
  })

  test("keeps the file title and updatedAt when they are strings", () => {
    const { roadmap } = parseOk('{"version":1,"title":"Plan","updatedAt":"t","stages":[]}')
    expect(roadmap.title).toBe("Plan")
    expect(roadmap.updatedAt).toBe("t")
  })

  test("round-trips a fully specified roadmap", () => {
    const roadmap: RoadmapFile = {
      version: 1,
      protocol: "roadmap.v1",
      title: "Plan",
      updatedAt: NOW,
      stages: [
        {
          id: "a",
          title: "A",
          description: "first",
          status: "in_progress",
          order: 0,
          phase: "one",
          dependsOn: ["b"],
          owner: { agent: "explore", sessionID: "s1", jobID: "j1", claimedAt: NOW },
          notes: "note",
          createdAt: NOW,
          updatedAt: NOW,
          statusChangedAt: NOW,
          finishedAt: NOW,
        },
        { id: "b", title: "B", status: "done", order: 1, updatedAt: NOW },
      ],
    }
    const parsed = parseOk(serializeRoadmap(roadmap))
    expect(parsed.warnings).toEqual([])
    expect(parsed.roadmap).toEqual(roadmap)
  })
})

describe("serializeRoadmap", () => {
  test("writes two-space JSON with a trailing newline", () => {
    expect(serializeRoadmap(emptyRoadmap())).toBe(
      '{\n  "version": 1,\n  "protocol": "roadmap.v1",\n  "stages": []\n}\n',
    )
  })

  test("orders the known stage fields regardless of the object's insertion order", () => {
    const stage: RoadmapStage = {
      finishedAt: "f",
      updatedAt: "u",
      statusChangedAt: "s",
      createdAt: "c",
      notes: "n",
      owner: { sessionID: "s1" },
      dependsOn: ["b"],
      phase: "p",
      order: 1,
      status: "planned",
      description: "d",
      title: "A",
      id: "a",
    }
    const text = serializeRoadmap({ version: 1, stages: [stage] })
    const positions = ["id", "title", "description", "status", "order", "phase", "dependsOn", "owner", "notes", "createdAt", "updatedAt", "statusChangedAt", "finishedAt"].map(
      (key) => text.indexOf(`"${key}"`),
    )
    expect(positions.every((position) => position !== -1)).toBe(true)
    expect([...positions].sort((left, right) => left - right)).toEqual(positions)
  })

  test("omits undefined fields", () => {
    const text = serializeRoadmap({ version: 1, stages: [{ id: "a", title: "A", status: "planned", order: 0, updatedAt: "t" }] })
    expect(text).not.toContain("description")
    expect(text).not.toContain("owner")
    expect(text).not.toContain("finishedAt")
  })

  test("is stable through a parse", () => {
    const roadmap = emptyRoadmap("Plan")
    roadmap.stages.push({ id: "a", title: "A", status: "review", order: 3, updatedAt: NOW })
    const text = serializeRoadmap(roadmap)
    expect(serializeRoadmap(parseOk(text).roadmap)).toBe(text)
  })
})

describe("emptyRoadmap", () => {
  test("is a version 1 roadmap without stages", () => {
    expect(emptyRoadmap()).toEqual({ version: 1, protocol: "roadmap.v1", stages: [] })
  })

  test("keeps a title when one is given", () => {
    expect(emptyRoadmap("Plan").title).toBe("Plan")
    expect(emptyRoadmap("").title).toBe("")
  })
})

describe("isStageStatus", () => {
  test("accepts the known statuses only", () => {
    for (const status of STAGE_STATUSES) expect(isStageStatus(status)).toBe(true)
    expect(isStageStatus("wat")).toBe(false)
    expect(isStageStatus(undefined)).toBe(false)
    expect(isStageStatus(1)).toBe(false)
  })
})
