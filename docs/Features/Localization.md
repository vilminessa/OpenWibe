---
tags:
  - feature
  - i18n
  - openwibe
aliases:
  - Локализация
  - Localization
---

# Локализация

Интерфейс OpenWibe переведён на английский (`en`) и русский (`ru`). Каталоги объявлены в `definition.ts`:

```ts
export const definition = Plugin.define({
  i18n: { en, ru },
  stores: { widget },
})
```

Хост передаёт тексты в `ctx.t(key)` и `ctx.plural(key, count)`.

## Каталоги

- `src/gui/i18n/en.ts` — источник истины: объект `as const`, из него выводится `MessageKey = keyof typeof en`.
- `src/gui/i18n/ru.ts` — `Record<MessageKey, string>`: тип не даст забыть ключ.

## Структура ключей

Ключи плоские, с точечными неймспейсами:

| Префикс | Что покрывает |
| --- | --- |
| `panel.*` | Панель, вкладки, состояния Git-вью |
| `graph.*` | Граф коммитов |
| `widget.*` | Виджет |
| `command.*` | Команды палитры |
| `subagents.running.*` | Плюрализованная подпись счётчика |

Без неймспейса остались короткие состояния `noAgents` и `noChanges`.

## Плюрализация

`ctx.plural("subagents.running", n)` выбирает форму по суффиксам:

```ts
"subagents.running.one": "{{count}} subagent running",
"subagents.running.other": "{{count}} subagents running",
```

В русском: «Работает {{count}} субагент» и «Субагентов работает: {{count}}». Плейсхолдер подставляет хост.

## Использование

```ts
ctx.t("panel.agents")
ctx.plural("subagents.running", total)
```

В коде `ctx.t` используется для заголовков вкладок, кнопок и состояний; `ctx.plural` — в счётчике, titlebar и заголовке обзора Agents.

## Тест

`src/gui/i18n/i18n.test.ts` проверяет:

1. отсортированные ключи `ru` совпадают с ключами `en`;
2. ни одно сообщение в обоих каталогах не пустое после `trim()`.

Тест входит в `bun test` (см. [[Engineering/Testing]]).

## Как добавить строку

1. Добавить ключ и английский текст в `en.ts`.
2. Добавить тот же ключ с русским текстом в `ru.ts` (тип `Record<MessageKey, string>` подскажет пропуск).
3. Использовать `ctx.t("новый.ключ")` или `ctx.plural(...)` для форм.
4. Запустить `bun run test`.

> [!note] Не всё локализуется каталогом
> Относительное время графа форматирует `Intl.RelativeTimeFormat` с локалью `ctx.locale.locale()`, а не строки из `en`/`ru`. Некоторые ключи объявлены, но сейчас не используются в коде (`panel.noWorktrees`, `widget.loading`).

> [!warning] Только два языка
> Других каталогов нет; интерфейс доступен только на `en` и `ru`.

См. также [[Features/Running-Subagent-Counter]], [[Features/Side-Panel]], [[Architecture/GUI-Runtime]], [[Engineering/Testing]], [[Reference/Glossary]].
