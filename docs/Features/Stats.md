---
tags:
  - feature
  - stats
  - design
aliases:
  - Статистика работы
  - Tokens and elapsed
---

# Статистика: оболочки, токены, время работы

Сводка работающих субагентов, фоновых оболочек, потраченных токенов и времени работы в вкладке **Agents**. Показывается строкой `StatsStrip` под глобальным счётчиком, общая для виджета и боковой панели.

> [!info] Решения (приняты при отсутствии пользователя)
> - Scope сводки — **глобальный по серверу**, как и крупный счётчик в шапке.
> - «Потраченные токены» = `input + output + reasoning + cache.read + cache.write`; разбивка — в `title` строки.
> - «Время работы» = элапсед от `time.started` (чистое busy-время API не отдаёт).
> - MVP-источник оболочек — `job.list(root)` (`JobShell`), как у агентов.

## Откуда данные

| Метрика | Источник | Формула |
| --- | --- | --- |
| Running-агенты | `data.job.list(rootID)` → `kind === "subagent" && status === "running"` | дедуп по `job.id` |
| Running-оболочки | тот же список → `kind === "shell" && status === "running"` | дедуп по `job.id` |
| Токены | `SessionInfo.tokens` по root-сессиям и поддереву | сумма поддерева, без двойного счёта |
| Стоимость | `SessionInfo.cost` по поддереву | USD, 2 знака |
| Время работы | `JobSubagent.time.started`, `JobShell.time.started` | `now - started` |

> [!warning] Ограничения
> - Токены кумулятивны по сессии: «за сегодня»/«за всё время» API не выводит.
> - Завершённые job удаляются из store: время завершённых недоступно.
> - `location.directory` субагента наследуется от родителя (см. [[Architecture/Data-Sources]]).
> - `job.list(sessionID)` уже покрывает поддерево, поэтому обходятся только root-сессии с дедупом по `jobID`.

## Форматирование

- Токены: `999`, `12.3k`, `1.2M` через `Intl.NumberFormat` (ru даёт `12,3k`); граничный тест `999 950 → 1M`.
- Деньги: `Intl.NumberFormat(locale, { style: "currency", currency: "USD" })`; `< $0.01` для малых.
- Длительность: максимум две единицы (`12s`, `4m 12s`, `1h 23m`, `2d 4h`) из i18n-юнитов.
- Все числа: `tabular-nums`, точное значение в `title`.

## Живое обновление

Счётчики и токены реактивны к `Data` (никакого polling). Время тикает `createClock` раз в секунду и только пока вкладка видима и есть running-работа; `now()` читается только в листовом тексте, не в агрегирующем мемо.

## Компоновка

```
● 3   ▣ 2   ⇅ 12.3k   $0.42   ⏱ 4m 12s     ← ow-stats (flex-wrap)
● 3  Агенты
▾ OpenWibe  C:/projs/OpenWibe  ⎇ main      ← проект
  ▾ C:/projs/OpenWibe                 ● 2 ▣ 1
    explore  Search the codebase…          · 45s
    build    Compiling…                · 2m 10s
    ▣ Оболочка                          · 12m 04s   ← команда в tooltip
```

## Фазы

1. **MVP**: `stats/format.ts`, `stats/tokens.ts`, `stats/session-totals.ts`, `stats/shells.ts`, `stats/read.ts`, `stats/clock.ts`, `StatsStrip`, элапсед в строках, i18n.
2. **Точность**: синк `data.shell` по видимым worktree, чипы проекта, разбивка токенов, чип текущей сессии из `background`.
3. **История**: вкладка Stats, бюджеты `usage.limits` («$X из $Y до даты»), исторические периоды только если API даст usage-историю.

## Риски

- Scope токенов (известные сессии) может расходиться со scope агентов (job-store).
- Не смешивать `cost(root)` (включает семью) с собственной суммой поддерева.
- Три источника оболочек расходятся между собой: одно число — один источник.
- 380px: `flex-wrap`, `min-width: 0`, ellipsis; иначе карточка виджета будет «прыгать» из-за `ResizeObserver` → `keepOnScreen`.

См. также [[Engineering/Subagent-Aggregation]], [[Architecture/Data-Sources]], [[Features/Agents-Tab]].
