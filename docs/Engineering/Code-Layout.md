---
tags:
  - engineering
  - code-layout
aliases:
  - Карта src
  - Code Layout
---

# Карта `src/`

Точка входа одна — `src/gui.tsx`; дальше код расходится по частям плагина: декларации, окно (setup), main-процесс (Ipc), контрибуции, вью и чистые модули логики.

```text
src/
  gui.tsx
  gui/
    definition.ts  window.tsx  register-*.tsx
    counts.ts  project.ts  subagents.ts  worktrees.ts  git.ts
    tab-badges.tsx  tab-match.ts  tab-badge.ts  tab-style.ts
    components/  widget/  settings/  panel/  graph/  i18n/
```

## Корень и каркас

| Файл | Назначение |
| --- | --- |
| `gui.tsx` | Точка входа: `Plugin.define({ ...definition, setup, main })`. |
| `gui/definition.ts` | GUI-декларации: `i18n` (`en`, `ru`) и `stores` (`widget`, `settings`). |
| `gui/window.tsx` | `setup` окна: вызывает `registerWidget`, `registerCounter`, `registerPanel`, `registerTabBadges`. |

## Контрибуции

| Файл | Назначение |
| --- | --- |
| `gui/register-counter.tsx` | Счётчик субагентов в `session.header`, `session.panel.end` и пилюля `TitlebarItem`, которая переключает виджет. |
| `gui/register-panel.tsx` | Панель `wibe` (`region: "side"`, ширина 380), вкладки `agents`/`git`/`graph`, mobile-вью, лаунчеры меню «+» и команда палитры `open-panel`. |
| `gui/register-widget.tsx` | Слот `window.bottom` с `WibeWidget`, стиль виджета, команда `toggle-widget`, хелперы `widgetStore`/`toggleWidget`. |
| `gui/tab-badges.tsx` | Невидимый инжектор бейджей на нативных вкладках: `MutationObserver` + `rAF`, слот `window.bottom` (`order: 200`) и стиль бейджа. |

## Логика счётчиков и путей

| Файл | Назначение |
| --- | --- |
| `gui/counts.ts` | Агрегация job'ов субагентов по проекту (`readProjectCounts`) и по серверу (`readGlobalCounts`), memo `projectCounts`, bucket `OUTSIDE_WORKTREE`. |
| `gui/project.ts` | `projectSource`: проект сессии → listed project → директория. |
| `gui/subagents.ts` | `toActivities`: job субагента → `SubagentActivity` (статус, дочерняя сессия, директория). |
| `gui/worktrees.ts` | `normalizePath`, `isPathInside`, `matchWorktree`, `collectWorktrees` — нормализация путей и выбор worktree. |
| `gui/git.ts` | VCS-статусы: `statusMap`, `aggregate`, `relativePath`. |

## Бейджи вкладок

| Файл | Назначение |
| --- | --- |
| `gui/tab-match.ts` | `normalizeTabText` и `matchTab`: заголовок нативной вкладки → ключ открытой сессии. |
| `gui/tab-badge.ts` | `tabBadgeCount`: какое число рисовать бейджу (или ничего). |
| `gui/tab-style.ts` | CSS бейджа `ow-tab-badge` (пилюля в углу вкладки, `pointer-events: none`). |

## Виджет

| Файл | Назначение |
| --- | --- |
| `gui/widget/WibeWidget.tsx` | Плавающая карточка: drag, resize, snap/throw, свёртывание, переключение вкладок, launcher-pill, вью Agents/Git/Graph/Settings. |
| `gui/widget/store.ts` | `Store.global` схема `WidgetState` (`x`, `y`, `placed`, `open`, `collapsed`, `tab`, `width`, `height`, `snap`) и дефолты. |
| `gui/widget/style.ts` | CSS карточки, launcher-pill, jelly-анимации прилипания и `DOCK_INSET`. |
| `gui/widget/place.ts` | Чистая геометрия: clamp позиции/размера, magnet, скорость броска, выбор стороны, центрирование. |

## Настройки

| Файл | Назначение |
| --- | --- |
| `gui/settings/SettingsView.tsx` | Вкладка Settings виджета: язык копии, blur, автообновление git-дерева и его интервал, сброс места и размера карточки. |
| `gui/settings/store.ts` | `Store.global` схема `SettingsState` (`locale`, `blur`, `gitAutoRefresh`, `gitRefreshMs`), константы и клампы интервала, хелперы `gitAutoRefreshEnabled`/`gitRefreshInterval`. |
| `gui/settings/style.ts` | CSS вкладки настроек (`ow-settings-*`). |

## Панель

| Файл | Назначение |
| --- | --- |
| `gui/panel/AgentsView.tsx` | Вкладка Agents: глобальный итог, проекты, worktree-секции, ветки, досинхронизация дочерних сессий и VCS. |
| `gui/panel/GitView.tsx` | Вкладка Git: выбор worktree, дебаунс, VCS-статусы и diff через `createLatest`, события файлов/шагов/веток/worktree, опрос видимой вкладки, итоги. |
| `gui/panel/GitTree.tsx` | Ленивое дерево файлов через `file.list`, маркеры изменений, инвалидация кеша по событиям, подписка `subscribeFileEvents`. |
| `gui/panel/file-events.ts` | `stepTouchesWorktree`: относится ли событие шага (`files`, `directory`) к показанному worktree. |
| `gui/panel/rows.ts` | Чистые хелперы строк: метки, группировка агентов, пути, дерево, diff, итоги директорий, ошибки. |
| `gui/panel/use-worktrees.ts` | Общий кеш списка worktree на сервер и проект (30 с) поверх `createLatest`. |
| `gui/panel/use-panel.ts` | `useOptionalPanel`: `PanelFrame` или `undefined` вне панели (в виджете). |
| `gui/panel/debounce.ts` | `debounced`: значение источника доходит до результата после `ms` тишины. |
| `gui/panel/poll.ts` | `createPoll`: таймер опроса, который перепланирует сам себя и тикает только пока `enabled()`, с инъекцией `schedule`/`cancel` для тестов. |
| `gui/panel/sync-retry.ts` | `createSyncRetries`: ограниченное число повторов keyed-синхронизации. |
| `gui/panel/AnimatedChange.tsx` | Анимированный счётчик `+add −del` с identity строки и reduced-motion. |
| `gui/panel/tree-style.ts` | CSS дерева и diff-панели (`TREE_STYLE`). |

## Граф коммитов

| Файл | Назначение |
| --- | --- |
| `gui/graph/GraphView.tsx` | Вкладка Graph: пагинация `GitLog`, дедупликация коммитов, переключатель all/current, remote-чипы, Local only, Fetch, маркеры pushed/local, ahead/behind, относительное время, SVG-дорожки. |
| `gui/graph/contract.ts` | `Ipc.define` контракт `GitLog` (`openwibe.gitlog`) и Effect-схемы страницы/запроса. |
| `gui/graph/main.ts` | Main-процесс: `ctx.provide(GitLog, ...)`, git без shell, fetch по `refresh` и потоковый `rev-list` для push-состояния с таймаутами, `signal` и убийством дерева процессов. |
| `gui/graph/pushed.ts` | Push-состояние: `remoteArgs`, `remoteIsPattern`, потоковый матчер `rev-list`, `withPushStatus`, `parseUpstreamTrack`. |
| `gui/graph/log.ts` | Аргументы `git log`, парсинг вывода и refs, клампы, сообщение об ошибке. |
| `gui/graph/lanes.ts` | Раскладка коммитов по дорожкам (`layoutLanes`) и палитра `LANE_COLORS`. |
| `gui/graph/graph-style.ts` | CSS вкладки Graph и константы `ROW_HEIGHT`, `LANE_WIDTH`, `MAX_GRAPH_WIDTH`. |

## i18n и компоненты

| Файл | Назначение |
| --- | --- |
| `gui/i18n/en.ts` | Английский каталог сообщений и тип `MessageKey`. |
| `gui/i18n/ru.ts` | Русский каталог, типизированный `Record<MessageKey, string>`. |
| `gui/components/SubagentBadge.tsx` | Пилюля с числом субагентов (компактная и обычная); при нуле ничего не рисует. |

Рядом с модулями лежат `*.test.ts` (24 файла); их покрытие описано в [[Engineering/Testing]].

См. также [[Architecture/Overview]], [[Architecture/GUI-Runtime]], [[Engineering/Testing]], [[Engineering/Reactivity-Patterns]].
