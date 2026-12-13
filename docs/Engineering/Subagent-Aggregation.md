---
tags:
  - engineering
  - counts
  - subagents
aliases:
  - Агрегация субагентов
  - Subagent Aggregation
---

# Агрегация субагентов

`counts.ts` превращает реактивные store'ы сервера (`Data`) в числа: сколько субагентов выполняется в проекте и как они распределены по worktree, а также общий итог по серверу с разбивкой по проектам. Всё это чистые функции; подписки и повторы живут во вью.

## Формы результата

```ts
interface ProjectCounts { total: number; byWorktree: Map<string, SubagentActivity[]> }
interface GlobalCounts  { total: number; byProject: Map<string, ProjectCounts> }

export const OUTSIDE_WORKTREE = "" // ключ активностей вне известных worktree
```

`OUTSIDE_WORKTREE` — пустая строка. В этот bucket попадает активность, чья директория не совпала ни с одним worktree, и активность без известной директории. Активность никогда не приписывается worktree, в котором не выполняется.

## `toActivities` (`subagents.ts`)

`toActivities(jobs, sessionDirectory)` конвертирует job'ы в `SubagentActivity`:

- пропускает всё, кроме `kind === "subagent"`;
- пропускает job'ы без `childSessionID`;
- пропускает статусы вне `running` / `completed` / `error` / `cancelled`;
- переносит `jobID`, `parentSessionID`, `sessionID` (дочерняя сессия), `agent`, `description`, `status`;
- директорию берёт у **дочерней** сессии: `sessionDirectory(job.childSessionID)`.

Статус сохраняется, а фильтр «только running» делает агрегатор: `toActivities` нужен и для других состояний.

## `aggregateProject`

```ts
aggregateProject(jobsBySession, sessionDirectory, worktrees): ProjectCounts
```

1. Для каждой сессии перебирает `toActivities`.
2. Оставляет только `status === "running"`.
3. Дедуплицирует по `jobID` (`seen`): store перечисляет job под каждой сессией дерева, поэтому один job приходит несколько раз.
4. Ищет самый специфичный worktree через `matchWorktree(directory, worktrees)`; `undefined` → bucket `OUTSIDE_WORKTREE`.
5. Складывает активности в bucket и увеличивает `total`.

## `readProjectCounts`

```ts
readProjectCounts(data: CountsData, project: ProjectScope | undefined): ProjectCounts
```

- Если `data.job` нет или `job.list` не функция (старый сервер) — `emptyProjectCounts()`.
- Строит карту `sessionID → location.directory`.
- Перебирает **только корневые сессии** (`parentID === undefined`): `job.list` уже покрывает всё поддерево, и чтение дочерней сессии посчитало бы её job'ы дважды.
- Если `project.id` известен, сессии других проектов отбрасываются (`session.projectID !== projectID`). Без id (известен только listed project или директория) фильтра нет — прежнее поведение без скоупа.
- Для каждой корневой сессии читает `jobs.list(session.id)` и передаёт непустые списки в `aggregateProject` вместе с `collectWorktrees(project)`.

`projectCounts(data, project)` оборачивает это в `createMemo`; оба аргумента — аксессоры, поэтому замена `ServerRef.data` при рестарте сервера подхватывается.

## `aggregateGlobal`

```ts
aggregateGlobal(jobsByRoot, sessionDirectory, projectOfRoot, worktreesOf): GlobalCounts
```

Отличия от `aggregateProject`:

- Дедупликация по `jobID` идёт **до** подсчёта: из нескольких корней, перечисляющих job, остаётся вхождение с наименьшим `rootID`. Поэтому проект, под которым считается job, не зависит от порядка перечисления.
- Сохранённые вхождения сортируются полностью: сначала по `rootID`, затем по `jobID`. Итоги и порядок вставки одинаковы для любого порядка входа.
- Проект активности — проект её корневой сессии; неизвестный проект даёт ключ `OUTSIDE_WORKTREE` и на уровне проекта.
- Внутри проекта — тот же `matchWorktree` по worktree этого проекта, иначе `OUTSIDE_WORKTREE`.
- `total` проекта и общий `total` растут одновременно.

## `readGlobalCounts`

```ts
readGlobalCounts(data: CountsData): GlobalCounts
```

- Без jobs API → `emptyGlobalCounts()`.
- Перебирает корневые сессии **всех** проектов (фильтра по проекту нет).
- `projectBySession` и `directoryBySession` строятся один раз.
- `worktreesOf(projectID)` кеширует `collectWorktrees({ ...project, worktree: project.canonical })`: у клиентского `Project` корень называется `canonical`, а найденное на диске лежит в `worktrees` и `sandboxes`. Проект, который store ещё не загрузил, даёт пустой список, и его активности читаются как «вне worktree».
- Директория сессии при агрегации берётся как `data.session.get?.(id)?.location?.directory ?? directoryBySession.get(id)`.

## Кто это использует

| Место | Что читает |
| --- | --- |
| Заголовок сессии, полоса панели, titlebar-пилюля (`register-counter.tsx`) | `readProjectCounts(session.server.data, projectSource(session))` |
| `AgentsView.tsx` | `readGlobalCounts(data())` — итог по серверу, проекты, worktree-секции |
| Бейджи нативных вкладок (`tab-badges.tsx`) | `readProjectCounts` по проекту вкладки, с кешем на пару сервер+проект |

`AgentsView` строит строки только для проектов с `total > 0`, ставит текущий проект первым, затем сортирует по числу, имени и id. Ветка worktree берётся из уже синхронизированных VCS-данных (`location.vcs.info`).

## Ограниченные повторы

Сами `counts.ts` ничего не повторяют и не опрашивают. Повторы относятся к синхронизациям, которые питают агрегацию:

- `createSyncRetries(limit = SYNC_RETRIES = 2)` (`sync-retry.ts`) хранит бюджет на ключ. `failed(key)` увеличивает попытки и, пока их не больше `limit`, двигает сигнал `retry()`; keyed-источник, включающий `retry()` в ключ, перезапускается. `succeeded(key)` сбрасывает счётчик, `reset(keys)` забывает ключи вне набора. Поэтому постоянно падающий `vcs.sync` не зацикливается.
- `AgentsView` использует его для VCS-синхронизации worktree с агентами (только пока вкладка видима и проект не свёрнут), `GitView` — для выбранного worktree.
- Досинхронизация неизвестных дочерних сессий в `AgentsView` (`session.sync(id)`) не имеет счётчика: неудачная попытка удаляет id из `synced`, и следующее изменение store пробует снова; опроса нет.
- `use-worktrees.ts` список worktree запрашивает через `createLatest`; неудачный запрос удаляется из общего кеша, чтобы следующий читатель повторил его, а успешный живёт 30 секунд.

См. также [[Architecture/Data-Sources]], [[Engineering/Worktree-Matching]], [[Engineering/Reactivity-Patterns]], [[Features/Running-Subagent-Counter]], [[Features/Agents-Tab]].
