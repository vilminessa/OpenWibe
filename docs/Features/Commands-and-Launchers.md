---
tags:
  - feature
  - commands
  - openwibe
aliases:
  - Команды и лаунчеры
  - Commands and launchers
---

# Команды и лаунчеры

Точки входа OpenWibe в палитру команд и в меню «+» боковой панели сессии. Идентификаторы в коде не содержат префикса: хост добавляет к ним id плагина, поэтому команда `open-panel` регистрируется как `openwibe.open-panel` (см. [[Architecture/Plugin-Parts]]).

## Команды палитры

| id в коде | У хоста | Заголовок | Действие |
| --- | --- | --- | --- |
| `open-panel` | `openwibe.open-panel` | `command.openPanel` | Открывает вкладку Agents для текущей сессии |
| `toggle-widget` | `openwibe.toggle-widget` | `command.toggleWidget` | Переключает `widget.open` |

Обе регистрируются через `ctx.add(Command, () => ({ ... }))`; реестр `Command` хост показывает в палитре команд, в Settings → Shortcuts и опционально в `/`-меню композера (см. [[Architecture/GUI-Runtime]]).

`open-panel` открывает Agents:

```ts
function openPanel(ctx: Context, tab: string): void {
  const session = ctx.sessions.current()
  if (session !== undefined) ctx.layout.open(`${ctx.id}:${tab}`, session)
}
```

Без текущей сессии команда ничего не делает. `toggle-widget` меняет только `open` в store:

```ts
widgetStore(ctx).update((draft) => {
  draft.open = !draft.open
})
```

## Лаунчеры в меню «+»

`registerPanel` добавляет три `MenuItem` для меню `session.panel`:

| id | Заголовок | Иконка |
| --- | --- | --- |
| `agents` | `panel.agents` | `fork` |
| `git` | `panel.git` | `branch` |
| `graph` | `panel.graph` | `branch-out` |

- Пункт возвращается только при текущей сессии (`undefined` иначе).
- `opened` вычисляется как ``ctx.layout.state(`${ctx.id}:${tab}`, session) !== "closed"``, то есть пункт показывает, открыта ли вкладка.
- `run` вызывает тот же `openPanel(ctx, tab)`, что и команда.
- У Agents `description` равен общему числу субагентов проекта, если оно больше нуля.

## Ключи вкладок

`ctx.id` для пакета без серверной части равен `openwibe`, поэтому layout-ключи выглядят так:

| Что | Ключ |
| --- | --- |
| Панель | `openwibe:wibe` |
| Вкладка Agents | `openwibe:agents` |
| Вкладка Git | `openwibe:git` |
| Вкладка Graph | `openwibe:graph` |

Именно эти строки получают `ctx.layout.open(...)` и `ctx.layout.state(...)`. Mobile-вью панели рендерится, когда хост передаёт вкладку с id `wibe` (см. [[Features/Side-Panel]]).

См. также [[Features/Side-Panel]], [[Features/Floating-Widget]], [[Architecture/Plugin-Parts]], [[Architecture/GUI-Runtime]], [[Reference/Host-API-Cheatsheet]].
