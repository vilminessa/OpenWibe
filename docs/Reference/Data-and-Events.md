---
tags:
  - reference
  - data
  - events
aliases:
  - Data and Events
  - Данные и события
---

# `Data` и события сервера

`Data` из `@opencode/client/solid` — реактивные store'ы сервера, из которых OpenWibe читает почти всё. Доступ идёт через `session.server.data` (`ServerRef`), а не через глобальный синглтон: при рестарте сервера `ServerRef.data` заменяется, и код, привязанный к старому store, должен сбросить кеши.

```ts
const data = () => props.session.server.data
```

## Поля и методы `Data`, которые использует OpenWibe

| Область | Метод | Что возвращает | Где используется |
| --- | --- | --- | --- |
| `session` | `list()` | синхронизированные `SessionInfo` | `counts.ts`, `tab-badges.tsx`, `AgentsView.tsx` |
| `session` | `get(id)` | `SessionInfo \| undefined` | `counts.ts` (через `get?.`), `tab-badges.tsx` (в `try/catch`) |
| `session` | `sync(id)` | `Promise` досинхронизации | `AgentsView.tsx` для неизвестных дочерних сессий |
| `job` | `list(sessionID)` | `JobInfo[]`, уже покрывающий поддерево сессии | `counts.ts` |
| `project` | `get(projectID)` | `Project \| undefined` | `counts.ts`, `AgentsView.tsx` |
| `location.vcs` | `info({ directory })` | VCS-инфо, в коде читается `branch.current` | `AgentsView.tsx`, `GitView.tsx` |
| `location.vcs` | `sync({ directory })` | `Promise` синхронизации | `AgentsView.tsx`, `GitView.tsx` |
| `location.vcs` | `invalidate({ directory })` | сброс кеша | `GitView.tsx` при resync |
| — | `on(type, handler)` | функция отписки | `GitView.tsx` |
| — | `listen(handler)` | функция отписки | `GitTree.tsx` (через `subscribeFileEvents`) |

`Data` также удовлетворяет собственному интерфейсу `CountsData`: `counts.ts` читает только `session.list/get`, `job.list` и `project.get`, а при отсутствии `job` (старый сервер) возвращает пустые counts. `data.job` может быть `undefined`; `job.list` проверяется на функцию.

`SessionInfo` содержит `id`, `parentID?`, `projectID`, `location.directory`, `title` и др. `Project` хранит корень в `canonical`, а найденное на диске — в `worktrees` и `sandboxes`.

## События сервера

| Событие | Что читается из payload | Кто слушает | Зачем |
| --- | --- | --- | --- |
| `file.edited` | `event.details.data.file`, `event.details.location?.directory` | `GitTree.tsx` через `subscribeFileEvents`; `GitView.tsx` — для выбранного файла | инвалидировать кеш дерева и обновить статусы/diff |
| `filesystem.changed` | то же | там же | то же: один `listen` фильтрует оба имени |
| `vcs.branch.updated` | `event.location?.directory` | `GitView.tsx` через `data.on` | сбросить VCS-кеш и перезапросить ветку |
| `worktree.updated` | `event.data.projectID` | `GitView.tsx` через `data.on` | обновить список worktree и статусы своего проекта |

- `subscribeFileEvents` (`GitTree.tsx`) подписывается один раз через `data.listen`, пропускает события с другими именами и без поля `file`, а относительный файл разрешает от `event.details.location?.directory`.
- `vcs.branch.updated` может называть сам worktree, его поддиректорию или корень выше: путь проверяется на вложенность в обе стороны.
- `worktree.updated` фильтруется по `projectID`, чтобы чужие проекты не сбрасывали кеш.

## Что обновляется без событий

Изменения сессий и job'ов приходят в те же store'ы `Data`; вью, которые их читают через мемо, обновляются сами. Опроса нет. `ctx.tabs.list()` — отдельный реактивный список вкладок оболочки, не событие сервера.

`MountedSession.background` (список выполняющихся субагентов и фоновых shell-команд) OpenWibe не читает: счётчик агрегирует `job.list` по проекту с дедупликацией.

## Ограничения

- `location.directory` субагентской сессии наследуется от родителя и не отражает фактический worktree запуска ([[Reference/Limitations]]).
- Завершённые job'ы удаляются из store, поэтому история состояний недоступна.
- Токены сессии кумулятивны: API не отдаёт usage за период.

См. также [[Architecture/Data-Sources]], [[Reference/Client-Methods]], [[Reference/Glossary]], [[Engineering/Subagent-Aggregation]], [[Features/Running-Subagent-Counter]].
