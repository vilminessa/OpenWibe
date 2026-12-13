---
tags:
  - feature
  - git
  - openwibe
aliases:
  - Вкладка Git
  - Git tab
---

# Вкладка Git

Вкладка показывает изменения выбранного worktree: селектор worktree, сводку VCS-статусов, ленивое дерево файлов с маркерами A/M/D и diff выбранного файла. Работает и в боковой панели, и в виджете.

## Селектор worktree

`useWorktrees(ctx, session)` (`src/gui/panel/use-worktrees.ts`) объединяет:

- worktree, известные из проекта сразу (`collectWorktrees(projectSource(session))`: корень, `worktrees`, `sandboxes`);
- список сервера `ctx.client.worktree.list({ projectID })`, запрошенный только пока панель видима.

Список кешируется в модуле на 30 секунд (`WORKTREE_CACHE_MS`) по паре id сервера и проекта: повторное чтение переиспользует ответ, а уже летящий запрос разделяется. `refresh()` сбрасывает кеш и увеличивает generation. Ошибка списка не бросается: локальные worktree остаются, а ошибка показывается строкой `panel.worktreesError`.

`withCurrentWorktree(worktrees, session.directory)` ставит директорию сессии первой, если её не содержит ни один worktree. Выбранный worktree:

- выбор пользователя, если он сделан для этой же сессии (`pick.key === session.key`);
- иначе `matchWorktree(session.directory, choices) ?? session.directory`.

Чипы подписаны `worktreeLabel(root, candidate)` (путь относительно корня проекта), активный подсвечен. Клик по чипу сбрасывает выбранный файл. Ветка выбранного worktree читается из `vcs.info({ directory })?.branch.current`.

## Статусы и сводка

- Директория запроса идёт через `debounced(..., 120)`: быстрые переключения worktree не порождают запрос на каждый; при скрытой вкладке источник `undefined`.
- `createLatest` вызывает `ctx.client.vcs.status({ location: { directory } }, { signal })`; ключ включает счётчик `refresh`, поэтому повторный запрос идёт для той же директории.
- Результат чужой директории игнорируется (сравнение `normalizePath`), пока не пришёл ответ на текущую.
- `waiting` = запрос ещё идёт или debounce ещё не догнал выбранную директорию.
- `failed` = ошибка; файлы при этом считаются пустыми.
- `changes` — карта «относительный путь → `FileChange`» (`statusMap` + `relativePath`, затем `normalizeChanges` по нормализованным путям).
- `summary` (`aggregate`) считает файлы по статусам и суммы строк. В шапке: число added с буквой `A`, modified с `M`, deleted с `D` (цвета: added `#2e9e5b`, deleted `#d05050`, modified `#c98a00`) и `+additions −deletions`. Сводка видна, когда есть файлы.

## Дерево файлов

`GitTree` листает директории через `ctx.client.file.list({ location: { directory }, path }, { signal })`:

- корень грузится через `createKeyed`, когда вкладка видима и меняется директория (сравнение нормализованных путей);
- раскрытие директории грузит её, сворачивание лишь скрывает;
- кеш хранится в `createStore` по ключу из нормализованного worktree и пути;
- кнопка refresh перечитывает все закешированные директории показанного worktree;
- строки рендерятся `Index` (важна позиция, а не идентичность).

События файлов (`file.edited`, `filesystem.changed` через `subscribeFileEvents`) инвалидируют директорию изменённого файла и её закешированных предков: показанные при видимой вкладке перечитываются сразу, свёрнутые сбрасываются и загрузятся при раскрытии. События дебаунсятся на 300 мс.

## Маркеры и суммы

- Файл: буква `A`/`M`/`D` и две `AnimatedChange` — `+additions` и `−deletions`.
- Папка: те же счётчики для суммарных значений `directoryTotals`: каждый изменённый файл добавляет свои additions/deletions всем родительским сегментам пути (`src/gui/x.ts` учитывается в `src` и `src/gui`).
- Файл без изменений приглушён (`data-muted`).

`AnimatedChange` анимирует обновление: новое число вспыхивает, старое улетает вверх и гаснет; невидимый placeholder держит ширину. `identity` (путь строки) сбрасывает счётчик без анимации, если строка переиспользована для другого файла после вставки/удаления. Ноль не рисуется; при `prefers-reduced-motion` анимации отключаются.

## Diff

Клик по файлу выбирает его; повторный клик по тому же файлу закрывает diff (`selectedFile() === path ? undefined : path`), кнопка `panel.closeDiff` делает то же.

- Запрос идёт только при видимой вкладке и выбранном файле; ключ включает директорию, файл и `refresh`.
- `ctx.client.vcs.diff({ location: { directory }, mode: "working", untracked: "files" }, { signal })`, из ответа берётся запись с нормализованным относительным путём.
- Подвал показывает путь, чип статуса и счётчики из `changes`, строки патча (`diffLines`: add/delete/hunk/meta/context).
- Состояния: `panel.loading`, `panel.diffUnavailable`, текст ошибки.

## Live-обновления и refresh

- Файловое событие в показанном worktree → `scheduleRefresh` (300 мс) → `refresh++`: перечитываются статусы, дерево и открытый diff.
- `vcs.branch.updated` → проверка вложенности пути в обе стороны → `scheduleResync` (300 мс): `source.refresh()`, `vcs.invalidate({ directory })`, сброс отметки о sync, `syncAttempt++`, затем `refresh++`.
- `worktree.updated` с чужим `projectID` игнорируется; иначе немедленный `resync()` + `scheduleRefresh()`.
- Кнопка `panel.refresh` отменяет отложенный resync и делает всё сразу.
- Сам `vcs.sync({ directory })` выполняется через `createKeyed` только при видимой вкладке, с ограниченными повторами (`createSyncRetries`).

## Состояния

| Состояние | Что видно |
| --- | --- |
| Загрузка | `panel.loading` в шапке и/или в списке, пока `waiting` |
| Ошибка статусов | Строка `panel.statusError: <message> (panel.retry)`; клик повторяет |
| Пусто | `noChanges` |
| Ошибка worktree | `panel.worktreesError: <message>`, дерево при этом работает с локальным списком |
| Diff | Строки патча, `panel.loading`, `panel.diffUnavailable` или ошибка |

См. также [[Features/Side-Panel]], [[Features/Floating-Widget]], [[Architecture/Data-Sources]], [[Engineering/Git-Status-Aggregation]], [[Engineering/Worktree-Matching]], [[Engineering/Reactivity-Patterns]], [[Reference/Client-Methods]], [[Reference/Data-and-Events]].
