---
tags:
  - decision
  - git
  - ipc
  - graph
aliases:
  - Git в main-процессе
  - Main process git
---

# Git в main-процессе через Ipc

## Контекст

Вкладке Graph нужна история коммитов. Окно GUI не имеет доступа к файловой системе (README), а `git` должен запускаться там, где есть Node API.

## Решение

Контракт `GitLog` объявлен в `src/gui/graph/contract.ts`:

```ts
export const GitLog = Ipc.define({
  id: "openwibe.gitlog",
  methods: {
    log: { input: LogQuerySchema, output: LogPageSchema },
  },
})
```

`src/gui/graph/main.ts` реализует его в `main`:

```ts
ctx.provide(GitLog, { log: (input, caller) => { /* execFile("git", args) */ } })
```

`GraphView` получает клиент `ctx.main(GitLog)` и вызывает `git.log({ directory, all, limit, skip }, { signal })`.

## Почему не server-часть

- Серверной части в пакете нет ([[Decisions/GUI-Only-Scope]]), и git — локальная деталь desktop-приложения, а не сервера OpenCode.
- Серверная часть потребовала бы экспорт `./server`/`src/index.ts` и RPC-контракт, чтобы окно получило данные: лишний мост там, где main-процесс уже рядом с окном.
- Main-процесс выполняется в том же приложении и имеет Node API, включая `node:child_process`.

## Почему не shell-строки

`execFile("git", args, ...)` получает массив аргументов и не запускает shell: директория с пробелами, кавычками или `;` не интерпретируется оболочкой. Строка вида `git log <directory>` была бы уязвима к инъекции и зависела бы от правил квотирования на Windows. Аргументы собирает `logArgs` (`graph/log.ts`), каждый элемент остаётся отдельным аргументом.

## Детали реализации

- `TIMEOUT_MS = 10_000`: зависший репозиторий или медленный сетевой путь не держит окно.
- `MAX_BUFFER = 8 * 1024 * 1024`: страница коммитов помещается целиком.
- `encoding: "utf8"`, `windowsHide: true`.
- `signal: caller.signal`: окно отменяет запрос, и git убивается; при `aborted` возвращается пустая страница, потому что ответ уже никто не читает.
- Ошибка не бросается наружу, а возвращается полем `error` страницы. Пустой репозиторий распознаётся через `unbornHead` (`git rev-parse --verify --quiet HEAD`, код выхода 1) и даёт пустую историю без ошибки.
- Id токена `openwibe.gitlog` начинается с id плагина `openwibe` — это требование хоста.

## Компромиссы

- Только Desktop: на web main-процесса нет, и каждый вызов `GitLog` отклоняется (комментарий в `contract.ts`).
- Нужен установленный `git` в `PATH`.
- Отмена окна возвращает пустую страницу; остальные сбои показываются в поле `error`, а не отдельным состоянием.

См. также [[Engineering/Ipc-Git-Log]], [[Features/Graph-Tab]], [[Architecture/GUI-Runtime]], [[Decisions/GUI-Only-Scope]], [[Reference/Limitations]].
