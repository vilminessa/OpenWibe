---
tags:
  - feature
  - panel
  - openwibe
aliases:
  - Боковая панель
  - Side panel
---

# Боковая панель

Панель `wibe` — хостовый UI в боковой области сессии с вкладками **Agents**, **Git** и **Graph**. Это вторая точка входа рядом с [[Features/Floating-Widget]]; вью у них общие.

## Регистрация

`registerPanel(ctx)` (`src/gui/register-panel.tsx`) добавляет стили `TREE_STYLE` и `GRAPH_STYLE` и регистрирует `Panel`:

| Поле | Значение |
| --- | --- |
| `id` | `wibe` |
| `region` | `side` |
| `width` | `380` |
| `mobile` | `{ title: panel.title, order: 0, kind: "tab", icon: "fork" }` |

Ключ панели у хоста получается `openwibe:wibe` (см. [[Architecture/Plugin-Parts]]).

## Вкладки

Объекты вкладок созданы один раз и не пересоздаются; заголовки читаются геттерами `get title()`, поэтому следуют за языком:

| id | Заголовок | label |
| --- | --- | --- |
| `agents` | `panel.agents` | `AgentsTabLabel`: заголовок и бейдж проекта |
| `git` | `panel.git` | простой `span` |
| `graph` | `panel.graph` | простой `span` |

У всех трёх `closable: "hover"`. `list: (input) => input.open.map((id) => tabs[id]).filter(...)` отдаёт открытые вкладки в порядке хоста.

`render` выбирает вью по `props.tab.id`:

- `agents` → `AgentsView`, `git` → `GitView`, `graph` → `GraphView`;
- `wibe` → `MobilePanel`;
- каждая вью обёрнута в `Show when={props.session} keyed`.

`props.session` и `props.tab` читаются реактивно: панель не перемонтируется при смене сессии.

## Mobile-вью

Когда экран узкий, хост передаёт вкладку с id самой панели (`wibe`), и `MobilePanel` показывает локальный переключатель-чипы между Agents, Git и Graph (`createSignal(AGENTS)` по умолчанию). Это одна вью на всю панель вместо трёх хостовых вкладок.

## Меню «+» и команда

- Три `MenuItem` для `session.panel` (`agents`, `git`, `graph`) с иконками `fork`, `branch`, `branch-out`. Пункт существует только при текущей сессии; `opened` считается через `ctx.layout.state(...)`, `run` открывает вкладку `ctx.layout.open(...)`. У Agents `description` показывает общее число, если оно больше нуля.
- `Command` `open-panel` открывает вкладку Agents для текущей сессии.

Подробнее: [[Features/Commands-and-Launchers]].

## Отличие от виджета

| | Панель `wibe` | Виджет |
| --- | --- | --- |
| Место | Боковая область хоста, привязана к сессии | `position: fixed` поверх окна |
| Состояние | Управляется layout'ом хоста | `Store.global` (`widget`) |
| Вкладки | Хостовые вкладки `openwibe:<tab>` | Локальные кнопки в шапке карточки |
| Видимость | `usePanel()` доступен | `usePanel()` бросает, `useOptionalPanel()` возвращает `undefined` |

Общая деталь: `GitView` и `AgentsView` работают в обоих местах благодаря `useOptionalPanel()` (`src/gui/panel/use-panel.ts`), который ловит исключение `usePanel` и возвращает `undefined`; тогда `panel?.visible() ?? true` считает вью видимой, и запросы данных не блокируются. В панели `visible()` реально управляет запросами: статусы, дерево, список worktree и граф грузятся только пока вкладка видима.

> [!note] Ширина
> `width: 380` панели совпадает с `DEFAULT_WIDGET_WIDTH` виджета, но это независимые константы: панель задаёт ширину хосту, виджет хранит свою в `Store.global`.

См. также [[Features/Floating-Widget]], [[Features/Agents-Tab]], [[Features/Git-Tab]], [[Features/Graph-Tab]], [[Features/Commands-and-Launchers]], [[Architecture/GUI-Runtime]], [[Decisions/Widget-Beside-Panel]], [[Reference/Host-API-Cheatsheet]].
