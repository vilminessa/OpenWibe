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

Окно не имеет доступа к файловой системе, поэтому историю git читает main-процесс Electron. Контракт объявлен в `graph/contract.ts`, реализация — в `graph/main.ts`, парсинг и раскладка — в `graph/log.ts` и `graph/lanes.ts`, push-состояние — в `graph/pushed.ts`, а вкладка Graph вызывает всё это через `ctx.main(GitLog)`.

## `contract.ts`

Effect-схемы описывают данные на границе процессов:

| Схема | Поля |
| --- | --- |
| `RefKindSchema` | `"head" \| "branch" \| "remote" \| "tag" \| "other"` |
| `GraphRefSchema` | `name`, `kind`, `ahead?`, `behind?` |
| `CommitSchema` | `hash`, `parents: string[]`, `author`, `time: number`, `refs: GraphRef[]`, `subject`, `pushed?` |
| `LogPageSchema` | `commits`, `hasMore`, `error?`, `remotes?`, `selectedRemote?`, `fetchedAt?`, `fetchError?`, `hasRemotes?` |
| `LogQuerySchema` | `directory`, `all`, `limit`, `skip`, `remote?`, `localOnly?`, `refresh?` |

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
const TIMEOUT_MS = 10_000       // чтение истории
const FETCH_TIMEOUT_MS = 15_000 // fetch по кнопке
const PUSH_TIMEOUT_MS = 3_000   // листинг remote-коммитов
const MAX_BUFFER = 8 * 1024 * 1024
```

`main` типизирован как `Plugin.MainSetup` и делает `ctx.provide(GitLog, { log(input, caller) { ... } })`.

### Запуск git

- `runGit(args, timeout, signal, env?)` оборачивает `execFile("git", args, options)` с массивом аргументов и **без shell**: директория, пробелы, кавычки и `;` не интерпретируются оболочкой. Опции: `encoding: "utf8"`, `timeout`, `maxBuffer`, `windowsHide: true`, `signal: caller.signal` (отмена из окна), при необходимости `env`. Результат `{ stdout, stderr, failure }` — ошибка не бросается.
- `runProcess(args, timeout, signal, env)` запускает `spawn` и собирает вывод вручную; на POSIX процесс идёт в своей группе (`detached`), чтобы `killTree` убил и потомков: `taskkill /T /F /PID` на Windows, `kill(-pid, "SIGKILL")` на POSIX. Это нужно fetch: его ssh или `git-remote-https` helper иначе держит пайпы открытыми. По таймауту и по signal процесс убивается, результат помечается `StoppedError` (`timeout`/`abort`).

### Ход запроса

1. Директория обрезается: пустая строка сразу даёт `{ commits: [], hasMore: false, error: "The directory is empty" }`.
2. `limit` и `skip` проходят через `clampLimit`/`clampSkip`.
3. `remotesOf`: `git -C <dir> remote`; ошибка листинга → пустой список.
4. `selectedRemote` принимается, только если он непустой, не начинается с `-` и есть в списке remote'ов: имя не может стать опцией git.
5. Fetch (только `refresh === true` и есть remote'ы): `git -c credential.interactive=false -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=10 -C <dir> fetch --prune --all` или `fetch --prune -- <remote>` с `GIT_TERMINAL_PROMPT=0`, `GIT_NO_LAZY_FETCH=1`, `GCM_INTERACTIVE=never`, `GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=5"`, таймаутом 15 с и убийством дерева процессов. Успех → `fetchedAt = Date.now()`; ошибка → `fetchError` и `fetchedAt` из `lastFetch`, чтобы не скрыть время последнего успешного fetch'а.
6. Без refresh `fetchedAt` = `lastFetch`: mtime файла `FETCH_HEAD`, найденного через `git rev-parse --git-path FETCH_HEAD` (у linked worktree свой).
7. Поля `extra` добавляются к любому ответу: `remotes`, `hasRemotes`, при наличии `selectedRemote`, `fetchedAt`, `fetchError`.
8. Если выбранный remote содержит glob-символы (`*`, `?`, `[`, `\`), его tips разрешаются точно через `remoteTips`: `for-each-ref refs/remotes` с фильтром по префиксу `refs/remotes/<remote>/`.
9. Аргументы строит `logArgs`. При `localOnly` в конец добавляется `--not --remotes` (все), `--not --remotes=<remote>` или `--not <точные tips>` (пустой набор tips ничего не исключает); revision-аргументы допустимы после опций формата.
10. Чтение истории: `runGit(args, TIMEOUT_MS, signal)`.
11. Ошибка не бросается наружу, а возвращается полем `error` страницы, чтобы окно показало состояние, а не unhandled rejection:
    - если `caller.signal.aborted` — git уже убит, ответ никто не читает: пустая страница без ошибки;
    - иначе запускается `unbornHead(directory, signal)`: `git -C <dir> rev-parse --verify --quiet HEAD`. Код выхода `1` означает, что HEAD ещё не указывает на коммит (пустой репозиторий), независимо от языка интерфейса git. Пустая история → пустая страница без ошибки;
    - остальные ошибки → `error: failureMessage(failure, stderr)`.
12. Успех → `parseLog(stdout, limit)`, затем параллельно `branchTracks` и push-статус; страница собирается `attachTracks` и `withPushStatus`.

### Ahead/behind

`branchTracks(directory, selectedRemote, names, signal)`:

- имена берутся только из refs страницы с kind `branch` и `head`;
- `git for-each-ref --format=%(refname:lstrip=2)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream:track) refs/heads/<name> …`;
- при выбранном remote остаются ветки, чей upstream-remotename совпадает; ветки без upstream и с `[gone]` пропускаются;
- пустой track = ветка на уровне upstream → `{ ahead: 0, behind: 0 }`; непустой неразобранный track не угадывается;
- `attachTracks` раскладывает результат по ref-бейджам страницы.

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

## `pushed.ts`

Push-вид поверх страницы истории; используется `main.ts` и `GraphView.tsx`.

```ts
interface PushStatus {
  complete: boolean   // листинг дошёл до конца или все нужные хэши найдены
  hasRemotes: boolean // в листинге был хоть один коммит
  found: ReadonlySet<string>
}
interface UpstreamTrack { ahead?: number; behind?: number; gone?: boolean }
```

- `remoteArgs(directory, remote?)` → `["-C", directory, "rev-list", "--remotes"]`, при выбранном remote `--remotes=<remote>`: push-состояние считается по этому remote.
- `remoteIsPattern(remote)`: fnmatch даёт смысл `*`, `?`, `[` и `\`, поэтому такое имя нельзя класть в `--remotes=`.
- `createPushMatcher(hashes)` читает stdout `rev-list` потоком: хранит только нужные хэши, склеивает строку, разорванную между чанками, понимает LF и CRLF. `done` = все нужные найдены → вызывающий может остановить git. `end(finished)` финализирует: последняя строка без перевода строки учитывается только при нормальном завершении (убитый поток мог обрезать хэш), `complete` = листинг завершён или всё найдено, `hasRemotes` = была хоть одна строка.
- `withPushStatus(page, status)`: найденный коммит получает `pushed: true`; ненайденный — `pushed: false` только если листинг полный и remote refs существуют; иначе отсутствие хэша ничего не доказывает, и поле не ставится. Остальные поля страницы, включая `error`, сохраняются.
- `parseUpstreamTrack(track)` разбирает `%(upstream:track)`: `[ahead 2, behind 1]`, `ahead 2`, `[behind 3]`, `[gone]`, пустую строку (ветка на уровне upstream). Скобки и пробелы опциональны; неизвестные части игнорируются.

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
- Состояние: `all` (по умолчанию `true`), `remote`, `localOnly`, `commits`, `hasMore`, `error`, `fetchError`, `loading`, `loaded`, `now`, `remotes`, `fetchedAt`, `hasRemotes`.
- `graph = createMemo(() => layoutLanes(commits()))`, `width = graph().maxLanes * LANE_WIDTH`. `activeRemote` — выбранный remote, пока он есть в `remotes`; `freshness = shortAge(now - fetchedAt)`; `localCount` = коммиты с `pushed === false`; `legend` = на странице есть и `true`, и `false`.
- `generation` и `AbortController` отменяют устаревшие страницы; `fetched` считает сырые коммиты, полученные от git, включая отброшенные дубликаты, чтобы следующий `--skip` не перекрывал предыдущую страницу.
- `load(reset, refresh = false)`: при первом запросе сбрасывает список, `fetched`, ошибку, `fetchError` и `loaded`; вызывает `git.log({ directory, all, limit: LIMIT, skip: reset ? 0 : fetched, remote?, localOnly?, refresh? }, { signal })`. Ответ устаревшей генерации игнорируется. Ошибка сохраняет уже загруженную страницу и «Load more» доступен для повтора. `refresh` (кнопка Fetch) всегда грузит первую страницу.
- Ответ страницы обновляет push-вид даже при ошибке истории: `remotes`, `hasRemotes`, `fetchedAt` (только когда он есть; после неудачного fetch'а это время последнего успешного, если `FETCH_HEAD` известен), `fetchError` (только когда он есть; reset его очищает).
- **Дедупликация:** при дозагрузке коммиты фильтруются по `hash` против уже показанных: репозиторий меняется между страницами, и `--skip` может вернуть уже показанный коммит; остаётся первая копия, а `mergeCommit` берёт из поздней `pushed` и `ahead`/`behind`, которых первой не хватало.
- Эффект на `[visible(), directory(), all(), remote(), localOnly()]`: при видимости грузит первую страницу заново, при скрытии увеличивает генерацию и прерывает запрос, чтобы поздняя страница не заполняла невидимый вид. Смена директории сбрасывает push-вид и выбранный remote.
- Эффект следит, что выбранный remote ещё есть в списке; иначе сбрасывает выбор.
- **Часы:** эффект `on(visible, ...)` обновляет `now` раз в минуту, только пока вкладка видима, и очищает интервал в `onCleanup`. `relativeTime` кеширует `Intl.RelativeTimeFormat` по локали, `shortAge` даёт возраст для строки свежести.
- Шапка: чип «Нет remote» при `hasRemotes === false`; иначе чипы remote'ов (`All remotes` и имена, если их больше одного), `Local only` (`aria-pressed`), строка свежести с Fetch, легенда в смешанном графе; ошибка fetch'а отдельной строкой с повтором.
- Строка коммита: маркер `PushMark` (залитая точка/кольцо, title и sr-only текст), refs с `↑N ↓N` и sr-only треком, subject, автор, время, hash.
- `onCleanup` прерывает запрос. Строки рисуются `Index` по `graph().rows`, сегменты и refs — `For`.

См. также [[Architecture/GUI-Runtime]], [[Architecture/Data-Sources]], [[Engineering/Git-Status-Aggregation]], [[Engineering/Reactivity-Patterns]], [[Features/Graph-Tab]], [[Decisions/Main-Process-Git]].
