# Fix: тести будували шляхи не так, як адаптер

- **Дата:** 2026-12-29
- **Джерело:** знахідка №1 з [review-2026-12-29-code](../_review/review-2026-12-29-code.md).
- **Triage:** дефект тестів, а не застосунку. AC не стосується, `spec.md` і production-код не змінено.

## Симптом

Коли тимчасова тека задана не так, як записана на диску (на Windows короткі імена 8.3, на macOS інший регістр), перехоплення в тестах не збігаються зі шляхами адаптера.

## Причина

Тести брали `realpathSync`, який лишає запис, як його передали. Адаптер бере `realpathSync.native` (`lib/claude/index.js`), який повертає запис із диска.

## Тест

Наявні тести, без нових і без зміни асертів. Відтворення на macOS: `TMPDIR` вказує на теку `shortname` як `SHORTNAME`, далі `node --test test/*.test.js`.

- **RED:** tests 93, pass 77, fail 16, зокрема `file whose content cannot be opened stays listed`, `source is only ever opened for reading`, `failed content open is not reported to the console`.
- **GREEN:** `realpathSync.native` у шести файлах `test/session-*.test.js`; той самий запуск: pass 93, fail 0; `npm run verify`: exit 0, tests 93, pass 93, skipped 0.

## Межі

Windows не запускався. macOS відтворює той самий клас розбіжності, але не самі імена 8.3; підтвердити може лише CI на `windows-latest`.
