# Code review: session-index

- **Команда:** `/code-review medium f52ed62821583ef23f1c12ada1d9108974cccdbc...012a6047761b372c2be92579ac339b89b85ea29d`
- **Дата:** 2026-12-29
- **Базовий хеш:** `f52ed62821583ef23f1c12ada1d9108974cccdbc`
- **Кандидатний хеш:** `012a6047761b372c2be92579ac339b89b85ea29d`
- **Фактично переглянутий обсяг** (за звітом ревʼю; чотири проходи в одному контексті, без субагентів і без окремої перевірки знахідок):
  - повністю або як diff: `lib/claude/index.js`, `server.js`, `views/session-index.js`, `public/style.css`, дев'ять нових тестових файлів, diff `AGENTS.md`, `views/AGENTS.md`, правил JavaScript, design-system і roadmap, `spec.md`, `sad.md`, обидва попередні звіти review;
  - частково: із `_fixes/` прочитано `review-findings` і `symlink-letter-case`, решту лише в окремих рядках пошуку; із файлів задач повністю лише T6, для `tasks.json` і `tracker.md` переглянуто diff;
  - не переглядалося: `docs/practice/04-workflow.md`. Незакомічений `docs/practice/05-verification.md` не входить у діапазон.
- **Не перевірено:**
  - `npm run verify`, `npm run demo` і CI не запускалися, тести та застосунок не виконувалися;
  - поведінка на Windows і Linux та на Node 22, 24 і 26;
  - чи збігаються `dev`/`ino` з `fstat` і `lstat` на Windows (ризик із SAD §11);
  - `/security-review` не виконувався.

Далі звіт ревʼю без скорочень і змін.

---

Знайшов три проблеми. У читанні коду застосунку помилок коректності, які треба виправити до злиття, не побачив.

```json
[
  {
    "file": "test/session-failures.test.js",
    "line": 18,
    "summary": "На Windows CI `npm run verify`, ймовірно, буде червоним. Тести будують шляхи через JS `realpathSync`, а адаптер через `realpathSync.native` (`lib/claude/index.js:52`), який розгортає короткі імена 8.3 (`RUNNER~1`), тож рівність шляхів у перехопленнях не спрацює. Те саме в `session-cwd.test.js:17,120,183,289`, `session-silence.test.js:14,35` і `session-route.test.js:25,104,298`. Fix: брати `realpathSync.native` у всіх тестових `tempDir`/`tempHome` і в `watch()`, потім прогнати CI на Windows.",
    "failure_scenario": "windows-latest, де os.tmpdir() = C:\\Users\\RUNNER~1\\...: адаптер працює з C:\\Users\\runneradmin\\..., тому `path === gone` і `path === file` завжди хибні, збої не підставляються, `hit.count` лишається 0, `log.opened` не дорівнює `[shown]`, а `opens.length` у тесті 'source is only ever opened for reading' дорівнює 0. Виведено з читання коду; на Windows не запускалося.",
    "severity": "important"
  },
  {
    "file": "README.md",
    "line": 156,
    "summary": "README досі обіцяє порожню сторінку з `No slice is wired up yet.`, а головна тепер показує список сесій. Те саме в рядках 17 і 37. Fix: оновити опис або явно позначити, що це стан стартового коміту S0.",
    "failure_scenario": "Людина запускає `npm run demo` за README, бачить шість рядків замість порожньої сторінки й вважає, що щось налаштовано не так.",
    "severity": "nit"
  },
  {
    "file": "public/style.css",
    "line": 438,
    "summary": "Повторні пробіли в `cwd` на сторінці зливаються в один, хоча FR-02 вимагає показувати `cwd` без змін. `.project.stacked` задає `white-space: normal` для назви й шляху. Fix: `white-space: pre-wrap` у цьому правилі.",
    "failure_scenario": "cwd `/Users/demo/my  app` (два пробіли) показується як `/Users/demo/my app`; скопійований зі сторінки шлях не існує на диску.",
    "severity": "nit"
  }
]
```

**Обсяг перегляду** (`f52ed62821583ef23f1c12ada1d9108974cccdbc...012a6047761b372c2be92579ac339b89b85ea29d`, 27 комітів, 39 файлів, +2731 / −56). Виконано чотири проходи в одному контексті, без субагентів і без перевірки знахідок окремими агентами.

- **Переглянуто:**
  - `lib/claude/index.js`, `server.js`, `views/session-index.js`, `public/style.css`;
  - дев'ять нових тестових файлів;
  - diff `AGENTS.md`, `views/AGENTS.md`, правила JavaScript, design-system і roadmap;
  - `spec.md`, `sad.md`, обидва попередні звіти review.
- **Переглянуто частково:**
  - із `_fixes/` прочитано записи `review-findings` і `symlink-letter-case`, решту бачив лише в окремих рядках пошуку;
  - із файлів задач повністю прочитано лише T6, для `tasks.json` і `tracker.md` переглянуто diff.
- **Не переглядалося:** `docs/practice/04-workflow.md`. Незакомічений `docs/practice/05-verification.md` не входить у діапазон.

**Не перевірено**
- `npm run verify`, `npm run demo` і CI не запускалися, тести та застосунок не виконувалися.
- Поведінку на Windows і Linux та на Node 22, 24 і 26 не перевіряв.
- Чи збігаються `dev`/`ino` з `fstat` і `lstat` на Windows (ризик із SAD §11), лишається невідомим. Пошук в інтернеті цього не підтвердив і не спростував. Якщо не збігаються, усі рядки там матимуть похідний шлях.
- `/security-review` не виконувався.

Репозиторій я не змінював і нічого не комітив.

Джерела пошуку щодо Windows (висновки на них не спираються): [nodejs/node#12115](https://github.com/nodejs/node/issues/12115), [nodejs/node#44536](https://redirect.github.com/nodejs/node/pull/44536).
