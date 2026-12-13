---
tags:
  - decision
  - widget
  - panel
aliases:
  - Виджет рядом с панелью
  - Widget beside panel
---

# Виджет рядом с панелью

## Контекст

Сначала OpenWibe показывал счётчик и боковую панель `wibe` с вкладками. Позже появился плавающий виджет с теми же вью (CHANGELOG, Unreleased). Две поверхности могли бы конкурировать за одно место, но они разведены по ролям.

## Решение

- **Виджет** (`WibeWidget` из слота `window.bottom`) — основная поверхность: карточка поверх окна с вкладками Agents, Git и Graph и launcher-пилюлей, когда она закрыта.
- **Боковая панель** `wibe` (`region: "side"`, ширина 380) остаётся альтернативным входом: те же вкладки, но в хостовом layout сессии.

README: «Side panel ... kept as an alternative entry point»; CHANGELOG: «The side panel remains available as an alternative entry point next to the widget».

## Почему

- Виджет закрывает запрос на поверхность, которая всегда под рукой: он не привязан к открытой вкладке боковой области, не пропадает при смене сессии и показывает вкладку, выбранную в шапке карточки.
- Панель остаётся для привычки работать в штатной боковой области хоста: её вкладки, закрытие по hover, mobile-вью и лаунчеры меню «+» ведёт сам OpenCode.
- Обе поверхности переиспользуют одни компоненты (`AgentsView`, `GitView`, `GraphView`), поэтому вторая точка входа стоит немного.

## Компромиссы

- Два пути к одному UI: состояние панели принадлежит layout'у хоста, состояние виджета — `Store.global` ([[Decisions/Global-Widget-Store]]).
- Виджет перекрывает содержимое окна (`position: fixed`, `z-index: 120`), панель занимает место в layout'е.
- Вью написаны для панели (`usePanel()` бросает вне неё), поэтому понадобилась обёртка `useOptionalPanel()`, возвращающая `undefined` в виджете; тогда `panel?.visible() ?? true` считает вью видимой.
- Ширина панели и виджета совпадает (380), но это независимые константы.

См. также [[Features/Floating-Widget]], [[Features/Side-Panel]], [[Features/Commands-and-Launchers]], [[Architecture/GUI-Runtime]], [[Decisions/Global-Widget-Store]], [[Reference/Host-API-Cheatsheet]].
