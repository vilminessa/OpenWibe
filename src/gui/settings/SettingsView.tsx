import type { MountedSession, Persisted } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createSignal } from "solid-js"
import template from "../../../integrations/opencode/agents/vilminessa.md?raw"
import type { CopyLocale } from "../copy"
import { t } from "../copy"
import { errorMessage } from "../panel/rows"
import { AUTO_WIDGET_HEIGHT, DEFAULT_WIDGET_WIDTH } from "../widget/store"
import type { WidgetState } from "../widget/store"
import { AGENT_TARGET, agentInstallState, isVilminessaInstalled } from "./agent-install"
import type { SettingsState } from "./store"

/** A write of one text file under a project directory. */
type AgentWrite = (directory: string, text: string) => Promise<void>

/**
 * The widget's Settings view: the language of the plugin's own copy (following the app, or English/Russian), the
 * app's language for transparency, the card's background blur, the install of the Vilminessa agent, and a reset of
 * its saved place and size. The agent section works without a session: it is then disabled.
 */
export function SettingsView(props: {
  settings: Persisted<SettingsState, SettingsState>
  widget: Persisted<WidgetState, WidgetState>
  hostLocale: string
  session?: MountedSession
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

  // The agent file goes into the project root, the same root the roadmap lives under.
  const root = (): string | undefined => {
    const session = props.session
    if (session === undefined) return undefined
    const directory = session.project?.worktree ?? session.directory
    return directory === "" ? undefined : directory
  }

  // The current API is experimental.file.write; older clients only have the deprecated file.write alias.
  const fileWrite = (): AgentWrite | undefined => {
    const client = ctx.client
    const experimental = client.experimental?.file
    if (experimental !== undefined && typeof experimental.write === "function") {
      const write = experimental.write.bind(experimental)
      return (directory, text) =>
        write({
          location: { directory },
          path: AGENT_TARGET,
          payload: new TextEncoder().encode(text),
        }).then(() => undefined)
    }
    const file = client.file
    if (typeof file?.write === "function") {
      const write = file.write.bind(file)
      return (directory, text) =>
        write({
          location: { directory },
          path: AGENT_TARGET,
          payload: new TextEncoder().encode(text),
        }).then(() => undefined)
    }
    return undefined
  }
  const write = fileWrite()

  // The server lists the agents it read for a location; undefined before the first sync, so read it as empty.
  const agents = () => {
    const session = props.session
    const directory = root()
    if (session === undefined || directory === undefined) return []
    return session.server.data.location.agent.list({ directory }) ?? []
  }
  const installed = () => isVilminessaInstalled(agents())
  const installState = () =>
    agentInstallState({ hasSession: props.session !== undefined, canWrite: write !== undefined, installed: installed() })

  const [busy, setBusy] = createSignal(false)

  const buttonTitle = (): string | undefined => {
    if (props.session === undefined) return t("settings.agentNoSession")
    if (write === undefined) return t("roadmap.readOnly")
    return AGENT_TARGET
  }

  const install = async (): Promise<void> => {
    const session = props.session
    const directory = root()
    const save = write
    if (session === undefined || directory === undefined || save === undefined || busy()) return
    setBusy(true)
    try {
      await save(directory, template)
      // The agent list is cached per location: refresh it so the new file shows without a restart.
      await session.server.data.location.agent.sync({ directory })
      ctx.toast.show({ title: t("settings.agentDone"), description: AGENT_TARGET, variant: "success" })
    } catch (error) {
      ctx.toast.show({ title: t("settings.agentError"), description: errorMessage(error), variant: "error" })
    } finally {
      setBusy(false)
    }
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
        <span class="ow-settings-label">{t("settings.agent")}</span>
        <div class="ow-settings-agent">
          <span class="ow-settings-agent-status" data-installed={installed() ? "true" : "false"}>
            {props.session === undefined
              ? t("settings.agentNoSession")
              : installed()
                ? t("settings.agentInstalled")
                : t("settings.agentMissing")}
          </span>
          <button
            type="button"
            class="ow-settings-action"
            disabled={installState() === "unavailable" || installState() === "installed" || busy()}
            title={buttonTitle()}
            onClick={() => void install()}
          >
            {installState() === "reinstall" || installState() === "installed"
              ? t("settings.agentReinstall")
              : t("settings.agentInstall")}
          </button>
        </div>
        <span class="ow-settings-hint">{t("settings.agentHint")}</span>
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
