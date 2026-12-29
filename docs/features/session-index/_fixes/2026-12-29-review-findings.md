---
slug: session-index
date: 2026-12-29
triage: regression
acs: [AC-03, AC-08, AC-10, AC-18]
commit: 582da86
recurrence_of: none
---

# Fix: знахідки F1, F2, F3, F5 з review 2026-12-29

Один запис на чотири знахідки [review](../_review/review-2026-12-29.md) з рішенням «Fix now». F3 і F5 це дефекти коду, F1 і F2 це прогалини тестів при правильному коді.

## Symptom

- **F3:** помилка `closeSync` одного файла виходила з `listSessions`, і замість списку була 500.
- **F5:** у теці проєкту без права входу (`0400`) файл, посилання й тека з іменами сесій рахувались як 3 пропущені файли; очікувано 1 пропущений файл і 1 відхилене посилання.
- **F1:** тести не відрізняли перевірку глибини цілі посилання від перевірки службового імені.
- **F2:** «нічого в консолі» перевірялося лише для `console.error`.

## Root cause

- **F3:** `closeSync` у `finally` функції `readHead` (`lib/claude/index.js`) був поза `catch`. Жоден тест не підставляв збій закриття.
- **F5:** `scanProjects` брав із переліку лише імена, тому збій `lstat` не мав типу запису й завжди йшов у `skippedFiles`.
- **F1:** єдину вкладену ціль у тесті відхиляли одразу дві умови.
- **F2:** перехоплювався один метод `console`, а не потоки виводу.

## The pinning test

RED до правки (`npm run verify`, 84 тести, 3 провали):

- `a failing close does not break the list` (integration): `Error: io`.
- `failing metadata is counted by entry type` (integration): `actual: [ 0, 3, 0 ], expected: [ 0, 1, 1 ]`.
- `project without search permission counts entries by type` (integration): те саме.

F1 і F2 перевірені мутаціями коду; кожна робила червоними нові тести, після чого код відновлено:

| Мутація | Червоні тести |
|---|---|
| без `isSessionName` для цілі посилання | `each boundary condition rejects a link on its own` |
| глибину файла замінено на префікс | той самий |
| глибину теки замінено на префікс | той самий |
| `console.log(e.message)` у `findCwd` | `corrupt file yields a derived row`, `foreign or nested cwd is ignored`, `unparseable record with cwd is ignored` |
| `console.warn(e.message)` у `findCwd` | ті самі три |
| без `closeSync` | `every opened session file is closed` |

Після правки: 84 тести, 84 pass, 0 skipped (macOS). Linux і Windows не перевіряли: CI на гілці не запускався.

## Spec patch

none: spec була правильною (FR-09, FR-11, FR-14, NFR «Стійкість»), AC-03, AC-08, AC-10, AC-18 перевірені тестами.

## Follow-ups

- F4 (регістр шляху в межі symlink) лишається відкладеною у spec §8.
