/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { en } from "./en"
import { ru } from "./ru"

describe("i18n", () => {
  test("Russian defines exactly the English keys", () => {
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort())
  })

  test("no message is empty", () => {
    for (const message of [...Object.values(en), ...Object.values(ru)]) {
      expect(message.trim().length).toBeGreaterThan(0)
    }
  })
})
