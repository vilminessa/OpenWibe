---
tags:
  - reference
  - api
  - gui
aliases:
  - Host API Cheatsheet
  - Шпаргалка GUI API
---

# Шпаргалка по `@opencode/plugin/gui` 2.5.1

Сводка API хоста, которое использует OpenWibe. Полные типы живут в пакете `@opencode/plugin/gui`; здесь только формы, подтверждённые кодом и документацией хоста, зафиксированной в vault.

## Пакет и части

| Часть | Экспорт | SDK |
| --- | --- | --- |
| Server | `.` или `./server` | `@opencode/plugin` |
| TUI | `./tui` | `@opencode/plugin/tui` |
| GUI | `./gui-experimental` | `@opencode/plugin/gui` |
| RPC | `./rpc` | контракт |

OpenWibe реализует только GUI-часть: `./gui-experimental` → `dist/gui-experimental.cjs` ([[Architecture/Plugin-Parts]]).

## `Plugin.define`

```ts
export default Plugin.define({ ...definition, setup, main })
```

Декларации: `os`, `stores`, `icons`, `i18n`, а также `setup` и/или `main`. OpenWibe объявляет `i18n: { en, ru }` и `stores: { widget }` (`src/gui/definition.ts`).

- `Plugin.Setup<typeof definition>` типизирует setup (`src/gui/window.tsx`).
- `Plugin.MainSetup` типизирует main (`src/gui/graph/main.ts`).
- `setup` синхронный, выполняется под Solid-владельцем в каждом окне.
- `main` может быть асинхронным, выполняется один раз как синглтон приложения.
- Если setup не объявлен, `Plugin.define` возвращает только декларации.

## Реестры

`ctx.add(registry, item)` добавляет контрибуцию и возвращает функцию отзыва. Item может быть функцией `() => item | undefined`: хост перезапускает её при изменении прочитанного, `undefined` временно убирает элемент.

| Реестр | Форма контрибуции | В OpenWibe |
| --- | --- | --- |
| `Command` | `{ id, title, run }` | `toggle-widget`, `open-panel` |
| `Panel` | `{ id, region, width, mobile, list, render }` | панель `wibe` с вкладками `agents`, `git`, `graph` |
| `Slot` | `{ at, order?, render(input) }` | `window.bottom` ×2, `session.header`, `session.panel.end` |
| `TitlebarItem` | `{ id, label, title, icon, pressed, run }` | пилюля `subagents` |
| `MenuItem` | `{ menu, id, title, icon, description?, opened, run }` | три лаунчера панели в меню «+» |
| `ComposerPill` | пилюля над композером | не используется |
| `Style` | строка CSS | стили счётчика, виджета, дерева, графа, бейджей |

Детали `Panel`: объект вкладки стабилен, `get title()` читает язык, `label(state)` получает `state.session`, `closable: "hover"`; `render(props)` получает `props.tab` и `props.session` реактивно.

## Слоты

| Слот | Вход | Использование |
| --- | --- | --- |
| `window.bottom` | `{}` | `registerWidget` (`order: 100`) и `registerTabBadges` (`order: 200`) |
| `session.header` | `{ screen, session, active }` | `SessionSubagentBadge` в заголовке таймлайна |
| `session.panel.end` | `{ screen, session }` | компактный бейдж в конце полосы вкладок панели |
| `session.location.menu` | `{ screen, session, shown }` | не используется |

Вход слота реактивен: `session` читают там, где рендерят. `active` у `session.header` равен `false`, пока кешированный таймлайн скрыт. `register-counter.tsx` дополнительно читает у входа `compact` (необязательный флаг компактного вида).

## Контракты

- `Contract.define` описывает API или Solid-компонент, который один плагин отдаёт другим в окне: `ctx.provide` публикует, `ctx.use` читает. OpenWibe собственных контрактов не объявляет.
- `Ipc.define` описывает типизированный мост между `main` и окном: методы с Effect `Schema` для входа и выхода, опциональные `state` и `events`.

```ts
const GitLog = Ipc.define({
  id: "openwibe.gitlog",
  methods: { log: { input: LogQuerySchema, output: LogPageSchema } },
})
```

- `main`: `ctx.provide(GitLog, { log(input, caller) { ... } })`; `caller.signal` — `AbortSignal` окна.
- Окно: `const git = ctx.main(GitLog)`, затем `git.log(input, { signal })`.
- Id токена должен быть id плагина или начинаться с него: `openwibe.gitlog` ([[Decisions/Main-Process-Git]]).

## `Store.global`

```ts
const widget = Store.global(WidgetSchema, { /* initial */ })
```

Одно значение на всё приложение; хост загружает его до `setup`, поэтому `ctx.stores.widget.value` не `undefined`.

- `Persisted<State, Value>`: `.value`, `.update((draft) => ...)`, `.set(next)`.
- `Mutable<State>` — тип draft в `update`.
- Значение общее для всех окон и переживает перезапуск ([[Decisions/Global-Widget-Store]]).

## `usePanel` и `useOptionalPanel`

- `usePanel()` возвращает `PanelFrame` текущего рендера панели и **бросает исключение** вне панели.
- `PanelFrame`: `visible()`, `present()`, `placement()` (`"side"` или `"mobile"`), `reserve()`, `animate()`, `open()`, `sidebar`.
- `useOptionalPanel()` (`src/gui/panel/use-panel.ts`) ловит исключение и возвращает `undefined`; так `GitView` и `AgentsView` работают и в виджете.

## `createKeyed` и `createLatest`

```ts
createKeyed(source, fn, { otherwise?, equals? })
const latest = createLatest(source, (value, signal) => promise)
```

- `createKeyed` запускает `fn` в свежем владельце для каждого ключа; при смене ключа прошлый запуск уничтожается вместе со всем зарегистрированным внутри.
- `createLatest` перезапрашивает данные при смене source, отменяет устаревшие запросы и отдаёт `latest`, `loading`, `error`, не подвешивая рендер.

Обе функции предпочтительнее ручных `createEffect` + `createSignal` ([[Engineering/Reactivity-Patterns]]).

## Тексты и локаль

```ts
ctx.t("panel.agents")
ctx.plural("subagents.running", count)
```

- `ctx.t(key)` берёт строку из объявленного `i18n`.
- `ctx.plural(key, count)` выбирает `.one` или `.other`; в строке есть `{{count}}`.
- `ctx.locale.locale()` возвращает текущую локаль для `Intl`.

## Прочее из `ctx`

- `ctx.id` — id плагина (`openwibe`).
- `ctx.sessions.current()` — текущая `MountedSession` или `undefined`.
- `ctx.servers.get(id)` — `ServerRef` по id сервера.
- `ctx.tabs.list()` / `ctx.tabs.open({ server, id }, { focus: true })`.
- `ctx.client` — HTTP-клиент сервера ([[Reference/Client-Methods]]).
- `ctx.ui.Icon`, `ctx.ui.IconButton` и другие компоненты хоста.
- `ctx.layout.open(key, session)`, `ctx.layout.state(key, session)`.
- `usePlugin<typeof definition>()` внутри компонента возвращает тот же `ctx`, что получил `setup`.

## Ограничения частей пакета

- GUI API экспериментальный и может меняться между релизами OpenCode.
- Окно получает Solid 1.x от хоста; в main-процессе Solid — инертная заглушка.
- `effect` — peer dependency, его предоставляет хост.
- GUI-плагины Desktop читает только из глобального `opencode.json(c)`.
- Импортировать можно только модули, которые приложение предоставляет плагину (`solid-js`, `solid-js/store`, `solid-js/web`, `@opencode/plugin/gui`, `effect`, `@opencode/client`, `@opencode/client/solid` и др.); прочие подпути ломают сборку.
- В этом пакете нет server-, TUI- и RPC-частей.

См. также [[Architecture/GUI-Runtime]], [[Architecture/Plugin-Parts]], [[Reference/Data-and-Events]], [[Reference/Client-Methods]], [[Reference/Glossary]], [[Reference/Limitations]].
