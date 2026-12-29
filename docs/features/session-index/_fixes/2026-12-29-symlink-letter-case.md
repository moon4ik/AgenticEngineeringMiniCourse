# Fix: регістр шляху не має зсувати межу symlink

- **Дата:** 2026-12-29
- **Джерело:** R1 з [review-2026-12-29-independent](../_review/review-2026-12-29-independent.md); ширший випадок F4.
- **Triage:** regression. Порушено FR-10, FR-11, FR-12 та AC-10; вимоги правильні, у `spec.md` змінено лише статус F4 у §8.

## Симптом

На файловій системі без урахування регістру коректне посилання рахувалося в `Rejected links`, якщо `CLAUDE_HOME` або ціль посилання написані в іншому регістрі.

## Причина

`realpathSync` зберігає регістр, який отримав, а `lib/claude/index.js` порівнює теки як рядки.

## Виправлення

Усі три місця в адаптері беруть `realpathSync.native`, який повертає написання з диска (перевірено на macOS).

## Тест

`test/session-links.test.js`: `letter case in the home or a link target does not move the boundary`. На файловій системі з урахуванням регістру тест пропускається.

- **RED (до виправлення):** `AssertionError [ERR_ASSERTION]: …/Home  3 !== 1`.
- **GREEN:** `npm run verify`, exit 0, tests 85, pass 85, fail 0, skipped 0.

## Межі та подальші кроки

- Перевірено лише на macOS. Windows і Linux не запускалися.
- Рядок F4 у `spec.md` §8 закрито 2026-12-29 за рішенням людини.
- Виправлення створює нового кандидата: для приймання потрібні повторні перевірки.
