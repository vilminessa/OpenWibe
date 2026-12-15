---
tags:
  - reference
  - client
  - api
aliases:
  - Client Methods
  - Методы ctx.client
---

# Методы `ctx.client`

`ctx.client` — HTTP-клиент сервера, на котором запущен плагин. OpenWibe вызывает четыре метода, по требованию и только пока соответствующий вид видим. Единственное исключение из «по требованию» — опрос вкладки Git: пока она видима, те же `vcs.status` и `file.list` повторяются раз в выбранный в настройках интервал (по умолчанию 3 с; [[Features/Git-Tab]]).

```ts
const client = ctx.client
```

## Обзор

| Метод | Сигнатура вызова | Что читает проект | Где |
| --- | --- | --- | --- |
| `worktree.list` | `client.worktree.list({ projectID })` | список worktree проекта (элементы с `directory`) | `panel/use-worktrees.ts` |
| `vcs.status` | `client.vcs.status({ location: { directory } }, { signal })` | `location.directory` и `data: VcsFileStatus[]` | `panel/GitView.tsx` |
| `vcs.diff` | `client.vcs.diff({ location: { directory }, mode: "working", untracked: "files" }, { signal })` | `data: [{ file, patch, ... }]` | `panel/GitView.tsx` |
| `file.list` | `client.file.list({ location: { directory }, path }, { signal })` | `data: FileSystemEntry[]` (`path`, `type`) | `panel/GitTree.tsx` |

## `worktree.list`

```ts
ctx.client.worktree.list({ projectID: string })
```

- Возвращает список записей worktree; проект читает только `entry.directory`.
- `use-worktrees.ts` кеширует список на пару сервер + проект 30 секунд (`WORKTREE_CACHE_MS`) и разделяет его между вью панели; запрос идёт только пока панель видима.
- Ошибка удаляет запись из кеша и отдаётся как `error`, локальные worktree при этом сохраняются.

## `vcs.status`

```ts
ctx.client.vcs.status(
  { location: { directory: string } },
  { signal: AbortSignal },
)
```

- Возвращает объект с `location.directory` и `data` — статусами файлов (`file`, `status`, `additions?`, `deletions?`).
- `GitView` вызывает его через `createLatest` по дебаунсенной директории (120 мс) и только при `visible()`. Результат другого worktree игнорируется сравнением нормализованных путей.
- `signal` отменяет устаревший запрос при быстрой смене worktree.

## `vcs.diff`

```ts
ctx.client.vcs.diff(
  { location: { directory: string }, mode: "working", untracked: "files" },
  { signal: AbortSignal },
)
```

- Возвращает `data` — список изменений файлов; `GitView` ищет запись по `file` и рисует её `patch`.
- Вызывается через `createLatest` с ключом `${selected}\n${file}\n${refresh}`, только для выбранного файла и пока вкладка видима.
- Если записи файла в ответе нет, показывается `panel.diffUnavailable`.

## `file.list`

```ts
ctx.client.file.list(
  { location: { directory: string }, path: string | undefined },
  { signal: AbortSignal },
)
```

- Возвращает `data` — записи директории (`path`, `type: "file" | "directory"`).
- `GitTree` листит одну директорию за раз: корень при раскрытии дерева, затем каждую раскрытую директорию; `path: undefined` означает корень worktree.
- `AbortController` отменяет листинги при размонтировании; закешированные директории повторно читаются после событий файлов или кнопки refresh.

## Общие свойства

- Клиент читается там, где вызывается (`ctx.client...`), а не копируется: после рестарта сервера это новый клиент.
- Пока сервер недоступен, вызовы отклоняются; вью показывают состояние ошибки или повтор.
- `{ signal }` есть у всех методов, которые проект отменяет; отмена не считается ошибкой.
- `vcs.info`, `vcs.sync` и `vcs.invalidate` относятся не к `ctx.client`, а к `Data.location.vcs` ([[Reference/Data-and-Events]]).

См. также [[Architecture/Data-Sources]], [[Reference/Data-and-Events]], [[Engineering/Git-Status-Aggregation]], [[Engineering/Worktree-Matching]], [[Features/Git-Tab]].
