import type { Persisted } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import type { CopyLocale } from "../copy"
import { t } from "../copy"
import { AUTO_WIDGET_HEIGHT, DEFAULT_WIDGET_WIDTH } from "../widget/store"
import type { WidgetState } from "../widget/store"
import type { SettingsState } from "./store"

/**
 * The widget's Settings view: the language of the plugin's own copy (following the app, or English/Russian), the
 * app's language for transparency, the card's background blur, and a reset of its saved place and size.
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
  // An absent value is the default: the blur is on unless it was explicitly turned off.
  const blurred = () => props.settings.value.blur !== false
  const setBlur = (enabled: boolean): void => {
    props.settings.update((draft) => {
      draft.blur = enabled
    })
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
      <header class="ow-settings-head">
        <h2 class="ow-settings-title">{t("settings.title")}</h2>
        <p class="ow-settings-description">{t("settings.description")}</p>
      </header>
      <section class="ow-settings-section">
        <span class="ow-settings-label">{t("settings.language")}</span>
        <div class="ow-settings-choices" role="group" aria-label={t("settings.language")}>
          <button
            type="button"
            class="ow-settings-choice"
            data-active={chosen() === undefined ? "true" : "false"}
            onClick={() => choose(undefined)}
          >
            {t("settings.system")}
          </button>
          <button
            type="button"
            class="ow-settings-choice"
            data-active={chosen() === "en" ? "true" : "false"}
            onClick={() => choose("en")}
          >
            English
          </button>
          <button
            type="button"
            class="ow-settings-choice"
            data-active={chosen() === "ru" ? "true" : "false"}
            onClick={() => choose("ru")}
          >
            Русский
          </button>
        </div>
        <span class="ow-settings-hint">{t("settings.hostLocale", { locale: props.hostLocale })}</span>
      </section>
      <section class="ow-settings-section">
        <ctx.ui.Switch
          label={t("settings.blur")}
          description={t("settings.blurHint")}
          checked={blurred()}
          onChange={setBlur}
        />
      </section>
      <section class="ow-settings-section">
        <button type="button" class="ow-settings-action" onClick={resetLayout}>
          {t("settings.reset")}
        </button>
        <span class="ow-settings-hint">{t("settings.resetHint")}</span>
      </section>
    </div>
  )
}
