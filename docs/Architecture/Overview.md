---
tags:
  - architecture
  - openwibe
aliases:
  - Обзор архитектуры
  - Архитектура OpenWibe
---

# Обзор архитектуры

**OpenWibe** (`openwibe`, v0.1.0) — GUI-плагин для OpenCode Desktop (OpenCode V2): счётчик работающих субагентов по всему проекту, плавающий виджет и боковая панель с вкладками Agents, Git и Graph. Плагин собирается против экспериментального GUI API `@opencode/plugin/gui`.

> [!info] Ключевой факт
> Реализована только GUI-часть пакета. Серверной части, TUI-части и RPC-контракта нет (README: «OpenCode Desktop only: there is no server-side part, CLI or TUI integration»). Как части сочетаются в одном пакете, см. [[Architecture/Plugin-Parts]].

## Слои решения

| Слой | Где | Что делает |
| --- | --- | --- |
| Точка входа | `src/gui.tsx` | `Plugin.define({ ...definition, setup, main })` |
| Декларации | `src/gui/definition.ts` | `i18n` (`en`, `ru`) и `stores` (`widget`) |
| Окно | `src/gui/window.tsx` | `setup`: `registerWidget`, `registerCounter`, `registerPanel`, `registerTabBadges` |
| Main-процесс | `src/gui/graph/main.ts` | `main`: предоставляет Ipc `GitLog` (`openwibe.gitlog`) |
| Контрибуции | `register-counter.tsx`, `register-panel.tsx`, `register-widget.tsx`, `tab-badges.tsx` | слоты, реестры, стили |
| Вью | `panel/AgentsView.tsx`, `panel/GitView.tsx`, `graph/GraphView.tsx`, `widget/WibeWidget.tsx` | интерфейс трёх вкладок и виджета |
| Логика | `counts.ts`, `subagents.ts`, `project.ts`, `worktrees.ts`, `git.ts`, `tab-match.ts`, `graph/lanes.ts`, `graph/log.ts` | чистые вычисления, покрытые тестами |

Структура каталогов описана подробно в `README.md` репозитория; карта `src/` — в [[Engineering/Code-Layout]].

## Два процесса

Файл `./gui-experimental` целиком оценивается и в окне, и в main-процессе Electron: окно запускает `setup`, main-процесс — `main`. В OpenWibe `setup` объявлен в `src/gui/window.tsx`, а `main` — в `src/gui/graph/main.ts`. Модули «чужого» процесса подменяются инертными заглушками, поэтому код каждого процесса держат внутри своего setup. Подробности о жизненном цикле, Solid, слотах и реестрах: [[Architecture/GUI-Runtime]].

## Откуда данные

Всё читается из реактивных данных сервера (`Data` из `@opencode/client/solid`): сессии, job'ы субагентов, проекты и worktree, VCS-статусы, списки файлов. Вью пересчитываются мемо при изменении store; единственный опрос — вкладка Git, которая раз в выбранный интервал (по умолчанию 3 с) перечитывает статусы и дерево, пока видима ([[Features/Git-Tab]]). Запросы через `ctx.client` выполняются по требованию, а git-история читается в main-процессе. Подробности и ограничения: [[Architecture/Data-Sources]].

## Сборка и поставка

- `vite.config.ts` подключает пресет `gui()` из `@opencode/plugin/gui/vite`.
- Результат — один CommonJS-бандл `dist/gui-experimental.cjs`, объявленный как экспорт `openwibe/gui-experimental`.
- Скрипты: `bun run build`, `bun run dev` (`vite build --watch`), `bun run typecheck`, `bun run test`.
- Установка: локальный плагин по абсолютному пути в глобальном `opencode.json(c)` (см. [[Architecture/Plugin-Parts]]).

## Ограничения

- Только OpenCode Desktop.
- GUI API экспериментальный и может меняться между релизами OpenCode.
- Бейджи на нативных вкладках сессий — DOM-интеграция по непубличной разметке хоста.
- Внешнее поведение (где реально рендерятся слоты, как выглядят живые данные) проверяется вручную в приложении; автотесты покрывают только чистую логику.
- Интерфейс доступен только на английском и русском.

Соседние заметки: [[Architecture/Plugin-Parts]], [[Architecture/GUI-Runtime]], [[Architecture/Data-Sources]]; индекс vault: [[OpenWibe]].
