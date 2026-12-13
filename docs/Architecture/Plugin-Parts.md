---
tags:
  - architecture
  - packaging
aliases:
  - Части плагина
  - Plugin parts
---

# Части плагина

Плагин OpenCode — это один пакет, у которого могут быть серверная часть, TUI-часть, GUI-часть, RPC-контракт или любая их комбинация. Каждая часть — отдельный экспорт пакета, а SDK у всех частей один: `@opencode/plugin`.

## Части по документации хоста

| Часть | Экспорт | SDK | Где выполняется | Что даёт |
| --- | --- | --- | --- | --- |
| Server | `.` или `./server` | `@opencode/plugin` | в сервере OpenCode | инструменты, хуки, интеграции, команды, агенты |
| TUI | `./tui` | `@opencode/plugin/tui` | в терминальном интерфейсе | команды, маршруты, слоты, рендереры Markdown |
| GUI | `./gui-experimental` | `@opencode/plugin/gui` | в OpenCode Desktop: `setup` в каждом окне, `main` в main-процессе Electron | панели, команды, страницы настроек, слоты, стили, Ipc |
| RPC | `./rpc` | контракт | реализует серверная часть, вызывают другие части и клиенты | типизированные методы и события между частями |

> [!note] Разные имена
> `./gui-experimental` — имя части в пакете плагина. SDK, который она импортирует, называется `@opencode/plugin/gui`. Это разные пространства имён: экспорт пакета и подпуть SDK.

## Что объявляет OpenWibe

`package.json` пакета `openwibe` (`0.1.0`, `"type": "module"`):

```json
{
  "exports": { "./gui-experimental": "./dist/gui-experimental.cjs" },
  "files": ["dist"],
  "dependencies": { "@opencode/plugin": "^2.5.1" },
  "peerDependencies": { "effect": "^4.0.0" }
}
```

- Единственный экспорт — GUI-часть. Нет `.`/`./server`, `./tui` и `./rpc`.
- `dist/` не хранится в репозитории: бандл собирается `vite build` с пресетом `gui()`, по умолчанию из `src/gui.tsx` в `dist/gui-experimental.cjs`.
- `effect` — peer dependency, его даёт хост. `@opencode/client`, `solid-js`, `vite`, `vite-plugin-solid`, `typescript` и `@types/*` — dev-зависимости для сборки, типов и тестов.

## Как OpenCode находит плагин

- Плагины перечисляются в `plugins` файла `opencode.json(c)`. OpenCode Desktop читает GUI-части только из **глобального** конфига `~/.config/opencode/opencode.json(c)`, а не из проектного.
- Одна запись загружает все части пакета: TUI берёт TUI-части, Desktop — GUI-части.
- Локальная директория с `package.json`, где есть `name` и `exports`, резолвится через них, как опубликованный пакет. Без них хост ищет в корне файлы `server` (иначе `index`), `tui`, `rpc` и `gui-experimental.cjs` (или `.js`).
- README проекта предлагает добавить абсолютный путь директории в `plugins`:

```jsonc
{
  "plugins": ["C:/projs/OpenWibe"]
}
```

## Id плагина

GUI-часть не объявляет `id`: хост даёт ей id плагина, и он читается как `ctx.id`. Для пакета без серверной части это имя пакета (`openwibe`); у локальной директории без `name` — имя директории. TUI-часть объявляет собственный id, серверная — свой.

Хост добавляет префикс к id, которые создаёт плагин:

- команды: `openwibe.open-panel`, `openwibe.toggle-widget`;
- ключи панелей: `openwibe:wibe`, вкладки `openwibe:agents`, `openwibe:git`, `openwibe:graph`;
- сохранённые ключи: `plugin.openwibe.<key>` (OpenWibe объявляет store `widget`).

> [!warning] Только глобальный конфиг
> Если указать плагин в проектном `opencode.json(c)`, GUI в Desktop не появится. Это ограничение хоста, а не OpenWibe.

> [!tip] См. также
> [[Architecture/Overview]] — общая картина; [[Architecture/GUI-Runtime]] — что именно выполняется из GUI-части; [[Reference/Host-API-Cheatsheet]] — шпаргалка по API.
