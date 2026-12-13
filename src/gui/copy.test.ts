/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { pluralForm, resolveLocale, translate } from "./copy"

describe("resolveLocale", () => {
  test("a Russian host locale means Russian", () => {
    expect(resolveLocale("ru-RU", undefined)).toBe("ru")
    expect(resolveLocale("RU", undefined)).toBe("ru")
  })

  test("any other host locale means English", () => {
    expect(resolveLocale("en-US", undefined)).toBe("en")
    expect(resolveLocale("de-DE", undefined)).toBe("en")
    expect(resolveLocale("", undefined)).toBe("en")
  })

  test("the saved choice wins over the host locale", () => {
    expect(resolveLocale("ru-RU", "en")).toBe("en")
    expect(resolveLocale("en-US", "ru")).toBe("ru")
  })
})

describe("pluralForm", () => {
  test("English: one only for 1", () => {
    expect(pluralForm("en", 1)).toBe("one")
    expect(pluralForm("en", 2)).toBe("other")
    expect(pluralForm("en", 5)).toBe("other")
    expect(pluralForm("en", 11)).toBe("other")
    expect(pluralForm("en", 21)).toBe("other")
  })

  test("Russian: one for 1, 21, 101, but not 11", () => {
    expect(pluralForm("ru", 1)).toBe("one")
    expect(pluralForm("ru", 2)).toBe("other")
    expect(pluralForm("ru", 5)).toBe("other")
    expect(pluralForm("ru", 11)).toBe("other")
    expect(pluralForm("ru", 21)).toBe("one")
    expect(pluralForm("ru", 111)).toBe("other")
  })
})

describe("translate", () => {
  test("substitutes the message parameters", () => {
    expect(translate("en", "subagents.running.other", { count: 3 })).toBe("3 subagents running")
    expect(translate("ru", "subagents.running.one", { count: 1 })).toBe("Работает 1 субагент")
    expect(translate("en", "settings.hostLocale", { locale: "ru-RU" })).toBe("App language: ru-RU")
  })

  test("leaves a placeholder without a value as written", () => {
    expect(translate("en", "subagents.running.one")).toBe("{{count}} subagent running")
  })

  test("a missing key falls back to the fallback, then to the key", () => {
    expect(translate("en", "missing.key", undefined, (key) => `fallback:${key}`)).toBe("fallback:missing.key")
    expect(translate("en", "missing.key")).toBe("missing.key")
  })

  test("plural keys resolve one form at a time", () => {
    expect(translate("en", "subagents.running.one", { count: 1 })).toBe("1 subagent running")
    expect(translate("en", "subagents.running.other", { count: 2 })).toBe("2 subagents running")
    expect(translate("ru", "subagents.running.other", { count: 5 })).toBe("Субагентов работает: 5")
  })
})
