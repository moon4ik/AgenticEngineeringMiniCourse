# Tracker — session-index

> `implement` оновлює **Status** і **Step** і комітить їх разом із задачею.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` до старту).
> Рядок `blocked` несе причину в Step.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | [Відхиляти чужий Host на всіх маршрутах і віддавати помилки без подробиць](./t1-host-and-error-guard.md) | ports | maintainer | S | — | done | COMMIT |
| T2 | [Додати listSessions: перелік сесій із метаданих, порядок, ліміт і похідний шлях](./t2-list-session-metadata.md) | infra | maintainer | M | — | done | COMMIT |
| T3 | [Відрізняти порожнє джерело від непрочитаного й рахувати пропущені проєкти та файли](./t3-source-and-partial-failures.md) | infra | maintainer | S | T2 | done | COMMIT |
| T4 | [Класифікувати symlink у межах теки проєктів і рахувати відхилені](./t4-symlink-boundary.md) | infra | maintainer | M | T3 | done | COMMIT |
| T5 | [Читати відповідний cwd показаних рядків з обмеженнями FR-14](./t5-bounded-cwd-read.md) | infra | maintainer | M | T4 | done | COMMIT |
| T6 | [Створити renderSessionIndex із таблицею сесій і стилем .project.stacked](./t6-session-table-view.md) | ui | maintainer | M | — | done | COMMIT |
| T7 | [Додати в renderSessionIndex порожній стан, помилку, пропуски, обрізання й попередження limit](./t7-page-states-view.md) | ui | maintainer | S | T6 | done | COMMIT |
| T8 | [Підключити список сесій до GET / із розбором limit](./t8-wire-session-index-route.md) | ports | maintainer | M | T1, T5, T7 | done | COMMIT |

**Total:** 8 tasks. Estimate: S або M, кожна не більше робочого дня.
