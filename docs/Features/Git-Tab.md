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
- `createLatest` вызывает `ctx.client.vcs.status({ location: { directory } }, { signal })`; ключ включает счётчики `refresh` и `pollTick`, поэтому повторный запрос идёт для той же директории.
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

Сервер 2.5.1 не публикует `file.edited`/`filesystem.changed` на обычные правки файлов (upstream TODO), поэтому дерево обновляется по событиям шага: `GitView` слушает `session.step.ended` и `session.step.failed` (`event.data.files`, `event.location?.directory`), чистая `stepTouchesWorktree` (`panel/file-events.ts`) решает, относится ли событие к показанному worktree, и после дебаунса 300 мс перезапрашиваются VCS-статусы и перечитывается кеш листинга. `stepTouchesWorktree` разрешает относительные пути от директории события или от worktree, сравнивает по границам сегментов и поддерживает вложенные worktree и `..`.

Подписка `subscribeFileEvents` остаётся на будущее: оба имени (`file.edited`, `filesystem.changed`) слушаются, и когда сервер начнёт их публиковать, изменённая директория и её закешированные предки будут инвалидироваться (показанные при видимой вкладке перечитываются сразу, свёрнутые сбрасываются и загрузятся при раскрытии).

Внешние правки (редактор, сборка) без серверного события наблюдаются опросом: пока вкладка Git видима, документ не скрыт и автообновление включено, статусы и кеш листинга дерева обновляются раз в выбранный интервал (по умолчанию 3 с, см. «Настройки»). Скрытая вкладка или окно не опрашиваются: `visibilitychange` переключает условие, `createPoll` (`panel/poll.ts`) создаётся в эффекте только под это условие, а `onCleanup` снимает таймер при его смене или выключении автообновления. Опрос не перезапрашивает открытый diff: счётчики разделены (`pollTick` против `refresh`), diff обновляется только по ручному refresh и событиям.

## Маркеры и суммы

- Файл: буква `A`/`M`/`D` и две `AnimatedChange` — `+additions` и `−deletions`.
- Папка: те же счётчики для суммарных значений `directoryTotals`: каждый изменённый файл добавляет свои additions/deletions всем родительским сегментам пути (`src/gui/x.ts` учитывается в `src` и `src/gui`).
- Файл без изменений приглушён (`data-muted`).

`AnimatedChange` анимирует обновление: новое число вспыхивает, старое улетает вверх и гаснет; невидимый placeholder держит ширину. `identity` (путь строки) сбрасывает счётчик без анимации, если строка переиспользована для другого файла после вставки/удаления. Исчезнувший маркер запоминается в модульном LRU (2000 записей по identity+prefix), поэтому вернувшийся счётчик с известным прежним значением играет мягкую entering-анимацию `ow-delta-enter` (`@keyframes ow-delta-appear`); первое появление показывается без анимации. Ноль не рисуется; при `prefers-reduced-motion` анимации отключаются.

## Diff

Клик по файлу выбирает его; повторный клик по тому же файлу закрывает diff (`selectedFile() === path ? undefined : path`), кнопка `panel.closeDiff` делает то же.

- Запрос идёт только при видимой вкладке и выбранном файле; ключ включает директорию, файл и `refresh`.
- `ctx.client.vcs.diff({ location: { directory }, mode: "working", untracked: "files" }, { signal })`, из ответа берётся запись с нормализованным относительным путём.
- Подвал показывает путь, чип статуса и счётчики из `changes`, строки патча (`diffLines`: add/delete/hunk/meta/context).
- Состояния: `panel.loading`, `panel.diffUnavailable`, текст ошибки.

## Live-обновления и refresh

- Файловое событие или `session.step.ended`/`session.step.failed` с файлами в показанном worktree → `scheduleRefresh` (300 мс) → `refresh++`: перечитываются статусы, дерево и открытый diff.
- Пока вкладка видима, документ не скрыт и автообновление включено, раз в `gitRefreshInterval(gitRefreshMs)` (по умолчанию 3 с) `pollTick++`: перечитываются статусы и закешированные директории дерева, открытый diff не трогается. Интервал и переключатель читаются из settings store реактивно: смена интервала пересоздаёт опрос, выключение автообновления убирает его совсем (события шага и ручной refresh продолжают работать).
- `vcs.branch.updated` → проверка вложенности пути в обе стороны → `scheduleResync` (300 мс): `source.refresh()`, `vcs.invalidate({ directory })`, сброс отметки о sync, `syncAttempt++`, затем `refresh++`.
- `worktree.updated` с чужим `projectID` игнорируется; иначе немедленный `resync()` + `scheduleRefresh()`.
- Кнопка `panel.refresh` отменяет отложенный resync и делает всё сразу.
- Сам `vcs.sync({ directory })` выполняется через `createKeyed` только при видимой вкладке, с ограниченными повторами (`createSyncRetries`).

## Настройки

Секция **Settings → «Auto-refresh the git tree»** во вкладке Settings виджета (`SettingsView`, `src/gui/settings/SettingsView.tsx`):

- `ctx.ui.Switch` (`settings.gitRefresh`, подсказка `settings.gitRefreshHint`); при включении под ним появляется нативный `select` (`settings.gitRefreshInterval`) с вариантами из `GIT_REFRESH_PRESETS` и подписями `<n>{t("duration.s")}` (`1 с`, `3 с`, `5 с`, `10 с`).
- Значения хранятся в `Store.global` `settings` (`src/gui/settings/store.ts`): `gitAutoRefresh?: boolean` и `gitRefreshMs?: number`. Оба поля опциональны, поэтому сохранение, сделанное до их появления, всё ещё разбирается.
- `gitAutoRefreshEnabled(saved)` считает отсутствие значением по умолчанию: автообновление включено, пока не сохранён явный `false`.
- `gitRefreshInterval(saved)` округляет сохранённое значение до целой секунды и возвращает его, если оно конечное и лежит в `[GIT_REFRESH_MIN_MS, GIT_REFRESH_MAX_MS]`; иначе возвращает `GIT_REFRESH_DEFAULT_MS`. Константы: `GIT_REFRESH_DEFAULT_MS` = 3000, `GIT_REFRESH_MIN_MS` = 1000, `GIT_REFRESH_MAX_MS` = 60000, `GIT_REFRESH_PRESETS` = 1000/3000/5000/10000.

## Состояния

| Состояние | Что видно |
| --- | --- |
| Загрузка | `panel.loading` в шапке и/или в списке, пока `waiting` |
| Ошибка статусов | Строка `panel.statusError: <message> (panel.retry)`; клик повторяет |
| Пусто | `noChanges` |
| Ошибка worktree | `panel.worktreesError: <message>`, дерево при этом работает с локальным списком |
| Diff | Строки патча, `panel.loading`, `panel.diffUnavailable` или ошибка |

См. также [[Features/Side-Panel]], [[Features/Floating-Widget]], [[Architecture/Data-Sources]], [[Engineering/Git-Status-Aggregation]], [[Engineering/Worktree-Matching]], [[Engineering/Reactivity-Patterns]], [[Reference/Client-Methods]], [[Reference/Data-and-Events]].
