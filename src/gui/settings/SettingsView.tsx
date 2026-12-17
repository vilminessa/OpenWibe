import type { Persisted } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { Show } from "solid-js"
import pkg from "../../../package.json"
import { Leader } from "../components/Leader"
import type { CopyLocale } from "../copy"
import { t } from "../copy"
import { AUTO_WIDGET_HEIGHT, DEFAULT_WIDGET_WIDTH } from "../widget/store"
import type { WidgetState } from "../widget/store"
import type { SettingsState } from "./store"
import { GIT_REFRESH_PRESETS, gitAutoRefreshEnabled, gitRefreshInterval } from "./store"

/**
 * One setting: its text on one side and its control on the other. A `compact` row (a switch or a select) moves the
 * control beside the text as soon as the section is wide enough; a `full` row (a button) waits for more room. The
 * CSS decides that from the section's own width, so the row only names what it holds.
 */
function SettingRow(props: {
  title: string
  description?: string
  status?: string
  control: "compact" | "full"
  kind: "select" | "switch" | "button"
  children: JSX.Element
}): JSX.Element {
  return (
    <div class="ow-settings-row" data-control={props.control}>
      <div class="ow-settings-row-text">
        <span class="ow-settings-row-title">{props.title}</span>
        <Show when={props.description !== undefined}>
          <span class="ow-settings-row-description">{props.description}</span>
        </Show>
        <Show when={props.status !== undefined}>
          <span class="ow-settings-status">{props.status}</span>
        </Show>
      </div>
      <div class="ow-settings-control" data-kind={props.kind}>
        {props.children}
      </div>
    </div>
  )
}

/**
 * The widget's Settings view: the language of the plugin's own copy (following the app, or English/Russian), the
 * app's language for transparency, the card's background blur, the git tree's auto-refresh and interval, a reset of
 * its saved place and size, and a collapsed note about the plugin. The sections form a grid that follows the card's
 * width from one to two columns; each row inside a section follows its section's width.
 */
export function SettingsView(props: {
  settings: Persisted<SettingsState, SettingsState>
  widget: Persisted<WidgetState, WidgetState>
  hostLocale: string
}): JSX.Element {
  const ctx = usePlugin()
  const chosen = () => props.settings.value.locale
  const choose = (locale: CopyLocale | undefined): void => {
    props.settings.update((draft) => {
      draft.locale = locale
    })
  }
  // The select's value: the saved choice, or "system" for following the app's language.
  const language = (): string => chosen() ?? "system"
  const chooseLanguage = (value: string): void => {
    choose(value === "en" || value === "ru" ? value : undefined)
  }
  // An absent value is the default: the blur is on unless it was explicitly turned off.
  const blurred = () => props.settings.value.blur !== false
  const setBlur = (enabled: boolean): void => {
    props.settings.update((draft) => {
      draft.blur = enabled
    })
  }
  // An absent value is the default: the leader lines are on unless they were explicitly turned off.
  const leaders = () => props.settings.value.leaders !== false
  const setLeaders = (enabled: boolean): void => {
    props.settings.update((draft) => {
      draft.leaders = enabled
    })
  }
  // An absent value is the default: zero-valued indicators are hidden unless they were explicitly asked for.
  const hideZero = () => props.settings.value.hideZero !== false
  const setHideZero = (enabled: boolean): void => {
    props.settings.update((draft) => {
      draft.hideZero = enabled
    })
  }
  const gitAutoRefresh = () => gitAutoRefreshEnabled(props.settings.value.gitAutoRefresh)
  const setGitAutoRefresh = (enabled: boolean): void => {
    props.settings.update((draft) => {
      draft.gitAutoRefresh = enabled
    })
  }
  const gitRefreshMs = () => gitRefreshInterval(props.settings.value.gitRefreshMs)
  const setGitRefreshMs = (ms: number): void => {
    props.settings.update((draft) => {
      draft.gitRefreshMs = ms
    })
  }
  // The presets, plus the saved interval when it is not one of them, so the select never shows a value it lacks.
  const refreshOptions = (): { value: string; label: string }[] => {
    const values = [...new Set<number>([...GIT_REFRESH_PRESETS, gitRefreshMs()])].sort((a, b) => a - b)
    return values.map((ms) => ({ value: String(ms), label: `${ms / 1000}${t("duration.s")}` }))
  }
  const resetLayout = (): void => {
    props.widget.update((draft) => {
      draft.x = 0
      draft.y = 0
      draft.placed = false
      draft.width = DEFAULT_WIDGET_WIDTH
      draft.height = AUTO_WIDGET_HEIGHT
      draft.snap = undefined
      draft.collapsed = false
    })
  }

  return (
    <div class="ow-settings">
      <div class="ow-settings-grid">
        <header class="ow-settings-head">
          <h2 class="ow-settings-title">{t("settings.title")}</h2>
          <p class="ow-settings-description">{t("settings.description")}</p>
        </header>
        <section class="ow-settings-section">
          <h3 class="ow-settings-section-title">{t("settings.section.language")}</h3>
          <SettingRow title={t("settings.language")} control="compact" kind="select">
            <ctx.ui.Select
              label={t("settings.language")}
              value={language()}
              options={[
                { value: "system", label: t("settings.system") },
                { value: "en", label: "English" },
                { value: "ru", label: "Русский" },
              ]}
              onChange={chooseLanguage}
            />
          </SettingRow>
          <span class="ow-settings-hint">{t("settings.hostLocale", { locale: props.hostLocale })}</span>
        </section>
        <section class="ow-settings-section">
          <h3 class="ow-settings-section-title">{t("settings.section.appearance")}</h3>
          <SettingRow
            title={t("settings.blur")}
            description={t("settings.blurHint")}
            control="compact"
            kind="switch"
          >
            <ctx.ui.Switch label={t("settings.blur")} hideLabel checked={blurred()} onChange={setBlur} />
          </SettingRow>
          <SettingRow
            title={t("settings.leaders")}
            description={t("settings.leadersHint")}
            control="compact"
            kind="switch"
          >
            <ctx.ui.Switch label={t("settings.leaders")} hideLabel checked={leaders()} onChange={setLeaders} />
          </SettingRow>
          <span class="ow-settings-preview" aria-hidden="true">
            <span class="ow-settings-preview-name">example.ts</span>
            <Leader />
            <span class="ow-settings-preview-value">+3 −1</span>
          </span>
          <SettingRow
            title={t("settings.hideZero")}
            description={t("settings.hideZeroHint")}
            control="compact"
            kind="switch"
          >
            <ctx.ui.Switch label={t("settings.hideZero")} hideLabel checked={hideZero()} onChange={setHideZero} />
          </SettingRow>
        </section>
        <section class="ow-settings-section" data-span="full">
          <h3 class="ow-settings-section-title">{t("settings.section.git")}</h3>
          <SettingRow
            title={t("settings.gitRefresh")}
            description={t("settings.gitRefreshHint")}
            control="compact"
            kind="switch"
          >
            <ctx.ui.Switch
              label={t("settings.gitRefresh")}
              hideLabel
              checked={gitAutoRefresh()}
              onChange={setGitAutoRefresh}
            />
          </SettingRow>
          <SettingRow
            title={t("settings.gitRefreshInterval")}
            status={gitAutoRefresh() ? undefined : t("settings.gitRefreshOff")}
            control="compact"
            kind="select"
          >
            <ctx.ui.Select
              label={t("settings.gitRefreshInterval")}
              value={String(gitRefreshMs())}
              options={refreshOptions()}
              disabled={!gitAutoRefresh()}
              onChange={(value) => setGitRefreshMs(Number(value))}
            />
          </SettingRow>
        </section>
        <section class="ow-settings-section" data-span="full">
          <h3 class="ow-settings-section-title">{t("settings.section.widget")}</h3>
          <SettingRow
            title={t("settings.reset")}
            description={t("settings.resetHint")}
            control="full"
            kind="button"
          >
            <ctx.ui.Button icon="reset" onClick={resetLayout}>
              {t("settings.reset")}
            </ctx.ui.Button>
          </SettingRow>
        </section>
        <section class="ow-settings-section" data-span="full">
          <details class="ow-settings-details">
            <summary class="ow-settings-section-title">{t("settings.section.about")}</summary>
            <div class="ow-settings-about">
              <span>{t("settings.about.version", { version: pkg.version })}</span>
              <span>{t("settings.about.license", { license: pkg.license })}</span>
            </div>
          </details>
        </section>
      </div>
    </div>
  )
}
