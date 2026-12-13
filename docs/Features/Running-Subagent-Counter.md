---
tags:
  - feature
  - counter
  - openwibe
aliases:
  - Счётчик субагентов
  - Running subagent counter
---

# Счётчик работающих субагентов

Счётчик показывает, сколько субагентов выполняется **по всему проекту**, а не только в открытой сессии. Один и тот же агрегат выводится в трёх точках окна и пересчитывается из синхронизированных данных сервера без опроса.

## Три точки

| Точка | Реестр | Что рисуется |
| --- | --- | --- |
| Заголовок таймлайна | `Slot` `session.header` | `SessionSubagentBadge`; подпись `panel.agents` видна, когда `compact` не задан |
| Конец полосы вкладок боковой панели | `Slot` `session.panel.end` | тот же `SessionSubagentBadge`, всегда `compact` |
| Titlebar | `TitlebarItem` | пилюля `subagents`: число, tooltip и переключение виджета |

Всё регистрирует `registerCounter(ctx)` в `src/gui/register-counter.tsx` (вызывается из `setup` в `src/gui/window.tsx`); он же добавляет `COUNTER_STYLE` через `Style`.

В заголовке и полосе панели бейдж скрыт целиком, пока `total === 0` (`<Show when={counts().total > 0}>`). Пилюля titlebar, наоборот, показывается для открытой сессии даже при нуле: `label: String(total)`, `title: ctx.plural("subagents.running", total)`, `icon: "fork"`. Число в `label` хост показывает у пилюли при наведении, `title` служит подсказкой. `pressed` равен `widgetStore(ctx).value.open`, а `run` вызывает `toggleWidget(ctx)`; без текущей сессии элемент не добавляется (`undefined`).

## Источник

`SessionSubagentBadge` строит мемо:

```ts
projectCounts(() => props.session.server.data, () => projectSource(props.session))
```

`projectSource` (`src/gui/project.ts`) выбирает проект сессии: `project`, иначе `listedProject`, иначе `{ worktree: session.directory }`. `projectCounts` (`src/gui/counts.ts`) читает и данные, и проект через аксессоры, поэтому перезапуск сервера, заменяющий `ServerRef.data`, не оставляет мемо на старом store.

`readProjectCounts`:

1. Берёт `Data.session.list()` и `Data.job.list(root.id)` только для корневых сессий (`parentID === undefined`): список job'ов уже покрывает всё поддерево сессии, и чтение дочерней сессии посчитало бы те же job'ы дважды.
2. Если id проекта известен, оставляет только корни этого проекта (`session.projectID === projectID`); без id (известны только `listedProject` или директория) чтение не ограничивается проектом.
3. `toActivities` (`src/gui/subagents.ts`) превращает job'ы в активности: только `kind === "subagent"`, только с `childSessionID` и известным статусом (`running`, `completed`, `error`, `cancelled`). Директория берётся у **дочерней** сессии (`childSessionID`) из синхронизированных данных — там, где работает субагент.
4. Считаются только `status === "running"`.

## Дедупликация

`Data.job.list` перечисляет job под каждой сессией его дерева, поэтому один job приходит из нескольких сессий. `aggregateProject` хранит `Set` по `jobID` и оставляет первое вхождение; `total` равен числу уникальных running-активностей.

## Агрегация по проекту и worktree

Каждая активность попадает в bucket самого специфичного worktree, содержащего её директорию (`matchWorktree` по `collectWorktrees(project)`), иначе в `OUTSIDE_WORKTREE` (`""`). `total` от группировки не зависит. Подробнее о нормализации путей: [[Engineering/Worktree-Matching]].

> [!warning] Директория субагента наследуется от родителя
> `location.directory` дочерней сессии не отражает фактический worktree запуска субагента. Активность не теряется (попадает в какой-то bucket), но привязка к worktree ограничена данными хоста (см. [[Architecture/Data-Sources]]).

## i18n

- `ctx.plural("subagents.running", n)` выбирает `subagents.running.one` или `subagents.running.other`; в строке есть плейсхолдер `{{count}}`.
- `panel.agents` подписывает бейдж в заголовке сессии.
- Подробнее: [[Features/Localization]].

Счётчик проекта переиспользуют launcher-пилюля виджета и label вкладки Agents; обзор на вкладке Agents строит глобальную версию через `readGlobalCounts`.

См. также [[Features/Floating-Widget]], [[Features/Side-Panel]], [[Features/Agents-Tab]], [[Features/Native-Tab-Badges]], [[Architecture/Data-Sources]], [[Engineering/Subagent-Aggregation]], [[Reference/Data-and-Events]].
