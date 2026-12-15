---
tags:
  - engineering
  - solid
  - reactivity
aliases:
  - Реактивность
  - Solid-паттерны
---

# Паттерны реактивности

OpenWibe написан под Solid 1.x, который предоставляет окну хост. Правила простые: читать сигналы там, где от них зависит результат, не прятать чтение в мемо, которое переживёт свой источник, и убирать за собой подписки. Ниже — паттерны, реально встречающиеся в `src/gui`.

## `createMemo`

Мемо кеширует производное значение и пересчитывается при изменении прочитанных сигналов.

- `counts.ts` → `projectCounts(data, project)` читает оба аргумента через аксессоры, поэтому следует даже за заменой `ServerRef.data`.
- `AgentsView.tsx` → `global`, `total`, `activities`, `rows`, `projectIDs`, `rowOf`, `nested*`.
- `GitView.tsx` → `choices`, `selected`, `activeWorktree`, `statusResult`, `changes`, `summary`.
- `GraphView.tsx` → `graph` (`layoutLanes(commits())`) и `width`.
- `WibeWidget.tsx` → `total`; `GitTree.tsx` → `totals`, `rows`.

Мемо держит только вычисление. Если значение нужно один раз внутри эффекта или колбэка, его считают обычной функцией (см. ниже).

## Одноаргументный `createEffect`

В Solid 1.x нет массива зависимостей: эффект отслеживает всё, что прочитал синхронно в теле.

```ts
createEffect(() => {
  const next = source()
  ...
})
```

Так написаны `debounce.ts`, эффект синхронизации дочерних сессий в `AgentsView.tsx`, эффект `open` в `WibeWidget.tsx` и эффект, снимающий live-размер после сохранения. Эффект же пересоздаёт условный опрос: `GitView.tsx` создаёт `createPoll` (`panel/poll.ts`) с интервалом из settings store только пока вкладка видима, документ не скрыт и автообновление включено, а `onCleanup` внутри эффекта останавливает таймер при смене условия или интервала.

Когда нужен явный список зависимостей или отложенный первый запуск, используется `on(...)`:

```ts
createEffect(on(visible, (shown) => { ... }))                       // GraphView: часы
createEffect(on(() => [visible(), directory(), all(), remote(), localOnly()] as const, ...)) // GraphView: первая страница
createEffect(on(() => [state().x, state().y, ...] as const, ...))     // WibeWidget: keepOnScreen
createEffect(on(() => props.refresh, ..., { defer: true }))          // GitTree: перечитать кеш
createEffect(on(() => ({ identity, value }), ..., { defer: true }))  // AnimatedChange
```

> [!tip] Правило
> `on` не отменяет отслеживание внутри тела колбэка. Он задаёт только источник повторного запуска; всё, что колбэк прочитает дополнительно, тоже станет зависимостью.

## `createKeyed` и `createLatest`

Обе функции приходят из `@opencode/plugin/gui`.

- `createKeyed(source, fn, { otherwise?, equals? })` запускает `fn` в свежем владельце для каждого ключа; при смене ключа прошлый запуск уничтожается вместе со всем, что в нём зарегистрировано.
  - `GitTree.tsx` — листинг корня при `visible ? directory : undefined`, `equals` сравнивает нормализованные пути.
  - `AgentsView.tsx` — VCS-синхронизация worktree, ключ включает `retry()` и `data`.
  - `GitView.tsx` — синхронизация выбранного worktree, ключ `{ target, retry, attempt }`.
- `createLatest(source, fetch)` перезапускает запрос при смене источника, отменяет устаревшие и отдаёт `latest`, `loading`, `error`, не подвешивая рендер.
  - `GitView.tsx` — `vcs.status` и diff.
  - `use-worktrees.ts` — список worktree проекта.

Эти функции предпочтительнее ручных `createEffect` + `createSignal`: они следуют времени жизни плагина и сами чистят прошлый запуск.

## Чтение props в месте использования

`props` в Solid реактивны как геттеры. Их нельзя копировать в локальную переменную в начале компонента и нельзя превращать в снимок.

- `SessionSubagentBadge` читает `props.session` внутри аксессоров: `projectCounts(() => props.session.server.data, () => projectSource(props.session))`.
- `AgentsView` объявляет `const data = () => props.session.server.data` и читает это в мемо и эффектах.
- `GitView` хранит выбранный worktree вместе с ключом сессии (`{ key, directory }`) и сбрасывает выбор, когда `props.session.key` меняется.
- Вход слота `session` не копируется в начале: `register-panel.tsx` передаёт `props.session` во вью внутри `Show keyed`, а `AgentsTabLabel` читает сессию там, где рендерит.

## `Index` и `For`

- `Index` применяется, когда важна позиция строки, а не идентичность элемента: строки дерева `GitTree.tsx` и строки графа `GraphView.tsx`. Компонент строки переиспользуется, а значение читается как `row()`.
- `For` применяется, когда ключом служит само значение: список проектов (`projectIDs`), сегменты и refs графа, строки diff, чипы worktree.

Так как `For` пересоздаёт DOM при смене элементов, вью, которые часто перестраивают данные, рендерят по стабильному id, а сам объект читают внутри ребёнка: `projectIDs` + `rowOf` в `AgentsView`, `jobIDs` + `activityOf` в `ActivityList`, `nestedDirectories` + `nestedGroupOf` в `ProjectSection`. Это сохраняет клики и фокус.

## `createStore` из `solid-js/store`

Мелкое состояние, которое меняется точечно, хранится в store:

- `GitTree.tsx` → `cache` (записи директорий) и `expanded`;
- `AgentsView.tsx` → `collapsedProjects` и `collapsedWorktrees`.

Глобальное состояние виджета — не локальный store, а `Store.global` из SDK (`widget/store.ts`): одно значение на всё приложение, с `update((draft) => ...)`.

## Никаких мемо внутри перезапускаемых колбэков

Внутри `createKeyed`/`createLatest`-колбэка нельзя создавать мемо, которое захватывает входы этого запуска: колбэк перезапускается, а вместе с ним уничтожается весь его владелец. Поэтому:

- `GitView` в keyed-колбэке читает `sync.target` напрямую и запускает `vcs.sync`, а не мемоизирует запрос;
- `AgentsView` в keyed-колбэке перебирает `sync.directories` и вызывает `vcs.sync` для каждого;
- `tab-badges.tsx` в эффекте вызывает обычную функцию `collectEntries`, а не создаёт мемо на каждую вкладку.

Мемо создают на верхнем уровне компонента, где его время жизни совпадает с компонентом.

## Очистка подписок

Всё, что живёт дольше рендера, снимается в `onCleanup`:

- `GitView.tsx` — отписки от `vcs.branch.updated`, `worktree.updated`, `session.step.ended` и `session.step.failed`, `subscribeFileEvents`, слушатель `visibilitychange`, `dispose` опроса, таймеры refresh/resync;
- `GitTree.tsx` — `AbortController` для `file.list`, отписка от событий файлов, таймер склейки событий;
- `GraphView.tsx` — инкремент `generation`, `abort()` контроллера, `clearInterval` часов;
- `WibeWidget.tsx` — слушатели `window` (resize, pointermove/up/cancel, blur), `ResizeObserver`, `requestAnimationFrame`, таймер анимации;
- `tab-badges.tsx` — оба `MutationObserver`, отмена `requestAnimationFrame` и удаление всех бейджей;
- `debounce.ts` — `clearTimeout` при следующем значении и при уничтожении.

Тот же принцип для «чужих» данных: при смене `ServerRef.data` сбрасываются множества `synced`/`requested` в `AgentsView` и `GitView`, привязанные к старому store. Кеш списка worktree в `use-worktrees.ts` живёт отдельно: он ключуется парой сервер+проект и истекает через 30 секунд.

См. также [[Architecture/GUI-Runtime]], [[Engineering/Code-Layout]], [[Engineering/Subagent-Aggregation]], [[Engineering/DOM-Tab-Integration]].
