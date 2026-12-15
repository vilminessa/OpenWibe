---
tags:
  - engineering
  - testing
aliases:
  - Тестирование
  - bun test
---

# Тестирование

Тесты OpenWibe запускаются Bun'ом командой `bun test` (скрипт `bun run test`) и лежат рядом с исходниками: каждый `*.test.ts` импортирует свой модуль напрямую. DOM, хост и живое приложение в тестах не участвуют.

```sh
bun run test       # bun test
bun run typecheck  # tsc --noEmit
```

## Где лежат тесты

| Тест | Модуль |
| --- | --- |
| `src/gui/counts.test.ts` | `counts.ts` |
| `src/gui/subagents.test.ts` | `subagents.ts` |
| `src/gui/worktrees.test.ts` | `worktrees.ts` |
| `src/gui/git.test.ts` | `git.ts` |
| `src/gui/tab-match.test.ts` | `tab-match.ts` |
| `src/gui/tab-badge.test.ts` | `tab-badge.ts` |
| `src/gui/widget/place.test.ts` | `widget/place.ts` |
| `src/gui/panel/rows.test.ts` | `panel/rows.ts` |
| `src/gui/panel/debounce.test.ts` | `panel/debounce.ts` |
| `src/gui/panel/poll.test.ts` | `panel/poll.ts` |
| `src/gui/panel/sync-retry.test.ts` | `panel/sync-retry.ts` |
| `src/gui/panel/file-events.test.ts` | `panel/file-events.ts` |
| `src/gui/graph/log.test.ts` | `graph/log.ts` |
| `src/gui/graph/lanes.test.ts` | `graph/lanes.ts` |
| `src/gui/graph/pushed.test.ts` | `graph/pushed.ts` |
| `src/gui/i18n/i18n.test.ts` | `i18n/en.ts`, `i18n/ru.ts` |
| `src/gui/settings/store.test.ts` | `settings/store.ts` |

## Что покрыто чистой логикой

- **counts** (`counts.test.ts`) — `aggregateProject`, `readProjectCounts`, `aggregateGlobal`, `readGlobalCounts`: подсчёт только running-субагентов, дедупликация job'а по `jobID`, вложенные worktree, bucket `OUTSIDE_WORKTREE`, обход только корневых сессий, фильтр по `projectID`, отсутствие jobs API, независимость результата от порядка входа.
- **worktrees** (`worktrees.test.ts`) — `normalizePath` (регистр, разделители, хвостовые слэши, UNC, идемпотентность), `isPathInside` (границы сегментов, пустые пути), `matchWorktree` (самый длинный префикс), `collectWorktrees` (порядок и дедупликация).
- **git** (`git.test.ts`) — `statusMap`, `aggregate`, `relativePath`.
- **rows** (`rows.test.ts`) — 22 группы: метки и группировка агентов, `entryPath`/`entryRelative`/`resolvePath`/`fileInDirectory`/`treeEntryPath`/`cacheKeysForFile`, `directoryTotals`, `normalizeChanges`/`matchChange`, `statusLetter`, `deltaTransition`, `shouldReset`, `errorMessage`, `treeCells`/`treeChildGuides`, `diffLineKind`/`diffLines`.
- **lanes** (`lanes.test.ts`) — `layoutLanes`: линейная история, merge-коммиты, второй tip, octopus merge, инварианты дорожек.
- **log** (`log.test.ts`) — `logArgs` (аргументы без shell), клампы, `parseRefs`, `parseLog`, `failureMessage`.
- **pushed** (`pushed.test.ts`) — `remoteArgs` (все remote, один, пустой), `remoteIsPattern`, `createPushMatcher` (поток, CRLF, склейка хэша между чанками, ранний `done`, незавершённый листинг), `withPushStatus`, `parseUpstreamTrack`, `remoteStatus` (успешное завершение, ранний kill, пустой листинг, abort, timeout, ошибка запуска).
- **place** (`place.test.ts`) — `clampPosition`, `snappedX`, `centeredY`, `magnetX`, `snapThreshold`, `velocityX`, `throwSide`, `clampSize`.
- **sync-retry** (`sync-retry.test.ts`) — бюджет повторов на ключ, отдельные бюджеты ключей, возврат бюджета после успеха.
- **file-events** (`file-events.test.ts`) — `stepTouchesWorktree`: относительные пути от директории события или worktree, абсолютные пути, границы сегментов, вложенные worktree в обе стороны, `..` и выход за worktree, пустой список файлов, пустой выбранный worktree, независимая проверка событий серии.
- **debounce** (`debounce.test.ts`) — задержка и отмена pending-значения; единственный тест, которому нужны живые Solid-эффекты: он мокает `solid-js` клиентской сборкой и работает под `createRoot`.
- **poll** (`poll.test.ts`) — `createPoll` с подменёнными `schedule`/`cancel` (7 тестов): тики с интервалом, единственный таймер, остановка при выключении условия (и что poll, созданный выключенным, не стартует), идемпотентный `dispose` и `dispose` изнутри `fn`, исключение из `fn` не останавливает цикл.
- **tab-match** (`tab-match.test.ts`) — нормализация текста, точное совпадение, неоднозначность одинаковых заголовков.
- **tab-badge** (`tab-badge.test.ts`) — `tabBadgeCount`: число для найденной записи, ноль для известной вкладки-черновика, `undefined` для неразрешённой.
- **subagents** (`subagents.test.ts`) — `toActivities`: фильтр по `kind`, наличию дочерней сессии и известному статусу, перенос полей и директории.
- **i18n** (`i18n.test.ts`) — русский каталог содержит ровно ключи английского, ни одно сообщение не пустое.
- **settings** (`settings/store.test.ts`) — `SettingsSchema.decode` принимает пустое значение и сохранение без git-полей, разбирает `gitAutoRefresh`/`gitRefreshMs`; `gitAutoRefreshEnabled`: отсутствие и `true` = включено, `false` = выключено; `gitRefreshInterval`: дефолт для отсутствующего значения, округление до целой секунды (1500 → 2000, 1234 → 1000), границы 1000 и 60000, дефолт для значений вне диапазона и для `NaN`/`Infinity`.

## Что не тестируется без DOM и живого приложения

Автотестами не покрыты:

- все TSX-вью и контрибуции: `register-counter.tsx`, `register-panel.tsx`, `register-widget.tsx`, `widget/WibeWidget.tsx`, `panel/AgentsView.tsx`, `panel/GitView.tsx`, `panel/GitTree.tsx`, `panel/AnimatedChange.tsx`, `graph/GraphView.tsx`, `tab-badges.tsx`, `components/SubagentBadge.tsx`;
- `graph/main.ts` (реальный запуск `git` через `execFile`/`spawn`) и `graph/contract.ts`;
- `panel/use-worktrees.ts` (сетевой кеш), `panel/use-panel.ts`;
- `widget/store.ts`, `widget/style.ts`, `panel/tree-style.ts`, `graph/graph-style.ts`, `tab-style.ts`;
- `project.ts` напрямую (его `projectSource` проверяется через ре-экспорт из `rows.ts`), `definition.ts`, `window.tsx`, `gui.tsx`.

Причина одна: это рендеринг, DOM-интеграция или сетевые вызовы хоста. Их поведение проверяется вручную в приложении; README прямо фиксирует, что автотесты покрывают только чистую логику. Подробности о DOM-части: [[Engineering/DOM-Tab-Integration]].

## Философия

Тесты проверяют **чистые функции на фикстурах**:

- данные сервера подменяются минимальными объектами, удовлетворяющими интерфейсам (`CountsData`, `SubagentJobLike`);
- история коммитов задаётся массивами `LaneCommit`, вывод git — строками с разделителями `\x00` и `\x1e`;
- пути проверяются на Windows-форме (`C:\…`, UNC, разный регистр), потому что приложение используют на Windows;
- никакого jsdom, снапшотов и моков хоста: если функцию нельзя проверить без DOM, она относится к «не тестируется» выше.

Такой набор быстрый и детерминированный, но он не ловит поломки разметки хоста и реальных данных сервера.

См. также [[Engineering/Build-and-Dev]], [[Engineering/Code-Layout]], [[Architecture/Overview]], [[Reference/Limitations]].
