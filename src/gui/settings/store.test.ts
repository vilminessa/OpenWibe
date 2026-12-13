/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { SettingsSchema } from "./store"

const decode = Schema.decodeUnknownSync(SettingsSchema)

describe("settings schema", () => {
  test("an empty value decodes: both fields are optional", () => {
    expect(decode({})).toEqual({})
  })

  test("the blur decodes as an optional boolean", () => {
    expect(decode({ blur: false })).toEqual({ blur: false })
    expect(decode({ blur: true })).toEqual({ blur: true })
  })

  test("locale and blur decode together", () => {
    expect(decode({ locale: "ru", blur: false })).toEqual({ locale: "ru", blur: false })
  })
})
