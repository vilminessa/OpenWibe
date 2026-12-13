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

История коммитов репозитория в виде lane-графа: дорожки, точки коммитов, refs, автор и относительное время. Данные читает main-процесс через Ipc и отдаёт окну страницами.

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

- Вход: `{ directory, all, limit, skip }`.
- Выход: `{ commits, hasMore, error? }`; коммит: `hash`, `parents`, `author`, `time`, `refs[{ name, kind }]`, `subject`.
- `kind` ref'а: `head`, `branch`, `remote`, `tag`, `other`.

`GraphView` получает клиент `ctx.main(GitLog)`. Реализация в `src/gui/graph/main.ts` (main-процесс, см. [[Decisions/Main-Process-Git]]):

- `execFile("git", args)` с таймаутом 10 с, буфером 8 МБ, без shell и с signal вызывающего;
- пустая директория → страница с `error: "The directory is empty"`;
- git завершился ошибкой → проверка `git rev-parse --verify --quiet HEAD`: пустой репозиторий (unborn HEAD) даёт пустой граф без ошибки, иначе `error` из первой строки stderr или сообщения ошибки;
- отмена окна → пустая страница.

Аргументы (`logArgs`): `-C <dir> log --all|HEAD --date-order -n <limit+1> --skip <skip> --decorate=full --pretty=format:%H%x00%P%x00%an%x00%at%x00%D%x00%s%x1e`. `limit` зажимается в 1…1000 (по умолчанию 100), `skip` — не меньше 0. Запрашивается на один коммит больше, поэтому `parseLog` понимает `hasMore` и обрезает страницу.

## Загрузка и пагинация

- `LIMIT` = 100.
- `fetched` считает все полученные коммиты, включая отброшенные дубликаты, чтобы `--skip` следующей страницы не перекрывал предыдущую при движущемся репозитории.
- `load(reset)` увеличивает generation, отменяет прошлый `AbortController`, при `reset` очищает список, `hasMore`, ошибку и `loaded`, вызывает `git.log({ directory, all, limit, skip: reset ? 0 : fetched }, { signal })`. Ответы устаревших generation игнорируются.
- Ошибка страницы не стирает уже загруженное: показывается сообщение, а «Load more» (если была) повторяет запрос.
- При добавлении страницы коммиты дедуплицируются по `hash` (`Set` уже показанных): репозиторий мог сдвинуться между страницами.
- `Load more` (`graph.loadMore`) видна при `hasMore && !loading` и грузит следующую страницу.
- Эффект на `[visible, directory, all]` грузит первую страницу при показе; при скрытии generation увеличивается, запрос отменяется. `onCleanup` делает то же при размонтировании.
- Директория: `session.directory`, иначе `session.project?.worktree`; пустая директория не грузится.

## Переключатель all/current

Два чипа в шапке: `graph.all` («Все ветки», `git log --all`) и `graph.current` («Текущая ветка», `git log HEAD`). По умолчанию `all = true`. Смена значения перезапускает загрузку с нуля.

## Дорожки (lanes)

`layoutLanes(commits)` (`src/gui/graph/lanes.ts`) раскладывает коммиты от новых к старым:

- дорожка ждёт один hash; коммит занимает самую левую дорожку, которая его ждёт, или свободную для tip;
- первый родитель продолжает дорожку, остальные родители занимают существующую или свободную дорожку;
- если один hash ждут несколько дорожек, они сливаются в дорожку коммита;
- индексы дорожек не двигаются, поэтому два ряда рисуют одну дорожку на одном x.

Сегменты строки: `pass` (дорожка насквозь), `in` (сверху к точке), `out` (от точки вниз к первому родителю), `merge` (другая дорожка вливается в точку), `branch` (другой родитель уходит вниз). Цвет дорожки — `LANE_COLORS[lane % 8]`, у кривой сохраняется цвет линии, из которой она выходит.

Геометрия: `ROW_HEIGHT` = 26, `LANE_WIDTH` = 14, ширина SVG = `maxLanes * LANE_WIDTH`; колонка дорожек ограничена `MAX_GRAPH_WIDTH` = 140 px и при переполнении скроллится горизонтально без видимого скроллбара.

## Строка коммита

- refs: бейджи с `data-kind`; `head` зелёный, `remote` приглушён, `tag` с пунктирной рамкой; имя обрезается.
- subject с ellipsis.
- автор, относительное время и короткий hash (7 символов).

Время форматируется `Intl.RelativeTimeFormat` (locale из `ctx.locale.locale()`, `numeric: "auto"`) с единицами year…second; пока вкладка видима, `now` обновляется раз в 60 секунд (`CLOCK_MS`), при скрытии таймер снимается.

## Состояния

| Состояние | Что видно |
| --- | --- |
| Загрузка | `graph.loading` в шапке |
| Ошибка | `graph.error: <message>` |
| Пусто | `graph.empty`, когда страница загружена, не идёт загрузка и коммитов нет |
| Счётчик | Число загруженных коммитов в шапке |

См. также [[Features/Side-Panel]], [[Features/Floating-Widget]], [[Architecture/GUI-Runtime]], [[Engineering/Ipc-Git-Log]], [[Decisions/Main-Process-Git]], [[Reference/Host-API-Cheatsheet]].
