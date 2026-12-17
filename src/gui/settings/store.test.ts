/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import {
  GIT_REFRESH_DEFAULT_MS,
  gitAutoRefreshEnabled,
  gitRefreshInterval,
  SettingsSchema,
} from "./store"

const decode = Schema.decodeUnknownSync(SettingsSchema)

describe("settings schema", () => {
  test("an empty value decodes: every field is optional", () => {
    expect(decode({})).toEqual({})
  })

  test("the blur decodes as an optional boolean", () => {
    expect(decode({ blur: false })).toEqual({ blur: false })
    expect(decode({ blur: true })).toEqual({ blur: true })
  })

  test("locale and blur decode together", () => {
    expect(decode({ locale: "ru", blur: false })).toEqual({ locale: "ru", blur: false })
  })

  test("a value saved before the git fields existed still decodes", () => {
    expect(decode({ locale: "en", blur: true })).toEqual({ locale: "en", blur: true })
  })

  test("the leaders setting decodes, and a value saved before it existed still parses", () => {
    expect(decode({ leaders: false })).toEqual({ leaders: false })
    expect(decode({ leaders: true })).toEqual({ leaders: true })
    expect(decode({ locale: "ru", blur: true, gitRefreshMs: 5000 })).toEqual({
      locale: "ru",
      blur: true,
      gitRefreshMs: 5000,
    })
  })

  test("the hideZero setting decodes, and a value saved before it existed still parses", () => {
    expect(decode({ hideZero: false })).toEqual({ hideZero: false })
    expect(decode({ hideZero: true })).toEqual({ hideZero: true })
    expect(decode({ locale: "ru", leaders: false })).toEqual({ locale: "ru", leaders: false })
  })

  test("the git refresh fields decode", () => {
    expect(decode({ gitAutoRefresh: false })).toEqual({ gitAutoRefresh: false })
    expect(decode({ gitRefreshMs: 5000 })).toEqual({ gitRefreshMs: 5000 })
    expect(decode({ gitAutoRefresh: true, gitRefreshMs: 10000 })).toEqual({
      gitAutoRefresh: true,
      gitRefreshMs: 10000,
    })
  })
})

describe("gitAutoRefreshEnabled", () => {
  test("an absent value is on", () => {
    expect(gitAutoRefreshEnabled(undefined)).toBe(true)
  })

  test("true is on and false is off", () => {
    expect(gitAutoRefreshEnabled(true)).toBe(true)
    expect(gitAutoRefreshEnabled(false)).toBe(false)
  })
})

describe("gitRefreshInterval", () => {
  test("an absent value is the default", () => {
    expect(gitRefreshInterval(undefined)).toBe(GIT_REFRESH_DEFAULT_MS)
  })

  test("a value in range is rounded to a whole second", () => {
    expect(gitRefreshInterval(1000)).toBe(1000)
    expect(gitRefreshInterval(1500)).toBe(2000)
    expect(gitRefreshInterval(1234)).toBe(1000)
    expect(gitRefreshInterval(60000)).toBe(60000)
  })

  test("an out-of-range value falls back to the default", () => {
    expect(gitRefreshInterval(500)).toBe(GIT_REFRESH_DEFAULT_MS)
    expect(gitRefreshInterval(999999)).toBe(GIT_REFRESH_DEFAULT_MS)
  })

  test("a non-finite value falls back to the default", () => {
    expect(gitRefreshInterval(NaN)).toBe(GIT_REFRESH_DEFAULT_MS)
    expect(gitRefreshInterval(Number.POSITIVE_INFINITY)).toBe(GIT_REFRESH_DEFAULT_MS)
  })
})
