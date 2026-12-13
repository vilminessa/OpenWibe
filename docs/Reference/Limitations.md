---
tags:
  - reference
  - limitations
aliases:
  - Ограничения
  - Known limitations
---

# Ограничения

Известные ограничения проекта и хоста. Часть из них — свойства экспериментального API, часть — следствия данных сервера, часть — сознательный scope.

## Хост и API

- **Экспериментальный GUI API.** `@opencode/plugin/gui` может меняться между релизами OpenCode; обновление хоста может сломать плагин. Плагин собран против `@opencode/plugin` ^2.5.1.
- **Solid 1.x рантайм хоста.** Окно получает Solid 1.x; в main-процессе Solid — инертная заглушка. Код использует одноаргументные эффекты, `solid-js/store` и `Index`, а не API Solid 2.x ([[Engineering/Reactivity-Patterns]]).
- **Хрупкая DOM-интеграция бейджей вкладок.** Селекторы вроде `header[data-slot="titlebar-v2"]` и `data-tab-key` не являются публичным API. После обновления Desktop бейджи могут перестать появляться или сопоставиться по заголовку; остальной плагин продолжит работать ([[Engineering/DOM-Tab-Integration]]).
- **GUI-плагин только из глобального конфига.** Desktop читает GUI-части из `~/.config/opencode/opencode.json(c)`, а не из проектного конфига ([[Architecture/Plugin-Parts]]).
- **Нет main-процесса на web.** В web-окружении каждый вызов `GitLog` отклоняется: git-история доступна только в Desktop ([[Decisions/Main-Process-Git]]).

## Scope

- **Только GUI-часть.** В пакете нет серверной части, TUI и RPC-контракта; поддерживается только OpenCode Desktop ([[Decisions/GUI-Only-Scope]]).
- **Только Desktop-приложение.** CLI и TUI интеграции нет; установка и проверка выполняются в OpenCode Desktop.

## Данные и UI

- **Директория субагента наследуется от родителя.** `location.directory` дочерней сессии не отражает фактический worktree запуска субагента. Активность не теряется, но привязка к worktree ограничена данными хоста ([[Architecture/Data-Sources]]).
- **Кумулятивные токены, нет истории.** Токены сессии кумулятивны; API не отдаёт usage за период, поэтому «за сегодня» или «за всё время» не выводится ([[Features/Stats]]).
- **Завершённые job'ы исчезают.** Store содержит только актуальные job'ы, поэтому время и детали завершённых недоступны ([[Features/Stats]]).
- **Titlebar label только по hover.** Число в `label` пилюли `subagents` хост показывает при наведении; `title` служит подсказкой ([[Features/Running-Subagent-Counter]]).
- **Данные грузятся только для видимых вкладок.** Статусы, дерево, список worktree и граф запрашиваются, пока вкладка видима; это поведение, а не ошибка ([[Features/Side-Panel]]).

## Локализация

- **Только `en` и `ru`.** Других языков интерфейса нет; каталоги объявлены в `definition.ts` ([[Features/Localization]]).

## Проверка

- **Автотесты покрывают только чистую логику.** Внешнее поведение (где реально рендерятся слоты, как выглядят живые данные сервера) проверяется вручную в приложении; DOM, хост и сеть в тестах не участвуют ([[Engineering/Testing]]).

См. также [[Architecture/Overview]], [[Reference/Host-API-Cheatsheet]], [[Reference/Data-and-Events]], [[Reference/Glossary]], [[Decisions/DOM-Integration-for-Tab-Badges]], [[Decisions/GUI-Only-Scope]].
