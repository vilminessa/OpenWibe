---
tags:
  - moc
  - openwibe
aliases:
  - Индекс vault OpenWibe
  - OpenWibe MOC
---

# OpenWibe

`openwibe` (v0.1.0) — GUI-плагин для OpenCode Desktop (OpenCode V2). Он показывает, сколько субагентов выполняется по всему проекту, и добавляет плавающий виджет и боковую панель с вкладками **Agents**, **Git** и **Graph**. Плагин собран против экспериментального GUI API `@opencode/plugin/gui`.

> [!note] Как читать этот vault
> Заметки самодостаточны и ссылаются друг на друга через `[[wikilinks]]`. Ссылки на ещё не созданные заметки в разделах **Features**, **Engineering**, **Decisions** и **Reference** — это план следующих партий; Obsidian покажет их как неразрешённые, пока файлы не появятся.

## Превью

![Превью интерфейса с демо-данными](assets/preview.jpeg)

Страница превью генерируется из реальных CSS-модулей: `bun examples/build-preview.ts` → `examples/preview.html`.

## Архитектура

- [[Architecture/Overview]] — что за проект и как он устроен целиком.
- [[Architecture/Plugin-Parts]] — части плагина, `package.json` и загрузка из `opencode.json(c)`.
- [[Architecture/GUI-Runtime]] — Solid 1.x, `Plugin.define`, слоты, реестры, контракты и stores.
- [[Architecture/Data-Sources]] — `Data`, события сервера, `ctx.client` и маршрутизация субагентов.

## Возможности (Features)

- [[Features/Running-Subagent-Counter]] — счётчик в заголовке сессии, в полосе панели и в titlebar.
- [[Features/Floating-Widget]] — плавающая карточка и launcher-pill.
- [[Features/Side-Panel]] — панель `wibe` как альтернативная точка входа.
- [[Features/Agents-Tab]] — обзор субагентов по проектам и worktree.
- [[Features/Stats]] — оболочки, токены, стоимость и время работы.
- [[Features/Git-Tab]] — выбор worktree, дерево файлов, VCS-маркеры и diff.
- [[Features/Graph-Tab]] — история коммитов полосами (lane graph), pushed/local по remote и ahead/behind.
- [[Features/Native-Tab-Badges]] — бейджи на нативных вкладках сессий.
- [[Features/Commands-and-Launchers]] — команды палитры и пункты меню «+».
- [[Features/Localization]] — i18n `en` / `ru`.

## Инженерия (Engineering)

- [[Engineering/Build-and-Dev]] — Vite-пресет `gui()`, `bun run build` / `dev`.
- [[Engineering/Testing]] — `bun test`, покрытие чистой логики.
- [[Engineering/Code-Layout]] — карта `src/`.
- [[Engineering/Reactivity-Patterns]] — мемо, эффекты, `createKeyed`, `createLatest`.
- [[Engineering/Subagent-Aggregation]] — `counts.ts`, `subagents.ts`, дедупликация job'ов.
- [[Engineering/Worktree-Matching]] — нормализация путей и выбор worktree.
- [[Engineering/Git-Status-Aggregation]] — `git.ts`, `rows.ts`, итоги `+add −del`.
- [[Engineering/Ipc-Git-Log]] — `GitLog`, git в main-процессе, fetch и push-состояние, парсинг и lane layout.
- [[Engineering/DOM-Tab-Integration]] — `MutationObserver` и селекторы хоста.

## Решения (Decisions)

- [[Decisions/GUI-Only-Scope]] — почему нет серверной части, TUI и RPC.
- [[Decisions/Widget-Beside-Panel]] — виджет как основной вход, панель рядом.
- [[Decisions/Global-Widget-Store]] — `Store.global` для позиции, размера и вкладки.
- [[Decisions/Main-Process-Git]] — git только в main-процессе через `Ipc`.
- [[Decisions/DOM-Integration-for-Tab-Badges]] — почему бейджи вкладок работают через DOM.

## Справочник (Reference)

- [[Reference/Host-API-Cheatsheet]] — шпаргалка по API `@opencode/plugin/gui`.
- [[Reference/Data-and-Events]] — поля `Data` и события сервера.
- [[Reference/Client-Methods]] — методы `ctx.client`, которые использует проект.
- [[Reference/Glossary]] — термины: сессия, root, субагент, worktree, sandbox, часть плагина.
- [[Reference/Limitations]] — ограничения проекта и хоста.

## Быстрые факты

| Что | Значение |
| --- | --- |
| Пакет | `openwibe` |
| Версия | `0.1.0` |
| Экспорт | `./gui-experimental` → `dist/gui-experimental.cjs` |
| SDK | `@opencode/plugin/gui` |
| Точка входа | `src/gui.tsx` |
| Id плагина | `openwibe` (имя пакета: серверной части нет) |
| Языки UI | `en`, `ru` |

`#moc` `#openwibe`
