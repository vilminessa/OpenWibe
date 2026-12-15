---
tags:
  - feature
  - graph
  - git
aliases:
  - Вкладка Graph
  - Commit graph
---

# Вкладка Graph

История коммитов репозитория в виде lane-графа: дорожки, точки коммитов, refs, автор и относительное время. Данные читает main-процесс через Ipc и отдаёт окну страницами. Поверх истории — push-вид: какие коммиты уже есть в remote, ahead/behind веток, фильтр «только локальные» и fetch по кнопке.

## Данные: Ipc GitLog

Контракт `src/gui/graph/contract.ts`:

```ts
export const GitLog = Ipc.define({
  id: "openwibe.gitlog",
  methods: {
    log: { input: LogQuerySchema, output: LogPageSchema },
  },
})
```

- Вход: `{ directory, all, limit, skip, remote?, localOnly?, refresh? }`: какой remote выбран (нет поля — все), только ли локальные коммиты и делать ли fetch перед чтением.
- Выход: `{ commits, hasMore, error?, remotes?, selectedRemote?, fetchedAt?, fetchError?, hasRemotes? }`; коммит: `hash`, `parents`, `author`, `time`, `refs[{ name, kind, ahead?, behind? }]`, `subject`, `pushed?`.
- `kind` ref'а: `head`, `branch`, `remote`, `tag`, `other`.
- `pushed`: `true` — коммит есть в remote-tracking refs, `false` — только локальный, `undefined` — неизвестно. `ahead`/`behind` у ref'а ветки считаются от её upstream.

`GraphView` получает клиент `ctx.main(GitLog)`. Реализация в `src/gui/graph/main.ts` (main-процесс, см. [[Decisions/Main-Process-Git]]):

- чтение истории: `execFile("git", args)` с таймаутом 10 с, буфером 8 МБ, без shell и с signal вызывающего;
- fetch (только при `refresh`): `spawn git fetch --prune` с таймаутом 15 с, без интерактивных промптов (GIT_TERMINAL_PROMPT=0, credential.interactive=false, GCM_INTERACTIVE=never, ssh BatchMode/ConnectTimeout, http low-speed лимиты) и убийством дерева процессов (taskkill /T/F на Windows, kill(-pid) на POSIX);
- push-состояние: потоковый `git rev-list --remotes[=<remote>]` с таймаутом 3 с, ранним kill, когда все хэши страницы найдены, и отменой по signal; под `localOnly` не запускается;
- ahead/behind: `git for-each-ref` только по веткам, видимым на странице;
- пустая директория → страница с `error: "The directory is empty"`;
- git завершился ошибкой → проверка `git rev-parse --verify --quiet HEAD`: пустой репозиторий (unborn HEAD) даёт пустой граф без ошибки, иначе `error` из первой строки stderr или сообщения ошибки;
- отмена окна → пустая страница.

Аргументы (`logArgs`): `-C <dir> log --all|HEAD --date-order -n <limit+1> --skip <skip> --decorate=full --pretty=format:%H%x00%P%x00%an%x00%at%x00%D%x00%s%x1e`. `limit` зажимается в 1…1000 (по умолчанию 100), `skip` — не меньше 0. Запрашивается на один коммит больше, поэтому `parseLog` понимает `hasMore` и обрезает страницу. При `localOnly` в конец аргументов добавляется `--not --remotes` (или `--not --remotes=<remote>`; для glob-имени remote — точные tips).

## Загрузка и пагинация

- `LIMIT` = 100.
- `fetched` считает все полученные коммиты, включая отброшенные дубликаты, чтобы `--skip` следующей страницы не перекрывал предыдущую при движущемся репозитории.
- `load(reset, refresh = false)` увеличивает generation, отменяет прошлый `AbortController`, при `reset` очищает список, `hasMore`, ошибку, `fetchError` и `loaded`, вызывает `git.log({ directory, all, limit, skip: reset ? 0 : fetched, remote?, localOnly?, refresh? }, { signal })`. Ответы устаревших generation игнорируются. `refresh` грузит только первую страницу.
- Ошибка страницы не стирает уже загруженное: показывается сообщение, а «Load more» (если была) повторяет запрос.
- При добавлении страницы коммиты дедуплицируются по `hash`: репозиторий мог сдвинуться между страницами. Первая копия остаётся, но `mergeCommit` добирает из поздней то, чего у неё не было: `pushed`, `ahead`/`behind`.
- `Load more` (`graph.loadMore`) видна при `hasMore && !loading` и грузит следующую страницу.
- Эффект на `[visible, directory, all, remote, localOnly]` грузит первую страницу при показе; при скрытии generation увеличивается, запрос отменяется. `onCleanup` делает то же при размонтировании.
- Смена директории сбрасывает remote'ы, `fetchedAt`, `hasRemotes`, `fetchError` и выбранный remote: чужой репозиторий не показывает состояние предыдущего.
- Директория: `session.directory`, иначе `session.project?.worktree`; пустая директория не грузится.

## Переключатель all/current

Два чипа в шапке: `graph.all` («Все ветки», `git log --all`) и `graph.current` («Текущая ветка», `git log HEAD`). По умолчанию `all = true`. Смена значения перезапускает загрузку с нуля.

## Remote-чипы и фильтр Local only

- Remote'ы приходят со страницей (`remotes`). Пока их нет, шапка показывает чип «Нет remote» (`graph.noRemote`), а маркеры push-состояния не рисуются.
- При нескольких remote'ах видны чипы `All remotes` и по чипу на каждый remote (`aria-pressed`); выбранный передаётся в запрос полем `remote`. История режется по этому remote, а не объединяется с остальными. При одном remote чипы выбора не нужны.
- Чип `Local only` (`aria-pressed`) включает `localOnly`: страница содержит только коммиты, которых нет в remote-tracking refs выбранного remote (или всех).
- Исчезнувший remote сбрасывает выбор: чипы и запрос не расходятся.

## Свежесть и Fetch

- Строка свежести: `origin · fetched 3m ago` (или `All remotes · …`). Время `fetchedAt` — mtime `FETCH_HEAD` этого worktree; возраст тикает вместе с часами вкладки.
- Кнопка `Fetch` (`graph.fetch`) отправляет `refresh: true`: main-процесс делает `git fetch --prune` (по выбранному remote или по всем), и окно перезагружает первую страницу, потому что fetch меняет push-состояние везде.
- Ошибка fetch'а показывается отдельной строкой (`graph.fetchFailed`) с кнопкой повтора и не стирает историю: поле `fetchError` не валит страницу.

## Push-состояние

- Маркер коммита: залитая точка — `pushed: true`, кольцо — только локальный. При `undefined` маркер не рисуется; под `Local only` кольцо рисуется и без поля, потому что фильтр сам гарантирует локальность.
- У ref-бейджа ветки `↑N ↓N` от `ahead`/`behind` (нули скрыты), у счётчика загруженных коммитов суффикс `↑N` — сколько среди загруженных локальных.
- Легенда (● pushed / ○ local only) появляется только в смешанном графе, где есть оба состояния.
- Тексты маркеров и треков дублируются sr-only, чтобы состояние читалось не только цветом и формой.

## Дорожки (lanes)

`layoutLanes(commits)` (`src/gui/graph/lanes.ts`) раскладывает коммиты от новых к старым:

- дорожка ждёт один hash; коммит занимает самую левую дорожку, которая его ждёт, или свободную для tip;
- первый родитель продолжает дорожку, остальные родители занимают существующую или свободную дорожку;
- если один hash ждут несколько дорожек, они сливаются в дорожку коммита;
- индексы дорожек не двигаются, поэтому два ряда рисуют одну дорожку на одном x.

Сегменты строки: `pass` (дорожка насквозь), `in` (сверху к точке), `out` (от точки вниз к первому родителю), `merge` (другая дорожка вливается в точку), `branch` (другой родитель уходит вниз). Цвет дорожки — `LANE_COLORS[lane % 8]`, у кривой сохраняется цвет линии, из которой она выходит.

Геометрия: `ROW_HEIGHT` = 26, `LANE_WIDTH` = 14, ширина SVG = `maxLanes * LANE_WIDTH`; колонка дорожек ограничена `MAX_GRAPH_WIDTH` = 140 px и при переполнении скроллится горизонтально без видимого скроллбара.

## Строка коммита

- маркер push-состояния перед refs, если состояние известно.
- refs: бейджи с `data-kind`; `head` зелёный, `remote` приглушён, `tag` с пунктирной рамкой; имя обрезается. У ветки рядом `↑N ↓N` (нули скрыты), `title` содержит и трек.
- subject с ellipsis.
- автор, относительное время и короткий hash (7 символов).

Время форматируется `Intl.RelativeTimeFormat` (locale из `ctx.locale.locale()`, `numeric: "auto"`) с единицами year…second; пока вкладка видима, `now` обновляется раз в 60 секунд (`CLOCK_MS`), при скрытии таймер снимается.

## Состояния

| Состояние | Что видно |
| --- | --- |
| Загрузка | `graph.loading` в шапке |
| Ошибка | `graph.error: <message>` |
| Ошибка fetch | `graph.fetchFailed: <message>` и кнопка повтора; история остаётся |
| Пусто | `graph.empty`, когда страница загружена, не идёт загрузка и коммитов нет |
| Счётчик | Число загруженных коммитов в шапке; суффикс `↑N` — локальные |

См. также [[Features/Side-Panel]], [[Features/Floating-Widget]], [[Architecture/GUI-Runtime]], [[Engineering/Ipc-Git-Log]], [[Decisions/Main-Process-Git]], [[Reference/Host-API-Cheatsheet]].
