/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { en } from "./en"
import { ru } from "./ru"

describe("i18n", () => {
  test("Russian defines exactly the English keys", () => {
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort())
  })

  test("no message is empty", () => {
    for (const [key, message] of [...Object.entries(en), ...Object.entries(ru)]) {
      // The English duration separator is deliberately empty: "12s" has no space between number and unit.
      if (key === "duration.separator") continue
      expect(message.trim().length).toBeGreaterThan(0)
    }
  })
})
