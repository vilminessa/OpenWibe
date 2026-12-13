---
tags:
  - decision
  - dom
  - tabs
aliases:
  - DOM для бейджей вкладок
  - DOM integration for tab badges
---

# DOM-интеграция для бейджей вкладок

## Контекст

OpenWibe показывает число работающих субагентов прямо на нативных вкладках сессий. В API хоста 2.5.1 нет реестра лейблов shell-вкладок: вкладку нельзя объявить через `Slot` или `Style` и получить её содержимое как контрибуцию.

## Решение

`registerTabBadges` (`src/gui/tab-badges.tsx`) добавляет стиль `TAB_BADGE_STYLE` через `Style` и монтирует невидимый компонент `TabBadges` из слота `window.bottom` с `order: 200`. Компонент ничего не рендерит в свой слот: он находит узлы нативных вкладок в разметке приложения и вставляет в них собственный `span.ow-tab-badge[data-ow-badge]`.

Наблюдение ведётся `MutationObserver`, пачка мутаций склеивается в один `requestAnimationFrame`; опроса нет.

## Селекторы

| Константа | Селектор | Что это |
| --- | --- | --- |
| `TAB_ROOT` | `header[data-slot="titlebar-v2"]` | Корень titlebar |
| `TAB_LIST` | `[data-titlebar-tab-list]` | Полоса вкладок |
| `TAB_CONTAINERS` | `[data-slot="titlebar-tabs"]`, `[data-slot="vertical-tabs"]`, `[data-component="pinned-area"]` | Горизонтальная и вертикальная полосы, закреплённая область |
| `TAB_SLOT` | `[data-titlebar-tab-slot][data-tab-key]` плюс слоты внутри контейнеров | Слот одной нативной вкладки |
| `TAB_TITLE` | `[data-titlebar-tab-title]` | Текст заголовка вкладки |
| `BADGE` | `[data-ow-badge]` | Собственный бейдж плагина |

Полный разбор разметки и сопоставления — в [[Engineering/DOM-Tab-Integration]].

## Защита

- Меняется только собственный бейдж: `setBadge` ищет `:scope > [data-ow-badge]`, не трогает содержимое вкладки, её обработчики и кнопку закрытия.
- Бейдж `aria-hidden="true"`, с `pointer-events: none`; текст ограничен `99+`; при нуле или отсутствии данных он удаляется.
- Если у слота нет `data-tab-key`, вкладка сопоставляется по заголовку; при двух сессиях с одинаковым заголовком совпадение считается неоднозначным и бейдж не рисуется.
- Ошибки чтения данных дают `0`, а не ломают окно; `sync()`/`bind()` обёрнуты в `try/catch`, следующая мутация пробует снова.
- `onCleanup` отключает наблюдатели, отменяет кадр и удаляет все бейджи.

## Хрупкость

Разметка хоста не является публичным API. Селекторы `data-slot="titlebar-v2"`, `data-titlebar-tab-slot`, `data-tab-key` и другие могут исчезнуть после обновления OpenCode Desktop. Тогда бейджи перестанут появляться или сопоставятся по заголовку, а остальной плагин продолжит работать. Это осознанное ограничение ([[Reference/Limitations]]).

## Когда удалить

Интеграцию можно удалить, когда хост предоставит официальный API для лейбла или бейджа shell-вкладки: слот, реестр или поле контрибуции. Тогда `TabBadges`, селекторы и `TAB_BADGE_STYLE` заменяются обычной контрибуцией, а `MutationObserver` и title-fallback больше не нужны.

См. также [[Engineering/DOM-Tab-Integration]], [[Features/Native-Tab-Badges]], [[Reference/Host-API-Cheatsheet]], [[Reference/Limitations]], [[Architecture/GUI-Runtime]].
