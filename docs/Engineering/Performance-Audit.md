---
tags:
  - engineering
  - performance
  - audit
aliases:
  - Аудит производительности
  - Performance audit
---

# Аудит адаптивности и производительности

Аудит всего `src/gui/**` против типов хоста 2.5.1 и внутренностей клиента. Цель: убрать подвисания UI и переполнения на узких ширинах. Код аудита не меняет.

## Производительность: главные причины

> [!warning] Ключевой механизм
> `data.session.list()` в клиенте — один мемо, который сортирует ВСЕ сессии и пересчитывается на любое изменение session store (включая `session.usage.updated` на каждый LLM-шаг каждого агента). `data.job.list(sessionID)` читает весь job store и подписывается на все job'ы, а `jobWithin` ходит по цепочке `parentID`.

| Severity | Находка | Место | Исправление |
| --- | --- | --- | --- |
| Critical | Одна и та же агрегация считается в 6–10 реактивных местах на каждое событие (шапка Agents, label вкладки, titlebar, launcher, бейджи вкладок, StatsStrip) | `counts.ts`, `register-counter.tsx`, `register-panel.tsx`, `WibeWidget.tsx`, `tab-badges.tsx`, `StatsStrip.tsx` | Один общий memo-агрегат на generation `Data`, потребители фильтруют его |
| High | `job.list` по всем root-сессиям — O(R×J×depth) на вызов | `counts.ts:111-119,204-209`, `read.ts:48-51` | Один проход вместо C вызовов |
| High | `sessionTotals` хранит массивы участников → O(S×D) памяти | `session-totals.ts:61-69` | `members: string[]` → `sessions: number` |
| Medium-High | Скрытые вьюхи продолжают агрегировать | `AgentsView.tsx:72,208`, `register-counter.tsx:33`, `tab-badges.tsx:238-243` | Гейт `visible()` / `input.active`, возвращать пустой агрегат |
| Medium | Свой `setInterval` на каждый ActivityList | `AgentsView.tsx:389-390`, `clock.ts` | Один общий секундный clock на AgentsView |
| Medium-High | `tab-badges`: подписка на весь store + body-observer | `tab-badges.tsx:66-103,197-243` | Агрегат + узкое наблюдение + разделение entries/sync |
| Medium-High | GitView: полный working diff на каждый выбранный файл и refresh; дифф рендерится без виртуализации | `GitView.tsx:200-215,352-355` | Кэш на (directory, refresh), кап строк |
| Medium | GitTree: полная пересборка rows и ре-листинг на пачку file.edited | `GitTree.tsx:105-166,209-263` | Виртуализация, мемо по ревизии кэша |
| Medium | GraphView: O(C×L²) lanes и перерисовка всех строк на страницу | `GraphView.tsx:175,297-307`, `lanes.ts` | Инкрементальный layout, виртуализация |
| Medium | ResizeObserver → `getBoundingClientRect` → запись в глобальный Store | `WibeWidget.tsx:155-175,367-379,393-398` | rAF-троттлинг, ранний выход при закрытой/свёрнутой карточке |
| Medium | Повторная нормализация путей O(A×W) на событие | `worktrees.ts:9-19,38-52`, `counts.ts` | Кэш нормализации / нормализованные наборы в агрегате |
| Medium | Нет изоляции мемо по источникам; `topSessions` считается дважды | `StatsStrip.tsx`, `read.ts` | Общий memo, разделение по источникам |
| Low | Intl-форматтеры | `format.ts`, `GraphView.tsx` | Уже кэшированы — опровергнуто |
| Low | Утечки подписок/таймеров | `WibeWidget`, `GraphView`, `tab-badges`, `GitTree`, `GitView` | Не найдены; мелочи Set'ов ограничены данными |

## Адаптивность: главные находки

| Severity | Находка | Место |
| --- | --- | --- |
| High | Шапка виджета не влезает в 280px: `.ow-widget-head` без wrap, табы без `min-width:0`, заголовок `nowrap`, кнопки обрезаются `overflow:hidden` | `widget/style.ts:109-160`, `WibeWidget.tsx:454-501` |
| High | Строки агентов переполняются: имя агента и лейбл без ellipsis | `AgentsView.tsx:403-430` |
| Medium | Ветки/чипы в шапках без ellipsis | `AgentsView.tsx:296-300,367-369`, `GitView.tsx:227` |
| Medium | Gutter дерева растёт с глубиной и съедает имя | `tree-style.ts:58-94,152-162`, `GitTree.tsx:239-263` |
| Medium | GraphView: построчный горизонтальный скролл, точка коммита может быть вне видимой части | `graph-style.ts:83-98`, `GraphView.tsx:103-128` |
| Medium | Хардкод цветов ниже WCAG AA в одной из тем (`#c98a00` ≈ 2.6:1 на белом) | `GitView.tsx:27-31`, `GitTree.tsx:78-83`, `tree-style.ts`, `graph-style.ts` |
| Medium | Высота виджета может выйти за окно после уменьшения окна (клампится только x/y) | `widget/style.ts:16`, `WibeWidget.tsx:144-146` |
| Low | RTL не поддержан: `ctx.locale.direction()` не читается, физические `left/right` | `tree-style.ts`, `AgentsView.tsx`, `widget/style.ts` |
| Low | Смесь px/em, `font-size:13px` фиксирован; нет `tabular-nums` в диффе и хэше графа | `widget/style.ts:25`, `tree-style.ts:351-368`, `graph-style.ts:171` |
| Low | Mobile-чипы без переноса | `register-panel.tsx:39-49` |

## Приоритетный план

- **Фаза 0** — замеры baseline.
- **Фаза 1 (MVP, низкий риск)**: гейт видимости; `members[]` → число; общий clock; rAF-троттлинг ResizeObserver.
- **Фаза 2**: единый агрегат на generation `Data`; кэш рабочего диффа; сужение tab-badges.
- **Фаза 3**: виртуализация GitTree и GraphView, инкрементальный lanes, кэш нормализации.
- **Фаза 4 (параллельно)**: адаптивность 280px, ellipsis, gutter-лимит, общий скролл дорожек, тема-зависимые цвета, логические CSS-свойства, кламп высоты.

## Что мерить вживую

Сценарии: S1 много субагентов, S2 30+ worktrees, S3 1000+ сессий, S4 частые file.edited, S5 граф на 5 страниц, S6 ресайз/драг до 280px, S7 10 вкладок с бейджами, S8 всё скрыто.

Метрики: Long Tasks > 50ms и TBT в Performance panel Electron (baseline без плагина), счётчики вызовов агрегатов через временные `performance.mark`, JS heap и detached DOM через 10 минут, число запросов vcs/file.list, латентность pointermove → rAF при драге.

Критерий приёмки после оптимизации: в S1 нет long tasks > 50ms в установившемся режиме, пересчётов агрегата на событие = 1, heap не растёт монотонно в S3.

## Риски

- Общий мемо должен жить под owner'ом плагина и вытесняться при смене generation `Data`, иначе старый store не соберётся GC.
- Гейт `visible()` обязан пересчитывать значения при показе панели.
- Виртуализация GitTree не должна ломать `identity` в `AnimatedChange` (identity обязана оставаться путём строки).
- Кэш диффа требует инвалидации по `file.edited`/branch/worktree.
- RTL-перенос снапа трогает drag-математику `place.ts`.

См. также [[Engineering/Reactivity-Patterns]], [[Features/Agents-Tab]], [[Features/Stats]], [[Reference/Limitations]].
