---
tags:
  - reference
  - glossary
aliases:
  - Глоссарий
  - Terms
---

# Глоссарий

Термины, которые встречаются в коде, документации хоста и этом vault.

| Термин | Значение | Где встречается |
| --- | --- | --- |
| **Сессия** | Единица работы агента; `SessionInfo` в `Data.session` с `id`, `parentID?`, `projectID`, `location.directory`, `title` и др. Вкладка оболочки ссылается на сессию. | `counts.ts`, `tab-badges.tsx` |
| **Root-сессия** | Сессия без `parentID`. Её `job.list` уже покрывает всё поддерево, поэтому агрегаторы обходят только корни и дедуплицируют job'ы. | `counts.ts` |
| **Субагент** | Дочерняя сессия, запущенная job'ом `kind: "subagent"`: `childSessionID`, `agent`, `description`, `status`. | `subagents.ts` |
| **Job** | Запись `JobInfo` из `Data.job`: вид (`subagent`, `shell`), статус (`running`, `completed`, `error`, `cancelled`), дочерняя сессия. Завершённые job'ы исчезают из store. | `counts.ts`, `subagents.ts` |
| **Worktree** | Рабочая копия проекта: основной `Project.worktree`, перечисленные `worktrees[].directory` и `sandboxes`. Пути нормализуются и сопоставляются по самому длинному префиксу. | `worktrees.ts` |
| **Sandbox** | Директория из `Project.sandboxes`, где проект может выполняться; `collectWorktrees` считает её кандидатом наравне с worktree. | `worktrees.ts` |
| **Project** | `Project` из `Data.project`: `id`, `name?`, `canonical` (корень), `worktree`, `worktrees`, `sandboxes`. | `counts.ts`, `AgentsView.tsx` |
| **Location** | Адресуемая серверная сущность с `directory`: `MountedSession.location`, `SessionInfo.location`, `Data.location.vcs`. VCS-методы принимают `{ directory }`. | `Data`, `GitView.tsx` |
| **Часть плагина** | Один из экспортов пакета: server (`.`/`./server`), TUI (`./tui`), GUI (`./gui-experimental`), RPC (`./rpc`). OpenWibe реализует только GUI. | `package.json` |
| **Слот** | Точка хоста, куда плагин рендерит UI через реестр `Slot`: `at`, `order?`, `render(input)`. | `register-*.tsx` |
| **Реестр** | Один из списков контрибуций `Command`, `Panel`, `Slot`, `TitlebarItem`, `MenuItem`, `ComposerPill`, `Style`; элемент добавляется `ctx.add(registry, item)`. | `setup` |
| **Контракт** | Описание API или Solid-компонента, который плагин отдаёт другим плагинам: `Contract.define`, `ctx.provide`, `ctx.use`. | документация хоста |
| **Ipc** | Типизированный мост между `main` и окном: `Ipc.define`, `ctx.provide` в main, `ctx.main` в окне. У OpenWibe — `GitLog` (`openwibe.gitlog`). | `graph/contract.ts`, `graph/main.ts` |
| **Store** | `Store.global(schema, initial)` → `Persisted`: одно значение на всё приложение с `.value`, `.update`, `.set`. У OpenWibe — `widget`. | `widget/store.ts` |
| **Lane** | Дорожка графа коммитов в `graph/lanes.ts`: номер дорожки не меняется между строками, цвет = `lane % 8`. | `lanes.ts`, `GraphView.tsx` |
| **MountedSession** | Маршрутизированная сессия из `ctx.sessions.current()`: `key`, `id`, `tab`, `server`, `pending`, `location`, `project`, `listedProject`, `directory`, `local`, `background`. | вью и контрибуции |
| **ShellTab** | Вкладка оболочки из `ctx.tabs.list()`: `key` и `session?`. `ctx.tabs.open(...)` открывает сессию. | `tab-badges.tsx`, `AgentsView.tsx` |
| **OUTSIDE_WORKTREE** | Пустой ключ `""` для активностей вне известных worktree или без директории. | `counts.ts` |

См. также [[Architecture/Overview]], [[Architecture/Plugin-Parts]], [[Architecture/GUI-Runtime]], [[Architecture/Data-Sources]], [[Reference/Host-API-Cheatsheet]].
