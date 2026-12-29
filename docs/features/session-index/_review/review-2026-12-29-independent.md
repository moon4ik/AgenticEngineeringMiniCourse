# Незалежне review: session-index, 2026-12-29

**Вердикт: CHANGES REQUESTED.** За звичайних умов на macOS код виконує всі 18 AC. Блокує R1: лічильник відхилених посилань хибний, коли `CLAUDE_HOME` задано в іншому регістрі. R2–R5 низької важливості. Проблем безпеки в перевіреному обсязі не знайдено.

Рішення щодо зауважень і приймання: **pending**, ухвалює людина. Нічого не виправлено й не закомічено.

**Рецензент:** свіжий субагент `sdd:reviewer` (opus, effort high), без історії розмови виконавця. Заборона редагувати репозиторій задана інструкцією; Bash у рецензента був. Після його роботи `git status --porcelain` не змінився. Цей файл записано за його звітом.

## 1. Версія та обсяг

- Base: `f52ed62821583ef23f1c12ada1d9108974cccdbc`, предок кандидата.
- Candidate: `413344270da14672b9906d383077895409475c1e`.
- Фактичний `git rev-parse HEAD`: `413344270da14672b9906d383077895409475c1e`, дорівнює кандидату.
- `git status --porcelain` під час review: лише `?? docs/practice/05-verification.md`. Після збереження звіту додався цей файл.
- Обсяг: 18 комітів, 32 файли, +2245 / −49.
- `git merge-base main HEAD` дає `72824b7`, тобто іншу базу. Людина підтвердила `f52ed62`. Попереднє review охоплювало `72824b7..f581397`, тому п'ять пізніших комітів із правками (`467954f`, `ba116e1`, `f93ab39`, `e8b6ad1`, `582da86`) до нього не входили.

## 2. Знахідки

### R1. [stage-1, Medium] Межа symlink залежить від регістру шляху; відкладене F4 ширше, ніж записано

- **Де:** `lib/claude/index.js:56, 70-71`; відкладення в `docs/features/session-index/spec.md:253`.
- **Порушено:** FR-10, FR-11, FR-12; AC-10 за умови, що `CLAUDE_HOME` задано в іншому регістрі.
- **ФАКТ, відтворено на macOS.** Розкладка AC-10:
  - точний регістр `CLAUDE_HOME`: `total: 2, rejected: 4`;
  - та сама тека, інший регістр `CLAUDE_HOME`: `total: 2, rejected: 6`.
- **Окреме відтворення викликачем** (одна сесія та одне коректне абсолютне посилання на неї в тимчасовій теці): `Home` дає `rejectedLinks: 0`, `HOME` дає `rejectedLinks: 1`, `total: 1` в обох.
- **Причина:** `realpathSync` зберігає введений регістр, а `root` порівнюється з ціллю як рядок.
- **Чим ширше за F4:** spec описує лише посилання, у якого інший регістр. Насправді досить іншого регістру в самому `CLAUDE_HOME`, і хибно відхиленими стають коректні посилання з абсолютною ціллю.
- **Вплив:** хибне `Rejected links: n`. Рядки не губляться, `cwd` читається, зайвих файлів код не відкриває. Це не проблема безпеки.
- **ПІДОЗРА:** на Windows так само; не перевірено.
- **Пропозиція:** порівнювати теки за `dev`/`ino` або брати `realpathSync.native`, і додати тест. Альтернатива: явно погодити обмеження у FR-10/FR-12 та AC-10 з повним описом умови. Запис у таблиці відкладеного цього не замінює.

### R2. [stage-1, Low] Тести не помічають виведення помилок читання в консоль

- **Де:** `test/session-cwd.test.js:178-191`; код `lib/claude/index.js:141-142`, а також `:67`, `:98`, `:188`.
- **Стосується:** AC-18, AC-03, FR-14 («помилки читання й розбору не виводяться… в консоль»), SAD §8 Logging.
- **ФАКТ, мутації в копії:** `console.error` у `catch` функції `readHead` лишає `verify` зеленим. Те саме з `console.error(e.message)` у `catch` кореня, `lstatSync` і перевірки посилання.
- **Код зараз правильний**, витоку немає. Виправлення F2 закрило лише помилки розбору.
- **Вплив:** регресія, що друкує локальні шляхи в консоль, пройде gate.
- **Пропозиція:** обгорнути наявним `printedBy()` тест `file whose content cannot be opened stays listed` і тести непрочитаного кореня, збою `lstat` та відхиленого посилання.

### R3. [stage-1, Low] SAD і файл задачі суперечать коду

- **Порушено:** DoD `spec.md:323` «Документація відповідає реалізації».
- **ФАКТ, прочитано:**
  - `sad.md:363` каже, що callback `app.listen` ігнорує помилку й «ця фіча його не чіпає». `server.js:60-66` її обробляє (коміт `467954f`).
  - `sad.md:13` каже, що зміни «ще не реалізоване».
  - `tasks/t6-session-table-view.md:49` подає як дослівну цитату старе правило `1024.0 KB`, а `sad.md:216` і `views/session-index.js:10-14` мають нове.
- **Пропозиція:** прибрати борг із SAD §11, оновити рядок 13 і цитату в T6. Застарілу `architecture-map.md` не враховано: SAD §11 явно лишає її для `survey`.

### R4. [stage-2, Low] На macOS тест однакового часу не ловить видалення правила порядку

- **Де:** `test/session-list.test.js:42-47`; код `lib/claude/index.js:47`.
- **Стосується:** AC-02, NFR «Передбачуваність».
- **ФАКТ:** заміна порівняння імен на `return 0` лишає всі тести зеленими. `readdirSync` тут уже віддає відсортовані імена (`['C','Z','_','a','b','c1']`), а сортування стабільне. Контроль: та сама мутація з перевернутим переліком кореня робить тест червоним. Заміну на `localeCompare` і порядок лише за файлом тест ловить.
- **ПІДОЗРА:** на Linux так само; не запускалося.
- **Пропозиція:** через наявний `intercept` віддавати перелік у зворотному порядку.

### R5. [stage-2, Low, процес] Правки правила, SAD і запуску сервера без записаного рішення

- **Де:** `.claude/rules/javascript.md:12`, `sad.md:216`, `server.js:60-66`; вимога `docs/practice/04-workflow.md:77`.
- **ФАКТ:** §3 карти забороняє змінювати SAD і правила «без окремого рішення». Коміти `ba116e1`, `467954f`, `e8b6ad1` не мають пояснення в тілі. У §4 карти, `_review/` і `_fixes/` немає рішення про формат розміру, помилку `listen` чи текст правила.
- **Невідомо:** чи було усне погодження.
- **Самі зміни корисні.** Правило узгоджене з SAD §8, а зайнятий порт тепер дає exit 1.
- **Пропозиція:** людині підтвердити їх одним записом.

## 3. Відповідність

«Мутація» означає, що зламане правило зробило тест червоним. Спільна межа для всіх рядків: лише macOS, Node 26.

### AC

| AC | Код | Тест | Межа | Статус |
|---|---|---|---|---|
| AC-01 | `lib/claude/index.js:168-200`, `views/session-index.js:19-39` | `default list shows all six fixture sessions newest first`; `row renders project, id, size and local time`; `project name comes from the last non-empty cwd segment` | `dev`/`ino` на Windows | Виконано |
| AC-02 | `index.js:39-48, 193` | `equal mtimes are ordered…`; `one millisecond decides…`; `sub-millisecond difference…` | R4 | Виконано, тест слабкий |
| AC-03 | `index.js:124-166` | `empty file…`; `corrupt file yields…`; `corrupt file still uses cwd…`; `file whose content cannot be opened…` | R2; справжні права `000` перевірено пробою | Виконано |
| AC-04 | `index.js:193-197`, `views/session-index.js:67` | `limit keeps only the newest rows…`; `limit at or above total…`; `skipped files are not part of the total` | — | Виконано |
| AC-05 | `server.js:36-41` | `malformed limit values…`; `boundary and zero-padded…`; `invalid limit falls back…`; `warning is shown with empty and unreadable states` | — | Виконано |
| AC-06 | `index.js:51-58, 190` | `missing home, missing projects or dangling root link is empty`; `no eligible files is empty` | Home-посилання в нікуди: лише проба, результат `ok` | Виконано |
| AC-07 | `index.js:54, 190`, `views/session-index.js:65` | `file in place of projects or home…`; `link loop at the root…`; `projects folder without list permission…`; `unreadable state replaces…` | Окрему перевірку home (`:53`) тут тест не розрізняє: вона потрібна для Windows | Виконано |
| AC-08 | `index.js:85-103` | `failing project listing…`; `project without list permission…`; `file removed between listing…`; `failing metadata is counted by entry type`; `only skipped entries show empty state with counts` | — | Виконано |
| AC-09 | `index.js:28-31, 82, 93, 105` | `nested, foreign and service files never become rows` | Повнота службових імен є припущенням spec §8 | Виконано |
| AC-10 | `index.js:61-72, 81, 101-105` | `exactly four rejected links…`; `each boundary condition…`; `looping or inaccessible…`; `hard links…`; `link targets are never opened` | Число в HTML перевіряє component-тест, не маршрут з AC-10 | Виконано за точного регістру; інакше R1 |
| AC-11 | `index.js:56`, `server.js:45` | `symlinked agent home…` (LINK, ROUTE); `symlinked projects folder is the boundary` | — | Виконано |
| AC-12 | `index.js:18-20, 36, 150, 171`; `views/session-index.js:26-35, 74` | `markup in data…`; `markup in folder, file and cwd…`; `direction override…`; `cwd with unsafe characters…` | Розмітку як текст видно й у Chrome | Виконано |
| AC-13 | `server.js:26-30, 61`; `views/layout.js` без змін | `skeleton tests pass unchanged`; `page keeps policy…`; `started app accepts loopback only` | Клік по перемикачу теми не перевірявся | Виконано |
| AC-14 | `index.js:26, 127`; викликів запису немає | `source tree is identical…`; `source is only ever opened for reading` | Час доступу не порівнюється (за планом) | Виконано |
| AC-15 | `server.js:14-24, 50-56` | `foreign or missing host…`; `local names…`; `local host pattern…`; `request errors…`; `unexpected error…` | Повторено через curl: 403 і 200 | Виконано |
| AC-16 | `index.js:35-37`, `views/session-index.js:26-28` | `folders without cwd show derived paths`; `derived row is marked and has no name` | Кодування справжніх тек є припущенням spec §8 | Виконано |
| AC-17 | `index.js:28-31, 171` | `non-uuid session file is listed` | — | Виконано |
| AC-18 | `index.js:124-166` | `foreign or nested cwd…`; `unparseable record…`; `record crossing the read window…`; `last record without newline…`; `cwd length…`; `no more than the window…`; три `file swapped…`; `file moved outside…` | R2; справжній FIFO тестом не покрито, проба не зависла | Виконано |

### NFR (spec §6)

| NFR | Доказ | Статус |
|---|---|---|
| Передбачуваність | Тести AC-02 | macOS так; інші ОС не перевірено; R4 |
| Стійкість | Тести AC-07, AC-08, AC-10; `a failing close does not break the list` | Виконано на macOS |
| Переносимість | Матриця є в `.github/workflows/verify.yml`; гілки на `origin` немає | **Не перевірено**: Linux, Windows, Node 22 і 24 |
| Простота залежностей | `package.json` і lock-файл без змін від бази | Виконано |
| Вигляд | Знімки Chrome: темна (1100, 780, 500 px) і світла (1100 px); довгий шлях переноситься. CSS-перенос тестом не захищено | Виконано за оглядом |
| Швидкодія, доступність | N/A за spec. Проба: 3000 файлів, `limit=1000`, 43 мс | N/A |

### DoD задач і фічі

| Пункт | Статус |
|---|---|
| T1: Host, 4xx/500, health, привʼязка | Виконано |
| T2: порядок, ліміт, склад, похідний шлях | Виконано; R4 |
| T3: порожнє, непрочитане, частково доступне | Виконано |
| T4: чотири відхилені, symlink-корінь | Виконано за точного регістру; R1 |
| T5: `cwd`, недовірений вміст, цілі не відкриваються | Виконано; R2 |
| T6: рядок, формати, екранування, документи | Виконано; цитата застаріла (R3) |
| T7: усі стани | Виконано |
| T8: маршрут, AC-12–AC-14, огляд demo | Виконано; огляд людини записаний у `04-workflow.md` §4 |
| Спільне: одна залежність, без запису в джерело, скелет без змін | Виконано |
| Епік: задачі `done`; CSP і привʼязка не послаблені | Виконано |
| Spec DoD `:320`, перевірки AC | Виконано на macOS |
| Spec DoD `:321`, `verify` і скелет | Виконано |
| Spec DoD `:322`, review і `/security-review` | **Не виконано**: доказу `/security-review` немає; R1 без остаточного рішення |
| Spec DoD `:323`, документація й залежність | **Не виконано** щодо документації (R3); залежність одна |

Spec і SAD мають статус `Draft`, чекбокси DoR і DoD не позначені.

### Захищена поведінка S0

| Поведінка | Доказ | Статус |
|---|---|---|
| `/api/health`, формат | `server.js:28-30`; тест скелета; curl | Збережено |
| CSP | `views/layout.js` без змін; точні директиви в тесті | Збережено |
| Перемикач теми | `public/theme.js` без змін; тест скелета | Збережено |
| Лише `127.0.0.1` | `server.js:61`; мутація на `0.0.0.0` червона; `lsof` | Збережено |
| Рядок `Reading …` | `views/session-index.js:74`; тест трьох станів | Збережено |
| Скелет, helpers, fixtures, `lib/sources.js`, `scripts` | `git diff --exit-code`: 0 | Без змін |

### Попередні записи та `05-verification.md`

- Виправлення F1, F3, F5, F6, F7 справді є. F2 виправлено лише для помилок розбору (R2). F4 не виправлено (R1).
- `05-verification.md`: 84/84, exit 0 і «усі 60 назв із Test plan є» підтверджено. Неточності доказів:
  - AC-10 і F4: не сказано, що досить іншого регістру в `CLAUDE_HOME`.
  - AC-02: ✔ на macOS не доводить правило порядку імен (R4).
  - AC-18 і AC-03: ✔ не доводить тиші консолі за помилок читання (R2).
  - Доказом названо «вивід у чаті», якого в репозиторії немає. Прогін рецензента дав ті самі числа.
  - Позначені там як неперевірені diff `package.json`, незмінність скелета й перенос довгого шляху тепер перевірено.

## 4. Команди

### Рецензент

| Команда | Результат |
|---|---|
| `npm run verify` у репозиторії | exit 0; tests 84, pass 84, fail 0, cancelled 0, skipped 0, todo 0 |
| `git diff --exit-code <base> HEAD -- package.json package-lock.json` і захищені файли | exit 0 |
| `git diff --check` | exit 0 |
| Звірка назв Test plan із `test/` | 60 із 60 |
| 74 мутації в копії | 63 червоні, 11 зелених; базовий прогін копії зелений |
| Проби адаптера в копії: FIFO, права, регістр, BOM/CRLF, ланцюжки посилань | Відхилення лише R1 |
| `server.js` копії на портах 4391 і 4392, curl і nc | 200 для локальних імен; 403 для чужих; `/nope`, POST, PUT 404; OPTIONS, HEAD 200 |
| `npm run demo` | `/` 6 рядків; `?limit=3` 3 рядки й `Showing 3 of 6 sessions`; `?limit=0` 6 рядків і попередження; чужий Host 403 |
| `git ls-remote --heads origin feature/session-index` | Порожньо |

Зелені мутації: чотири про вивід помилок (R2), одна про порядок (R4), три про взаємно дублювальні перевірки файла (разом із парною вони червоні), перевірка home для Windows, порівняння `dev`, CSS-перенос.

На початку порт 4180 займав чужий `node scripts/demo.mjs` (PID 98639). Рецензент його не чіпав; пізніше він завершився сам. Зупинені лише власні процеси: 6248, 6249, 6747. `verify` і `demo` штатно вирівняли mtime фікстур. Тимчасова копія лишилася в `/private/tmp/claude-501/s/155637376630/scratchpad/review-lfCUdP`.

### Викликач (вибіркова перевірка звіту)

- `git rev-parse HEAD`, `git status --porcelain`: значення з §1.
- Прочитано рядки, на які посилаються R1 і R3: `lib/claude/index.js`, `sad.md:13, 363`, `t6-session-table-view.md:49`, `spec.md:253`, `server.js`. Твердження збігаються.
- `listSessions({ limit: 50 })` на тимчасовій синтетичній теці: R1 відтворено.
- R2, R4, R5, мутації, HTTP-проби й таблиці відповідності викликач повторно не перевіряв.

## 5. Межі перегляду

- Не запускалися Linux, Windows, Node 22 і 24, CI.
- `/security-review` не виконувався. Переглянуто Host/DNS rebinding, екранування, CSP, symlink і підміну файла, витік через помилки, запис у джерело.
- Припущення spec §8 (службові імена, кодування тек, зміст mtime) потребують справжньої теки; її не читали.
- `examples/`, `~/.claude` і справжні журнали не відкривалися.
- Історичні RED із `04-workflow.md` не відтворювалися.

## 6. Вердикт

**CHANGES REQUESTED**

1. R1: виправити або явно змінити вимогу з повним описом умови.
2. R3: узгодити SAD і T6 з кодом, бо це пункт DoD.
3. R2 і R4: посилити тести; код там правильний.
4. R5: підтвердити зміни записом.

До приймання також лишаються `/security-review` і прогін CI. Рішення щодо кожного пункту за людиною.
