/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { RoadmapFile } from "./model"
import { emptyRoadmap } from "./model"
import { canWriteRoadmap, decodeRoadmap, roadmapEvent, ROADMAP_MAX_BYTES, ROADMAP_PATH } from "./source"

const ROOT = "C:/proj"

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

describe("ROADMAP_PATH", () => {
  test("is the local roadmap file under the project root", () => {
    expect(ROADMAP_PATH).toBe(".openwibe/roadmap.json")
  })
})

describe("decodeRoadmap", () => {
  test("decodes UTF-8", () => {
    expect(decodeRoadmap(encode("план"))).toBe("план")
  })

  test("drops a leading BOM", () => {
    expect(decodeRoadmap(encode("\uFEFF{\"version\":1}"))).toBe('{"version":1}')
  })

  test("keeps text without a BOM unchanged", () => {
    expect(decodeRoadmap(encode("plain"))).toBe("plain")
  })

  test("is empty for no bytes", () => {
    expect(decodeRoadmap(new Uint8Array())).toBe("")
  })
})

describe("roadmapEvent", () => {
  test("matches the roadmap by an absolute path", () => {
    expect(roadmapEvent(ROOT, "C:/proj/.openwibe/roadmap.json")).toBe(true)
  })

  test("matches the roadmap by a relative path", () => {
    expect(roadmapEvent(ROOT, ".openwibe/roadmap.json")).toBe(true)
    expect(roadmapEvent(ROOT, ".openwibe\\roadmap.json")).toBe(true)
    expect(roadmapEvent(ROOT, "./.openwibe/roadmap.json")).toBe(true)
  })

  test("matches regardless of case, separators and a trailing root slash", () => {
    expect(roadmapEvent("C:\\Proj\\", "c:/proj/.OPENWIBE/ROADMAP.JSON")).toBe(true)
  })

  test("resolves dot segments", () => {
    expect(roadmapEvent(ROOT, "src/../.openwibe/roadmap.json")).toBe(true)
  })

  test("rejects a roadmap in a subdirectory", () => {
    expect(roadmapEvent(ROOT, "C:/proj/sub/.openwibe/roadmap.json")).toBe(false)
    expect(roadmapEvent(ROOT, "sub/.openwibe/roadmap.json")).toBe(false)
  })

  test("rejects another file of the same directory", () => {
    expect(roadmapEvent(ROOT, ".openwibe/other.json")).toBe(false)
    expect(roadmapEvent(ROOT, ".openwibe/roadmap.json.bak")).toBe(false)
  })

  test("rejects another project's roadmap", () => {
    expect(roadmapEvent(ROOT, "D:/other/.openwibe/roadmap.json")).toBe(false)
    expect(roadmapEvent(ROOT, "C:/proj2/.openwibe/roadmap.json")).toBe(false)
  })

  test("rejects a missing file and an empty root", () => {
    expect(roadmapEvent(ROOT, undefined)).toBe(false)
    expect(roadmapEvent(ROOT, "")).toBe(false)
    expect(roadmapEvent("", ".openwibe/roadmap.json")).toBe(false)
  })
})

describe("canWriteRoadmap", () => {
  test("accepts a valid roadmap", () => {
    expect(canWriteRoadmap(emptyRoadmap())).toEqual({ ok: true })
    const roadmap: RoadmapFile = {
      version: 1,
      stages: [
        { id: "a", title: "A", status: "in_progress", order: 0, updatedAt: "t", dependsOn: ["b"] },
        { id: "b", title: "B", status: "done", order: 1, updatedAt: "t" },
      ],
    }
    expect(canWriteRoadmap(roadmap)).toEqual({ ok: true })
  })

  test("rejects a roadmap of another version", () => {
    const broken = { version: 2, stages: [] } as unknown as RoadmapFile
    const result = canWriteRoadmap(broken)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain("version")
  })

  test("rejects duplicate stage ids", () => {
    const broken: RoadmapFile = {
      version: 1,
      stages: [
        { id: "a", title: "A", status: "planned", order: 0, updatedAt: "t" },
        { id: "a", title: "B", status: "planned", order: 1, updatedAt: "t" },
      ],
    }
    const result = canWriteRoadmap(broken)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain("duplicate")
  })

  test("rejects a roadmap over the size limit", () => {
    const roadmap: RoadmapFile = {
      version: 1,
      stages: [{ id: "a", title: "A", status: "planned", order: 0, updatedAt: "t", notes: "x".repeat(ROADMAP_MAX_BYTES) }],
    }
    const result = canWriteRoadmap(roadmap)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain("too large")
  })
})
