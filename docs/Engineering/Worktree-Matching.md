---
tags:
  - engineering
  - paths
  - worktrees
aliases:
  - Сопоставление worktree
  - Worktree Matching
---

# Сопоставление worktree

`worktrees.ts` — чистый модуль сравнения путей. Он отвечает на три вопроса: одинаковы ли два пути, лежит ли один внутри другого и какой worktree самый конкретный для данной директории. Всё построено на `normalizePath`.

## `normalizePath`

```ts
normalizePath("C:\\Projs\\OpenWibe\\") // "c:/projs/openwibe"
```

Правила:

1. Пустая строка остаётся пустой.
2. `\` заменяется на `/`.
3. Флаг UNC запоминается до схлопывания: путь, начинавшийся с `//`, остаётся UNC-путём (`//server/share`), даже если схлопывание съело лишний слэш.
4. Повторные `/` схлопываются в один.
5. Весь путь приводится к нижнему регистру.
6. Хвостовые слэши срезаются, кроме корней: `/` остаётся `/`, `c:/` остаётся `c:/`.

> [!note] Почему регистр складывается всегда
> Приложение используют на Windows, где директории сравниваются без учёта регистра, а у рендерера нет надёжного способа узнать платформу ОС. Поэтому регистр складывается на всех платформах, а не только при `win32`: это делает сопоставление и группировку детерминированными в приложении и в тестах.

Функция идемпотентна: `normalizePath(normalizePath(p)) === normalizePath(p)`.

## `isPathInside`

```ts
isPathInside(parent, child) // true, если child === parent или лежит под ним
```

- Оба пути нормализуются.
- Пустой родитель или ребёнок → `false`.
- Равные пути → `true`.
- Иначе к нормализованному родителю добавляется `/`, и проверяется префикс. Поэтому `C:/a/b` не содержит `C:/a/bc`: сравнение идёт по границам сегментов.

## `matchWorktree`

```ts
matchWorktree(directory, candidates): string | undefined
```

- Нормализует директорию; пустая → `undefined`.
- Для каждого кандидата: пустой кандидат пропускается, неподходящий по `isPathInside` пропускается.
- Выигрывает кандидат с самой длинной нормализованной формой — самый длинный префикс. При вложенных worktree выбирается самый специфичный.
- Возвращается **собственное написание кандидата**, а не нормализованное: `matchWorktree("c:/proj/wt/a", ["C:\\Proj\\WT"])` вернёт `C:\Proj\WT`.

## `collectWorktrees`

```ts
interface WorktreeSource {
  worktree?: string
  worktrees?: readonly { directory: string }[]
  sandboxes?: readonly string[]
}
```

`collectWorktrees(project)` собирает все директории, где может выполняться проект:

1. основной worktree (`project.worktree`);
2. перечисленные worktree (`worktrees[].directory`);
3. sandboxes (`sandboxes[]`).

Пустые и `undefined` значения пропускаются. Дубликаты удаляются по нормализованному пути, сохраняется первое написание и исходный порядок: основной worktree всегда первый, даже если сервер перечислил его снова.

`undefined`-проект даёт `[]`; объект без полей тоже.

## Где применяется

| Место | Роль |
| --- | --- |
| `counts.ts` | `collectWorktrees` задаёт кандидатов, `matchWorktree` раскладывает активности по bucket'ам, `OUTSIDE_WORKTREE` — промах |
| `panel/rows.ts` | `mergeWorktrees` (локальные + серверные), `worktreeLabel`, `activityLabel`, `withCurrentWorktree`, `fileInDirectory`, `cacheKeysForFile` |
| `panel/GitView.tsx` | дефолтный выбор worktree по директории сессии и сверка активного worktree |
| `panel/file-events.ts` | `stepTouchesWorktree`: путь файла разрешается от директории события и проверяется `fileInDirectory` |
| `panel/GitTree.tsx` | ключ кеша директорий и инвалидация по изменённым файлам |

Windows-детали (регистр, `/` против `\`, хвостовые слэши, UNC) покрыты в `worktrees.test.ts` и `rows.test.ts`.

См. также [[Engineering/Subagent-Aggregation]], [[Engineering/Git-Status-Aggregation]], [[Architecture/Data-Sources]], [[Reference/Glossary]].
