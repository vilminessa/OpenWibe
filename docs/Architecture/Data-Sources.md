---
tags:
  - architecture
  - data
aliases:
  - Источники данных
  - Data
---

# Источники данных

OpenWibe не опрашивает сервер за состоянием: данные приходят из реактивных store'ов `Data` (`@opencode/client/solid`) и событий сервера, а запросы через `ctx.client` выполняются по требованию. Единственное периодическое чтение — вкладка Git: пока она видима, документ не скрыт и автообновление включено, раз в выбранный интервал (по умолчанию 3 с) перечитываются статусы выбранного worktree и листинг дерева, потому что сервер не публикует файловые события на внешние правки ([[Features/Git-Tab]]).

> [!note] `ServerRef.data`
> `session.server.data` реактивен и заменяется при рестарте сервера. Код читает его через аксессоры и сбрасывает кеши, привязанные к старому store (`counts.ts`, `AgentsView.tsx`, `GitView.tsx`).

## `Data` из `@opencode/client/solid`

| Область | Что читает OpenWibe | Где |
| --- | --- | --- |
| `session` | `list()`, `get(id)`, `sync(id)` | `counts.ts`, `tab-badges.tsx`, `AgentsView.tsx` |
| `session` | `root(id)` / `family(id)` (дерево) | не вызываются, см. ниже |
| `job` | `list(sessionID)` | `counts.ts` |
| `project` | `get(projectID)` | `counts.ts`, `AgentsView.tsx` |
| `location.vcs` | `info({ directory })`, `sync({ directory })`, `invalidate({ directory })` | `GitView.tsx`, `AgentsView.tsx` |
| события | `on(type, handler)`, `listen(handler)` | `GitView.tsx`, `GitTree.tsx` |

`session.list()` возвращает синхронизированные `SessionInfo` (`id`, `parentID?`, `projectID`, `location.directory`, `title` и др.). `job.list(sessionID)` возвращает `JobInfo[]` и **уже покрывает всё поддерево** сессии. `project.get(projectID)` возвращает `Project` с корнем (`canonical`), списком worktree и `sandboxes`.

## События сервера

- `file.edited` и `filesystem.changed` — `GitTree.tsx`, функция `subscribeFileEvents`. Один слушатель через `data.listen` фильтрует оба имени и читает общий payload: `event.details.data.file` и `event.details.location?.directory`. Сервер 2.5.1 не публикует их на обычные правки файлов (upstream TODO), поэтому подписка пока не срабатывает.
- `session.step.ended` и `session.step.failed` — `GitView.tsx` через `data.on`: `event.data.files` и `event.location?.directory`. Чистая `stepTouchesWorktree` (`panel/file-events.ts`) решает, относится ли шаг к показанному worktree (границы сегментов, вложенные worktree, `..`), после чего с дебаунсом 300 мс перезапрашиваются статусы и листинг дерева.
- `vcs.branch.updated` — `GitView.tsx`: событие может называть сам worktree, его поддиректорию или корень выше, поэтому путь проверяется на вложенность в обе стороны.
- `worktree.updated` — `GitView.tsx`: событие фильтруется по `event.data.projectID`, чтобы чужие проекты не сбрасывали кеш.

Изменения сессий и job'ов приходят в те же store'ы `Data`; вью, которые их читают, обновляются сами. Вкладка Git дополнительно опрашивает статусы и дерево раз в выбранный интервал (по умолчанию 3 с), пока видима и автообновление включено ([[Features/Git-Tab]]). Бейджи вкладок следят за `ctx.tabs.list()`.

## `ctx.client`

`ctx.client` — HTTP-клиент сервера, на котором запущен плагин. Его читают там, где вызывают: после рестарта сервера это новый клиент. Пока сервер недоступен, вызовы отклоняются.

| Метод | Где | Зачем |
| --- | --- | --- |
| `worktree.list({ projectID })` | `use-worktrees.ts` | список worktree проекта; кеш общий на сервер и проект, 30 секунд |
| `vcs.status({ location: { directory } }, { signal })` | `GitView.tsx` | статусы файлов выбранного worktree; запрос дебаунсится на 120 мс и идёт только пока вкладка видима |
| `vcs.diff({ location: { directory }, mode: "working", untracked: "files" }, { signal })` | `GitView.tsx` | diff выбранного файла |
| `file.list({ location: { directory }, path }, { signal })` | `GitTree.tsx` | ленивый листинг директории дерева |

## `MountedSession`

`MountedSession` (из `@opencode/plugin/gui`) — маршрутизированная сессия: `key`, `id`, `tab`, `server`, `pending`, `location`, `visit`, `project`, `listedProject`, `directory`, `local`, `background`.

- `key` имеет вид `<server id>\n<session id>` и уникален между серверами; по нему кешируют состояние сессии.
- `directory` — рабочая директория сессии; `project` и `listedProject` используются в `projectSource` (project → listedProject → directory).
- `pending` показывает, что сервер ещё создаёт сессию (`AgentsView.tsx` показывает это как загрузку).
- `background` — список выполняющихся субагентов и фоновых shell-команд сессии: `id`, `type` (`"shell"` или `"subagent"`), `label`, `agent?`. OpenWibe его **не читает**: счётчику нужны данные по всему проекту и серверу с группировкой по worktree и дедупликацией, поэтому он агрегирует `job.list` из `Data` (см. ниже).

## `ctx.tabs`

- `list()` — реактивный список открытых вкладок оболочки; используется в `tab-badges.tsx`, чтобы сопоставить вкладки с сессиями и проектами.
- `open({ server, id }, { focus: true })` — открывает сессию субагента по клику в `AgentsView.tsx`.
- `focus`, `move`, `close` в проекте не используются.

## Маршрутизация субагентов

- `SessionInfo.parentID` помечает дочернюю сессию; сессия без `parentID` — корневая (root).
- `Data.session.root(id)` и `family(id)` отдают корень и список потомков, но OpenWibe их не вызывает: `job.list(rootID)` уже покрывает поддерево, поэтому достаточно перебрать корневые сессии и дедуплицировать job'ы по `id`.
- Директория job'а берётся у **дочерней** сессии (`childSessionID`): `session.get(id)?.location.directory`. Проект — по `projectID` корневой сессии. Worktree выбирается из проекта (`canonical` + `worktrees` + `sandboxes`) самым специфичным совпадением пути; активность вне известных worktree (или без директории) попадает в bucket `OUTSIDE_WORKTREE` (`""`).
- `AgentsView` досинхронизирует неизвестные дочерние сессии через `session.sync(id)`, чтобы у активности появилась директория.

## Ограничение: директория субагента

> [!warning] `location.directory` наследуется от родителя
> У субагентской сессии `location.directory` наследуется от родительской и не отражает фактический worktree, в котором выполняется субагент. Группировка по worktree следует за этой директорией, а не за реальным местом запуска: субагент может отобразиться под worktree родителя или в `OUTSIDE_WORKTREE`. Счётчик не теряет активность (она всегда попадает в какой-то bucket), но точная привязка к worktree для субагентов ограничена данными хоста.

См. также [[Architecture/GUI-Runtime]], [[Architecture/Overview]], [[Architecture/Plugin-Parts]], [[Reference/Data-and-Events]].
