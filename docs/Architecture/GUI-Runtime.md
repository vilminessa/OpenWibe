---
tags:
  - architecture
  - gui
  - solid
aliases:
  - GUI-рантайм
  - Solid
---

# GUI-рантайм

GUI-часть OpenWibe выполняется в двух процессах OpenCode Desktop. Один и тот же файл `./gui-experimental` (`src/gui.tsx`) оценивается и в окне, и в main-процессе: окно запускает `setup`, main-процесс — `main`.

```ts
// src/gui.tsx
export default Plugin.define({ ...definition, setup, main })
```

## Plugin.define и типы

`Plugin.define` объявляет системы (`os`), хранилища (`stores`), иконки (`icons`), тексты (`i18n`), а также `setup` и/или `main`.

- `src/gui/definition.ts` объявляет `i18n: { en, ru }` и `stores: { widget }` и возвращает декларации.
- `src/gui/window.tsx` типизирует setup как `Plugin.Setup<typeof definition>`.
- `src/gui/graph/main.ts` типизирует main как `Plugin.MainSetup`.
- `src/gui.tsx` собирает декларации и оба setup в `Plugin.define`.

`setup` синхронный и выполняется под Solid-владельцем в каждом окне. `main` может быть асинхронным и выполняется один раз как синглтон приложения. Если setup не объявлен, `Plugin.define` возвращает только декларации, и другие файлы типизируются от них.

## Solid 1.x

Хост предоставляет `solid-js` окну; в main-процессе это инертная заглушка. `CHANGELOG.md` фиксирует, что GUI рассчитан на Solid 1.x рантайм хоста:

- `createStore` берётся из `solid-js/store` (`GitTree.tsx`, `AgentsView.tsx`); глобальное состояние виджета объявлено через `Store.global`.
- Эффекты одноаргументные: `createEffect(() => { ... })`, без массива зависимостей. Зависимости Solid отслеживает автоматически по чтениям сигналов. Для явного списка используется `on(...)` (`GraphView.tsx`).
- `Index` применяется к строкам, где важна позиция, а не идентичность объекта (`GitTree.tsx`, `GraphView.tsx`). `For` используется там, где ключом служит само значение (список проектов в `AgentsView.tsx`).
- Обычный набор примитивов: `createSignal`, `createMemo`, `Show`, `Switch`/`Match`, `on`, `onMount`, `onCleanup`.

JSX компилируется `vite-plugin-solid`; в `tsconfig.json` задано `"jsx": "preserve"` и `"jsxImportSource": "solid-js"`.

## Слоты

`Slot` рендерит UI в один из слотов окна. В OpenWibe используются три из четырёх:

| Слот | Вход | Использование в OpenWibe |
| --- | --- | --- |
| `window.bottom` | `{}` | `registerWidget` (`order: 100`) рендерит `WibeWidget`; `registerTabBadges` (`order: 200`) монтирует невидимый инжектор бейджей |
| `session.header` | `{ screen, session, active }` | `SessionSubagentBadge` в заголовке таймлайна |
| `session.panel.end` | `{ screen, session }` | компактный `SessionSubagentBadge` в конце полосы вкладок боковой панели |
| `session.location.menu` | `{ screen, session, shown }` | не используется OpenWibe |

Вход слота реактивен: `session` читают там, где рендерят, а не копируют в начале. `active` у `session.header` равен `false`, пока кешированный таймлайн скрыт. Для `session.location.menu` документация хоста советует подписываться на данные только при `shown === true`.

## Реестры

`ctx.add(registry, item)` добавляет контрибуцию. Если item зависит от реактивного состояния, передаётся функция `() => item | undefined`: хост перезапускает её при изменении прочитанного, а `undefined` временно убирает элемент. `ctx.add` возвращает функцию досрочного отзыва.

| Реестр | Назначение | В OpenWibe |
| --- | --- | --- |
| `Command` | действие в палитре команд, Settings → Shortcuts и опционально в `/`-меню композера | `open-panel` открывает вкладку Agents; `toggle-widget` переключает виджет |
| `Panel` | вкладки в боковой области сессии (`region: "side"`) | панель `wibe` (`width: 380`) с вкладками `agents`, `git`, `graph` и mobile-вью |
| `Slot` | UI в слот окна | см. таблицу выше |
| `TitlebarItem` | пилюля в titlebar или футере вкладок | пилюля `subagents`: счётчик, `pressed` = открыт виджет, `run` переключает виджет |
| `MenuItem` | пункт меню `session.panel`, `server.add` или `server.row` | три лаунчера панели в меню «+» (`agents`, `git`, `graph`) |
| `ComposerPill` | пилюля над композером сессии | не используется OpenWibe |
| `Style` | строка CSS, пока контрибуция активна | стили счётчика, виджета, дерева, графа и бейджей вкладок |

Детали по отдельным реестрам:

- **`Panel`.** Объект вкладки должен быть стабильным: `list` возвращает те же объекты, пока вкладка не изменилась, а подписи читаются геттерами (`get title()`), чтобы следовать за языком. В OpenWibe `render` выбирает вью по `props.tab.id`, а на узком экране `MobilePanel` показывает локальный переключатель между тремя вкладками. `props.session` и `props.tab` читаются реактивно: панель не перемонтируется при смене сессии.
- **`TitlebarItem`.** В OpenWibe возвращает `undefined`, когда текущей сессии нет. Label — число, `title` — плюрализованная подпись, `icon: "fork"`.
- **`MenuItem`.** `opened` вычисляется через `ctx.layout.state(`${ctx.id}:${tab}`, session) !== "closed"`, а `run` открывает вкладку `ctx.layout.open(...)`. У пункта Agents `description` показывает общее число, если оно больше нуля.

## Контракты и Ipc

- `Contract.define` описывает API или Solid-компонент, который один плагин отдаёт другим плагинам в окне: `ctx.provide` публикует, `ctx.use` следует. OpenWibe собственных контрактов не объявляет.
- `Ipc.define` описывает типизированный мост между `main` и окном: методы с Effect `Schema` для входа и выхода, опциональные `state` и `events`. `main` реализует его через `ctx.provide`, окно вызывает через `ctx.main`.
- Id токена должен быть id плагина или начинаться с него: у OpenWibe это `openwibe.gitlog`.

```ts
// src/gui/graph/contract.ts
export const GitLog = Ipc.define({
  id: "openwibe.gitlog",
  methods: {
    log: { input: LogQuerySchema, output: LogPageSchema },
  },
})
```

`src/gui/graph/main.ts` предоставляет реализацию: git запускается с массивом аргументов, без shell; чтение истории ограничено 10 с, `git fetch` по кнопке Fetch — 15 с, потоковое перечисление remote-коммитов для push-состояния — 3 с. `GraphView` получает клиент `ctx.main(GitLog)`, грузит историю страницами по 100 коммитов и запрашивает push-вид: выбранный remote, только локальные коммиты или fetch.

## Store.global

`Store.global(schema, initial)` объявляет одно значение на всё приложение. Хост загружает его до запуска `setup`, поэтому `ctx.stores.widget.value` никогда не `undefined`. В `src/gui/widget/store.ts` схема описывает `x`, `y`, `placed`, `open`, `collapsed`, `tab` (`"git" | "agents" | "graph"`) и опциональные `width`, `height`, `snap` (`"left" | "right"`). Значение меняют через `update((draft) => ...)` или `set(next)`; оно общее для всех окон и переживает перезапуск приложения.

## usePanel и useOptionalPanel

`usePanel()` возвращает `PanelFrame` текущего рендера панели и **бросает исключение** вне панели. `PanelFrame` включает `visible()`, `present()`, `placement()` (`"side"` или `"mobile"`), `reserve()`, `animate()`, `open()` и `sidebar`.

В `src/gui/panel/use-panel.ts` обёртка `useOptionalPanel()` ловит это исключение и возвращает `undefined`. Благодаря ей `GitView` и `AgentsView` работают и в виджете: `panel?.visible() ?? true` считает их видимыми, когда панели вокруг нет.

## createKeyed и createLatest

- `createKeyed(source, fn, { otherwise?, equals? })` запускает `fn` в свежем владельце для каждого ключа. Всё зарегистрированное внутри заканчивается вместе с этим запуском. OpenWibe использует его для ленивого листинга директорий (`GitTree.tsx`), VCS-синхронизации (`AgentsView.tsx`) и синхронизации списка worktree (`use-worktrees.ts`).
- `createLatest(source, fetch)` перезапрашивает данные при смене source, отменяет устаревшие запросы и не подвешивает рендер. Возвращает `latest`, `loading`, `error`. OpenWibe использует его для `vcs.status` и diff (`GitView.tsx`) и для списка worktree (`use-worktrees.ts`).

Обе функции предпочтительнее ручных `createEffect`/`createComputed`: они следуют времени жизни плагина и рестартам зависимостей.

## Прочее

- `usePlugin<typeof definition>()` внутри компонента возвращает тот же `ctx`, что получил `setup`.
- Тексты: `ctx.t(key)` и `ctx.plural(key, count)` из объявленного `i18n`.
- Компоненты хоста: `ctx.ui.IconButton` и другие (`ctx.ui`) рендерятся в теме приложения.
- Layout: `ctx.layout.open(`${ctx.id}:${tab}`, session)` открывает вкладку, `ctx.layout.state(...)` читает её состояние.

См. также [[Architecture/Data-Sources]], [[Architecture/Plugin-Parts]], [[Architecture/Overview]], [[Reference/Host-API-Cheatsheet]].
