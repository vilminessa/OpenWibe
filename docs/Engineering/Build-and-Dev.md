---
tags:
  - engineering
  - build
  - vite
aliases:
  - Сборка
  - Build and Dev
  - Vite-пресет
---

# Сборка и разработка

GUI-часть OpenWibe собирается Vite в один CommonJS-бандл `dist/gui-experimental.cjs`, который пакет отдаёт как экспорт `openwibe/gui-experimental`. Собственных настроек Rollup у проекта нет: весь билд описывает пресет `gui()` из `@opencode/plugin/gui/vite`.

## `vite.config.ts`

```ts
import { gui } from "@opencode/plugin/gui/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [gui()],
})
```

`tsconfig.json` включает `vite.config.ts` в проверку (`"include": ["src", "vite.config.ts"]`) вместе с `src`.

## Что делает пресет `gui()`

`gui(options?)` возвращает массив Vite-плагинов: `solid()` из `vite-plugin-solid` и собственный плагин `opencode-gui` с `enforce: "pre"`.

| Настройка | Значение по умолчанию | Источник |
| --- | --- | --- |
| Точка входа | `src/gui.tsx` | `options.entry` |
| Выходной файл | `dist/gui-experimental.cjs` | `options.outFile` |
| `build.outDir` | каталог выходного файла (`dist`) | пресет |
| `build.emptyOutDir` | `false` | пресет |
| `build.lib.formats` | `["cjs"]` | пресет |
| `build.lib.fileName` | имя выходного файла | пресет |
| `rollupOptions.output.exports` | `"named"` | пресет |
| `rollupOptions.output.inlineDynamicImports` | `true` | пресет |

`emptyOutDir: false` означает, что старые файлы в `dist/` не удаляются перед сборкой.

## Внешние модули

Плагин `resolveId` помечает внешними (`{ id: source, external: true }`):

- модули, которые приложение предоставляет плагину (список из `pluginSharedModules` и `pluginWindowModules`):

  `effect`, `@opencode/plugin/gui`, `@opencode/plugin/gui/main`, `@opencode/plugin/rpc`, `@opencode/schema/rpc`, `@opencode/client`, `@opencode/client/effect`, `solid-js`, `solid-js/web`, `solid-js/store`, `@opencode/plugin/gui/file`, `@opencode/plugin/gui/review`, `@opencode/plugin/gui/browser`, `@opencode/client/solid`;

- `electron`;
- все Node-встроенные модули (`isBuiltin` из `node:module`), например `node:child_process`, который использует `src/gui/graph/main.ts`.

> [!important] Почему внешние
> Каждый предоставленный модуль должен быть экземпляром приложения, а не копией внутри бандла. Solid-реактивность и Effect работают только с одним экземпляром на процесс; вторая копия в бандле разорвала бы их контекст.

Самые важные для OpenWibe внешние импорты: `solid-js`, `solid-js/store`, `solid-js/web`, `@opencode/plugin/gui`, `effect` и `node:child_process`.

## Запрещённые импорты

Если строка импорта начинается с `effect/`, `solid-js/` или `@opencode/` и при этом её нет в списке предоставленных модулей, сборка падает с ошибкой `… is not a module the OpenCode app provides to plugin GUIs`. Проверяется именно подпуть с косой чертой:

```text
^(effect|solid-js|@opencode)\/
```

Например, запрещены `solid-js/h`, `effect/…` (кроме голого `effect`) и необъявленные подпути `@opencode/plugin/gui/…` или `@opencode/client/…`. Голые `solid-js`, `effect` и `@opencode/plugin/gui` разрешены, потому что перечислены в списке предоставленных.

## Скрипты

| Скрипт | Команда | Назначение |
| --- | --- | --- |
| `build` | `vite build` | разовая сборка бандла |
| `dev` | `vite build --watch` | пересобирает `dist/` при изменениях, Desktop подхватывает новый GUI |
| `typecheck` | `tsc --noEmit` | проверка типов без вывода |
| `test` | `bun test` | юнит-тесты (см. [[Engineering/Testing]]) |

`package.json` объявляет `"type": "module"`, но результат сборки — CommonJS-файл с расширением `.cjs`. `dist` входит в `files` пакета и не хранится в репозитории: после свежего checkout нужен `bun run build`.

## TypeScript

`tsconfig.json`:

- `"jsx": "preserve"` и `"jsxImportSource": "solid-js"` — JSX компилирует `vite-plugin-solid`, а tsc только проверяет;
- `"moduleResolution": "bundler"`, `"module": "ESNext"`, `"target": "ESNext"`;
- `"strict": true`, `"noEmit": true`, `"skipLibCheck": true`;
- `"verbatimModuleSyntax": true`, `"isolatedModules": true`;
- `"types": ["vite/client", "node"]`.

## Требования

- OpenCode Desktop с хостом GUI-плагинов, совместимым с `@opencode/plugin` ^2.5.1.
- Bun для установки, сборки и тестов.
- `effect` — peer dependency, его предоставляет хост; `@opencode/client`, `solid-js`, `vite`, `vite-plugin-solid`, `typescript` и `@types/*` стоят в devDependencies.

> [!note] Предупреждение Vite об `inlineDynamicImports`
> Пресет включает `inlineDynamicImports: true`, потому что приложение не загружает второй чанк. Vite может напечатать об этой опции предупреждение при сборке. Оно исходит из пресета, а не из конфигурации OpenWibe, и не означает ошибку проекта.

См. также [[Architecture/Overview]], [[Architecture/Plugin-Parts]], [[Engineering/Code-Layout]], [[Engineering/Testing]], [[Decisions/Main-Process-Git]].
