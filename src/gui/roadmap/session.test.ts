/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { Context } from "@opencode/plugin/gui"
import type { RoadmapFile } from "./model"
import { emptyRoadmap } from "./model"
import { canWriteRoadmapFile, isMissingFileError, writeRoadmap } from "./session"
import { ROADMAP_PATH } from "./source"

describe("isMissingFileError", () => {
  test("recognizes the server's tagged error", () => {
    expect(isMissingFileError({ _tag: "FileNotFoundError", path: ROADMAP_PATH, message: "gone" })).toBe(true)
  })

  test("recognizes a 404 in the message or detail", () => {
    expect(isMissingFileError(new Error("Unexpected status 404"))).toBe(true)
    expect(isMissingFileError({ message: "failed", detail: "HTTP 404" })).toBe(true)
  })

  test("recognizes a runtime's ENOENT text", () => {
    expect(isMissingFileError(new Error("ENOENT: no such file or directory"))).toBe(true)
    expect(isMissingFileError("file not found: .openwibe/roadmap.json")).toBe(true)
  })

  test("does not treat another failure as a missing file", () => {
    expect(isMissingFileError(new Error("connection refused"))).toBe(false)
    expect(isMissingFileError({ _tag: "LocationNotFoundError", message: "location not found" })).toBe(false)
    expect(isMissingFileError(undefined)).toBe(false)
    expect(isMissingFileError(42)).toBe(false)
  })
})

describe("roadmap file writes", () => {
  interface Written {
    path: string
    directory: string | undefined
    text: string
  }

  function fakeContext(write: ((input: { location?: { directory?: string }; path: string; payload: Uint8Array }) => Promise<unknown>) | undefined): Context {
    const client = { experimental: { file: { write } }, file: {} }
    return { client } as unknown as Context
  }

  test("writes the serialized roadmap through the experimental API", async () => {
    const written: Written[] = []
    const ctx = fakeContext(async (input) => {
      written.push({
        path: input.path,
        directory: input.location?.directory,
        text: new TextDecoder().decode(input.payload),
      })
    })
    expect(canWriteRoadmapFile(ctx)).toBe(true)
    await writeRoadmap(ctx, "C:/proj", emptyRoadmap("Plan"))
    expect(written).toHaveLength(1)
    expect(written[0]?.path).toBe(ROADMAP_PATH)
    expect(written[0]?.directory).toBe("C:/proj")
    expect(JSON.parse(written[0]?.text ?? "")).toMatchObject({ version: 1, title: "Plan", stages: [] })
  })

  test("falls back to the deprecated alias", async () => {
    const written: string[] = []
    const client = {
      experimental: { file: {} },
      file: {
        write: async (input: { payload: Uint8Array }) => {
          written.push(new TextDecoder().decode(input.payload))
        },
      },
    }
    const ctx = { client } as unknown as Context
    expect(canWriteRoadmapFile(ctx)).toBe(true)
    await writeRoadmap(ctx, "C:/proj", emptyRoadmap())
    expect(written).toHaveLength(1)
  })

  test("reports no write when the client has none", () => {
    expect(canWriteRoadmapFile(fakeContext(undefined))).toBe(false)
  })

  test("rejects a roadmap that cannot be written", async () => {
    let calls = 0
    const ctx = fakeContext(async () => {
      calls += 1
    })
    const broken = { version: 2, stages: [] } as unknown as RoadmapFile
    await expect(writeRoadmap(ctx, "C:/proj", broken)).rejects.toThrow()
    expect(calls).toBe(0)
  })

  test("rejects without a file write", async () => {
    await expect(writeRoadmap(fakeContext(undefined), "C:/proj", emptyRoadmap())).rejects.toThrow("cannot write")
  })
})
