# Fix: тест однакового часу не помічав зникнення порядку за іменами

- **Дата:** 2026-12-29
- **Джерело:** R4 з [review-2026-12-29-independent](../_review/review-2026-12-29-independent.md).
- **Triage:** прогалина тесту проти наявних AC-02 та NFR «Передбачуваність». Код правильний, `spec.md` не змінено.

## Симптом

Без порівняння імен файлів у `byRecency` усі тести на macOS лишалися зеленими.

## Причина

`readdirSync` там уже віддає імена за зростанням, а сортування стабільне.

## Тест

`test/session-list.test.js`: `equal mtimes keep their order when the disk lists names in reverse`. Наявні тести та production-код не змінено.

- **RED:** на тимчасовій копії без порівняння імен файлів: `actual: [ 'y', 'z', 'a', 'B' ]`, `expected: [ 'y', 'z', 'B', 'a' ]`. Без порівняння імен проєктів: `actual: [ 'B', 'a', 'y', 'z' ]`.
- **GREEN:** `npm run verify`, exit 0, tests 92, pass 92, fail 0, skipped 0.

## Межі

Перевірено лише на macOS, Node 26.14.0.
