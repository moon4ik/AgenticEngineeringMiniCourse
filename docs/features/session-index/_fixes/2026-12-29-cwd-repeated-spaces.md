# Fix: повторні пробіли в `cwd` зливалися в один

- **Дата:** 2026-12-29
- **Джерело:** знахідка №3 з [review-2026-12-29-code](../_review/review-2026-12-29-code.md), кандидат `012a604`.
- **Triage:** регресія проти FR-02 («повний `cwd` без змін», назва «як записана») та AC-01 («повний шлях із `cwd`»). Окремого прикладу з пробілами в AC немає. `spec.md` не змінено.

## Симптом

Сесія з `cwd` `/Users/demo/my  app` (два пробіли): на сторінці видно `my app` і `/Users/demo/my app`, тобто інший шлях.

## Причина

У HTML обидва пробіли є, але `.project.stacked .project-name` і `.project-path` у `public/style.css` мали `white-space: normal`. Тести перевіряли лише HTML, а не те, що з пробілами робить стиль.

## Тест

`test/session-route.test.js`: `repeated spaces in cwd are shown as written`. HTTP-запит сторінки на тимчасовій синтетичній теці й перевірка оголошеного `white-space` у відданому `/style.css`.

- **RED:** `AssertionError [ERR_ASSERTION]: .project-name must keep repeated spaces`, `actual: 'normal'`, `expected: /^(pre-wrap|break-spaces)$/`.
- **GREEN:** `white-space: pre-wrap`; `npm run verify`: tests 93, pass 93, fail 0, skipped 0.
- **Браузер:** headless Chrome на тій самій синтетичній теці. До фіксу `innerText` назви й шляху мав один пробіл, після фіксу два.

## Межі

- Тест не обчислює каскад CSS: пізніше сильніше правило з іншим селектором він не помітить. Це ловить лише перевірка в браузері.
- Перевірено на macOS, Node 26.14.0, Chrome. CI та інші ОС не запускалися.

## Follow-ups

- Комірка `td.id` (`white-space: nowrap`) і рядок `Reading …` за тим самим правилом CSS мали б теж зливати пробіли. Виведено з читання CSS, не відтворено; поза цією знахідкою.
