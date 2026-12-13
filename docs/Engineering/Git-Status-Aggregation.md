---
tags:
  - engineering
  - git
  - paths
aliases:
  - Git-статусы
  - Git Status Aggregation
---

# Агрегация git-статусов

`git.ts` и `panel/rows.ts` превращают ответ VCS и листинги файлов в строки дерева: сопоставляют пути, считают итоги, раскладывают diff. Оба модуля чистые и покрыты тестами.

## `git.ts`

```ts
interface VcsFileStatusLike {
  file: string
  status: "added" | "deleted" | "modified"
  additions?: number
  deletions?: number
}
```

| Функция | Поведение |
| --- | --- |
| `statusMap(files)` | `Map<путь, FileChange>` по пути, который вернул VCS; повторный файл перезаписывает предыдущую запись; `additions`/`deletions` по умолчанию `0`. |
| `aggregate(files)` | Число файлов по каждому статусу и сумма строк: `{ added, deleted, modified, additions, deletions }`. Отсутствующие счётчики дают `0`. |
| `relativePath(root, absolute)` | Путь `absolute` относительно `root` через прямые слэши, с исходным регистром остатка; `undefined`, если абсолютный путь вне корня или один из аргументов пуст; для равных путей — `""`. Сегменты делятся по `[\\/]+`; `.` и `..` не разрешаются. |

`relativePath` сначала проверяет вложенность через `isPathInside` (границы сегментов), поэтому `C:/proj/wt2` не считается частью `C:/proj/wt`.

## `panel/rows.ts`

### Пути

| Функция | Поведение |
| --- | --- |
| `entryPath(base, path)` | Склеивает путь записи листинга с директорией, откуда её читали. Абсолютный путь (диск или ведущий `/`) возвращается как есть; путь, уже начинающийся с базы, не дублируется; иначе `base/path`. |
| `entryRelative(directory, path)` | `relativePath`, а если путь вне директории — путь с прямыми слэшами. |
| `entryName(path)` | Последний непустой сегмент; для пустого пути — сам путь. |
| `treeEntryPath(path)` | Ключ узла дерева: прямые слэши, без пустых сегментов и `.`. `src\gui\` и `src/gui` называют один узел. |
| `resolvePath(path)` | Разрешает `.` и `..`, сохраняя ведущий `/`, `//` или корень диска. `..` не поднимается выше корня; относительный путь сохраняет ведущие `..`. |
| `fileInDirectory(directory, file)` | Принадлежит ли файл директории: относительный файл отсчитывается от неё, `.`/`..` разрешаются, сравнение нормализованное и по границам сегментов. |
| `cacheKeysForFile(keys, file)` | Какие кешированные директории инвалидировать: собственная директория файла и все её предки из `keys`. Корень (`""`) совпадает со всем; соседние и вложенные ключи не трогаются. |

### Итоги и отображение

| Функция | Поведение |
| --- | --- |
| `directoryTotals(changes)` | `Map<директория, { additions, deletions }>`: каждый изменённый файл добавляет свои счётчики во все родительские префиксы. Файл в корне не даёт записей. Ключи нормализованы, как пути строк дерева. |
| `statusLetter(status)` | `A`, `M` или `D`. |
| `diffLineKind(line)` | Тип строки unified diff: `meta` для `+++ ` / `--- ` и служебных строк git, `hunk` для `@@`, `add` для `+`, `delete` для `-`, иначе `context`. |
| `diffLines(patch)` | Режет патч по `\r?\n`, убирает пустую строку после финального перевода и возвращает `{ kind, text }[]`. |
| `deltaTransition(previous, next)` | Для анимации счётчика: `{ shown, leaving }`; без изменения или без прошлого значения анимации нет. |
| `shouldReset(previousIdentity, nextIdentity)` | Нужно ли сбросить счётчик без анимации: identity строки сменилась, прошлое число принадлежит другому файлу. |
| `treeCells(guides, last)` / `treeChildGuides(guides, last)` | Ячейки гуттера строки дерева (линия, пропуск, угол) и направляющие для детей. |
| `errorMessage(error)` | Короткое сообщение для `Error`, строки, объекта с `message` или `String(error)`. |

> [!important] Порядок проверок в `diffLineKind`
> Заголовки файлов проверяются с пробелом (`"+++ "`, `"--- "`) до `+`/`-`, поэтому удалённая строка, начинающаяся с `--`, читается как удалённая. Обратная сторона эвристики: добавленная строка, чей текст начинается с `++ `, будет прочитана как заголовок `+++ `. Это редкий случай, и заголовок выигрывает осознанно.

## Кто использует

- `GitView.tsx`: `statusMap` по путям, приведённым `relativePath` к выбранному worktree, затем `normalizeChanges`; `aggregate` даёт сводку `A/M/D` и `+add −del`; `statusLetter` и `diffLines` рисуют чип и diff.
- `GitTree.tsx`: `entryPath`/`entryRelative`/`treeEntryPath` строят ключи дерева, `directoryTotals` и `matchChange` дают маркеры строк, `cacheKeysForFile` инвалидирует кеш, `treeCells`/`treeChildGuides` рисуют гуттер.
- `GraphView.tsx` использует `errorMessage` для состояния ошибки.

См. также [[Engineering/Worktree-Matching]], [[Engineering/Reactivity-Patterns]], [[Features/Git-Tab]], [[Reference/Data-and-Events]].
