---
tags:
  - engineering
  - git
  - ipc
  - graph
aliases:
  - GitLog
  - Ipc git log
  - История коммитов
---

# Ipc `GitLog`: история коммитов

Окно не имеет доступа к файловой системе, поэтому историю git читает main-процесс Electron. Контракт объявлен в `graph/contract.ts`, реализация — в `graph/main.ts`, парсинг и раскладка — в `graph/log.ts` и `graph/lanes.ts`, а вкладка Graph вызывает всё это через `ctx.main(GitLog)`.

## `contract.ts`

Effect-схемы описывают данные на границе процессов:

| Схема | Поля |
| --- | --- |
| `RefKindSchema` | `"head" \| "branch" \| "remote" \| "tag" \| "other"` |
| `GraphRefSchema` | `name`, `kind` |
| `CommitSchema` | `hash`, `parents: string[]`, `author`, `time: number`, `refs: GraphRef[]`, `subject` |
| `LogPageSchema` | `commits`, `hasMore`, `error?` |
| `LogQuerySchema` | `directory`, `all`, `limit`, `skip` |

```ts
export const GitLog = Ipc.define({
  id: "openwibe.gitlog",
  methods: {
    log: { input: LogQuerySchema, output: LogPageSchema },
  },
})
```

Типы (`GraphRef`, `RefKind`, `GraphCommit`, `GraphPage`, `GraphQuery`) выводятся из схем через `(typeof Schema)["Type"]`. Id токена начинается с id плагина: `openwibe.gitlog`. Контракт описан подробнее в [[Architecture/GUI-Runtime]] и [[Decisions/Main-Process-Git]].

## `main.ts`

```ts
const TIMEOUT_MS = 10_000
const MAX_BUFFER = 8 * 1024 * 1024
```

`main` типизирован как `Plugin.MainSetup` и делает `ctx.provide(GitLog, { log(input, caller) { ... } })`.

- Директория обрезается: пустая строка сразу даёт `{ commits: [], hasMore: false, error: "The directory is empty" }`.
- `limit` и `skip` проходят через `clampLimit`/`clampSkip`, аргументы строит `logArgs`.
- Git запускается через `execFile("git", args, options, callback)` с массивом аргументов и **без shell**: директория, пробелы, кавычки и `;` не интерпретируются оболочкой.
- Опции: `encoding: "utf8"`, `timeout: TIMEOUT_MS`, `maxBuffer: MAX_BUFFER`, `windowsHide: true`, `signal: caller.signal` (отмена из окна).
- Ошибка не бросается наружу, а возвращается полем `error` страницы, чтобы окно показало состояние, а не unhandled rejection:
  - если `caller.signal.aborted` — git уже убит, ответ никто не читает: пустая страница без ошибки;
  - иначе запускается `unbornHead(directory, signal)`: `git -C <dir> rev-parse --verify --quiet HEAD`. Код выхода `1` означает, что HEAD ещё не указывает на коммит (пустой репозиторий), независимо от языка интерфейса git. Пустая история → пустая страница без ошибки;
  - остальные ошибки → `error: failureMessage(failure, stderr)`.
- Успех → `parseLog(stdout, limit)`.

## `log.ts`

```ts
const MAX_LIMIT = 1000
const DEFAULT_LIMIT = 100
const RECORD = "\x1e"
const FIELD = "\x00"

export const PRETTY = "--pretty=format:%H%x00%P%x00%an%x00%at%x00%D%x00%s%x1e"
export const DECORATE = "--decorate=full"
```

### Клампы

- `clampLimit(value)`: неконечное число → `100`; иначе `min(1000, max(1, floor(value)))`.
- `clampSkip(value)`: неконечное → `0`; иначе `max(0, floor(value))`.

### `logArgs`

```text
-C <directory> log (--all | HEAD) --date-order
-n <limit + 1> --skip <skip> --decorate=full --pretty=format:...
```

Каждый элемент — отдельный аргумент. `limit + 1` запрашивается намеренно: лишний коммит показывает, что у git есть более старые.

### `parseRefs` и `parseRef`

Украшения разделены `", "` и идут с полными именами (`--decorate=full`):

| Украшение | Результат |
| --- | --- |
| `HEAD` | `{ name: "HEAD", kind: "head" }` |
| `HEAD -> refs/heads/main` | ветка `main` с kind `head` |
| `tag: refs/tags/v1` | тег `v1` |
| `refs/heads/feature/x` | ветка `feature/x`, а не remote |
| `refs/remotes/origin/main` | `origin/main`, kind `remote` |
| `refs/tags/v1` | тег `v1` |
| прочее `refs/...` | имя без `refs/`, kind `other` |

Пустые украшения пропускаются. Полные имена важны: по ним `feature/x` остаётся ветвью, а тег не путается с веткой.

### `parseLog`

1. Вывод режется по `RECORD` (`\x1e`).
2. У записи срезаются ведущие `\r\n`, пустая запись пропускается.
3. Запись делится по `FIELD` (`\x00`); меньше шести полей — пропуск.
4. `hash` обрезается; пустой — пропуск.
5. `parents` делятся по пробелу, пустые убираются.
6. `time` приводится к числу; неконечное → `0`.
7. `refs` идут в `parseRefs`, `subject` склеивается обратно через `FIELD` (на случай NUL в остатке).
8. Страница обрезается до `limit`; `hasMore` = распарсено больше, чем `limit`.

### `failureMessage`

Первая непустая строка `stderr` (trimmed), иначе `error.message`.

## `lanes.ts`

```ts
interface LaneCommit { hash: string; parents: readonly string[] }
type LaneSegment =
  | { kind: "pass"; lane }
  | { kind: "in"; lane }
  | { kind: "out"; lane }
  | { kind: "merge"; from; to }
  | { kind: "branch"; from; to }
interface LaneRow { lane: number; color: number; segments: readonly LaneSegment[] }
interface LaneGraph { rows: readonly LaneRow[]; maxLanes: number }
```

Палитра `LANE_COLORS` — восемь цветов; цвет дорожки = `lane % 8`.

### Алгоритм `layoutLanes(commits)`

Коммиты идут от новых к старым. `lanes[i]` хранит hash, которого ждёт дорожка `i` (или `undefined`).

1. Снимок `before = [...lanes]`.
2. Дорожка коммита: самая левая, уже ждущая его hash; если таких нет (tip) — левая свободная; если свободных нет — новая в конце.
3. `incoming` — все дорожки, ждавшие этот hash.
4. Все `incoming` освобождаются: слитые линии заканчиваются на коммите.
5. Первый родитель занимает дорожку коммита (`out`).
6. Остальные родители: если родитель уже ждёт в какой-то дорожке — туда рисуется `branch`; иначе берётся свободная дорожка (или новая), и родитель записывается в неё.
7. Сегменты: `pass` для всех занятых дорожек вне `incoming`; `merge` из каждой `incoming` в дорожку коммита (кроме самой дорожки); `in` если коммит продолжал дорожку; `out` при наличии первого родителя; `branch` для остальных родителей.
8. Хвостовые `undefined` срезаются, `maxLanes` обновляется по `before.length` и текущей длине, строка пушится с цветом.

### Инварианты

- Номер дорожки, однажды выданный, не меняется: две строки рисуют одну дорожку на одной и той же x-координате.
- `pass` занимает всю высоту строки, поэтому линии соседних строк стыкуются без зазора.
- `merge` идёт сверху в точку коммита, `branch` — из точки вниз.
- `maxLanes` ≥ числа дорожек любой строки, включая строки до срезания хвоста.

## `GraphView.tsx`

- `LIMIT = 100`, `CLOCK_MS = 60_000`.
- Клиент: `const git = ctx.main(GitLog)`.
- Директория: `props.session.directory`, иначе `props.session.project?.worktree`.
- Состояние: `all` (по умолчанию `true`), `commits`, `hasMore`, `error`, `loading`, `loaded`, `now`.
- `graph = createMemo(() => layoutLanes(commits()))`, `width = graph().maxLanes * LANE_WIDTH`.
- `generation` и `AbortController` отменяют устаревшие страницы; `fetched` считает сырые коммиты, полученные от git, включая отброшенные дубликаты, чтобы следующий `--skip` не перекрывал предыдущую страницу.
- `load(reset)`: при первом запросе сбрасывает список, `fetched`, ошибку и `loaded`; вызывает `git.log({ directory, all, limit: LIMIT, skip: reset ? 0 : fetched }, { signal })`. Ответ устаревшей генерации игнорируется. Ошибка сохраняет уже загруженную страницу и «Load more» доступен для повтора.
- **Дедупликация:** при дозагрузке коммиты фильтруются по `hash` против уже показанных: репозиторий меняется между страницами, и `--skip` может вернуть уже показанный коммит; остаётся первая копия.
- Эффект на `[visible(), directory(), all()]`: при видимости грузит первую страницу заново, при скрытии увеличивает генерацию и прерывает запрос, чтобы поздняя страница не заполняла невидимый вид.
- **Часы:** эффект `on(visible, ...)` обновляет `now` раз в минуту, только пока вкладка видима, и очищает интервал в `onCleanup`. `relativeTime` кеширует `Intl.RelativeTimeFormat` по локали.
- `onCleanup` прерывает запрос. Строки рисуются `Index` по `graph().rows`, сегменты и refs — `For`.

См. также [[Architecture/GUI-Runtime]], [[Architecture/Data-Sources]], [[Engineering/Git-Status-Aggregation]], [[Engineering/Reactivity-Patterns]], [[Features/Graph-Tab]], [[Decisions/Main-Process-Git]].
