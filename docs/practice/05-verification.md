---
status: Draft
feature: session-index
FEATURE_BASE_COMMIT: "f52ed62821583ef23f1c12ada1d9108974cccdbc"
CANDIDATE_COMMIT: "1300168e6ed16183b5a848911f3cc54b8e743190"
updated_at: "2026-12-29"
---

# Записка перевірки: session-index

Тут зберігаємо достатньо фактів, щоб пояснити рішення про приймання: яку версію перевіряли, за якими вимогами, що побачили й чого ще не знаємо. Заява агента «готово» та приклад у відео не є результатами твоєї перевірки.

> **Стан заповнення.** §1 і §2 спираються на твої виводи, надані 2026-12-29: хеш кандидата, гілка, стан Git, Node, ОС, повний вивід `npm run verify` і спостереження за `/?limit=3` та `/?limit=0`. Базовий хеш, шляхи та файли тестів узято з репозиторію. Пізніше надано HTTP-статуси для обох адрес і рядок `Showing 3 of 6 sessions`.
>
> **Оновлення 2026-12-29.** Новий кандидат `2fc353d`: до `4133442` додано виправлення R1 (`b0fd35a`) і звіт незалежного ревʼю. Gate на ньому запускав агент. Ручні спостереження зроблено на `4133442` і на новому кандидаті не повторено.

## Як читати записку

<!-- template-map:start -->
| Частина | На яке питання відповідає |
|---|---|
| §1 Версія та джерела | Яку саме зміну перевіряємо й де погоджена поведінка? |
| §2 Докази за вимогами | Що підтверджує кожен AC і потрібну NFR, а чого ще бракує? |
| §3 Сила одного тесту | Чи справді тест помічає потрібну помилку? |
| §4 Незалежне ревʼю та виправлення | Що перевірив рецензент і як вирішено його зауваження? |
| §5 Рішення людини | Чи приймаємо цей результат і що вчимося робити краще? |
<!-- template-map:end -->

## 1. Версія та джерела

- **Гілка:** `feature/session-index`.
- **Початкова межа:** `FEATURE_BASE_COMMIT` = `f52ed62821583ef23f1c12ada1d9108974cccdbc`. Джерело: [04-workflow.md](04-workflow.md), а не твої виводи.
- **Поточний кандидат:** `1300168e6ed16183b5a848911f3cc54b8e743190`. Попередні: `2fc353d9ef254ae3fdc8557a81bcde06fa2eb7b3`, `413344270da14672b9906d383077895409475c1e`; їхні докази й звіти лишаються історією тих версій.
- **Зміни після `2fc353d`:** у застосунку лише `public/style.css` (повторні пробіли в `cwd`); крім того тести `test/session-*.test.js`, SAD, задача T6, README, записи `_fixes/` і звіти в `_review/`. Докази в §2 нижче зібрані на старих версіях і для поточного кандидата самі по собі не чинні.
- **Стан Git під час фіксації:** `?? docs/practice/05-verification.md`. Це сама записка, до кандидата вона не входить.
- **Вимоги й Test plan:** [spec.md](../features/session-index/spec.md) (статус `Draft`).
- **Технічне рішення, HTTP і стани:** [sad.md](../features/session-index/sad.md) (статус `Draft`); [ADR 0001](../features/session-index/adr/0001-import-claude-session-index-directly.md) (`Accepted`).
- **План і стан виконання:** [tasks.json](../features/session-index/tasks.json), [tracker.md](../features/session-index/tasks/tracker.md).
- **Чи всі задачі завершено:** за `tasks.json` і tracker так, T1–T8 `done`. Звірка читанням `server.js`, `lib/claude/index.js`, `views/session-index.js` незавершеної поведінки не виявила; усі 60 назв із Test plan є в `test/*.test.js` (звірено на `4133442`). Наданий gate пройшов (§2); це не незалежне ревʼю.
- **Середовище:** Node `v26.14.0` (`.nvmrc` задає 24); macOS 27.3.1; виводи надано 2026-12-29.
- **Дані:** за правилом `AGENTS.md` тести працюють на синтетичних `fixtures/claude-home/` або тимчасових теках. Для HTTP-перевірки пропоновано `npm run demo` (порт 4180, синтетичні fixtures); сам вивід запуску сервера не надано.

Спочатку фіксуємо чисту версію реалізації. Потім можна дописувати докази у цю записку й окремий review, явно відділяючи їх від вмісту кандидатного коміту. Якщо змінилися код, тести, вимоги або налаштування перевірок, потрібні новий кандидат і повторні перевірки. Не перейменовуй старі докази заднім числом.

Після записів `04-workflow.md` §4 код і тести змінювалися (коміти `467954f`, `ba116e1`, `f93ab39`, `582da86`, `b0fd35a`). Тому наведені там результати не є доказом для кандидата.

## 2. Докази за вимогами

«Тест» означає, що тест із такою назвою є у файлі. Чи він пройшов, показує колонка результату; ✔ береться з прогону агента на `2fc353d`. Скорочення: HG = `test/host-guard.test.js`, CWD = `session-cwd`, FAIL = `session-failures`, LINK = `session-links`, LIST = `session-list`, ROUTE = `session-route`, VIEW = `session-view`, STATE = `session-view-states` (усі `test/<назва>.test.js`), SKEL = `test/skeleton.test.js`.

| Вимога та джерело | Перевірка / команда / дія | Фактичний результат і дата | Де доказ; версія | Межа або прогалина |
|---|---|---|---|---|
| AC-01, spec §5 | ROUTE `default list shows all six fixture sessions newest first`; VIEW `row renders project, id, size and local time`; CWD `project name comes from the last non-empty cwd segment`, `fixture rows take name and path from cwd`; LIST `the fixture tree yields its six sessions newest first` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Вигляд у браузері тести не бачать; `dev`/`ino` на Windows (SAD §11) не перевірено |
| AC-02, spec §5 | LIST `equal mtimes are ordered by project folder then file name`, `one millisecond decides order within the same shown minute`, `sub-millisecond difference is treated as a tie` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Пропусків не було; перевірено лише на macOS |
| AC-03, spec §5 | CWD `empty file yields a derived row`, `corrupt file yields a derived row`, `corrupt file still uses cwd from a complete record`, `file whose content cannot be opened stays listed` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Відмову доступу за планом підставляють на межі ФС, це не справжні права |
| AC-04, spec §5 | ROUTE `limit keeps only the newest rows and reports shown of total`, `limit at or above total shows no truncation message`, `skipped files are not part of the total`; LIST `limit keeps only the newest rows and reports shown of total`; STATE `a truncated list shows shown of total between the notes and the table` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0); на `/?limit=3` видно три записи, HTTP 200, напис `Showing 3 of 6 sessions`; за спостереженням людини це три найновіші | прогін `npm run verify` агентом; `2fc353d`; спостереження людини, надане в чаті; `4133442` | Порядок оцінено оком; однаковий mtime вручну не перевірявся |
| AC-05, spec §5 | ROUTE `malformed limit values are rejected`, `boundary and zero-padded limits are accepted`, `invalid limit falls back to fifty with a warning`; STATE `warning is shown with empty and unreadable states` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0); на `/?limit=0` видно всі 6 записів і над таблицею `The limit value was not applied. Use a whole number from 1 to 1000. The default of 50 is in effect.`; HTTP 200 | прогін `npm run verify` агентом; `2fc353d`; спостереження людини, надане в чаті; `4133442` | Вручну перевірено лише `0`; на 6 записах перегляд не відрізняє типовий ліміт 50 від відсутності ліміту |
| AC-06, spec §5 | FAIL `missing home, missing projects or dangling root link is empty`, `no eligible files is empty`; LIST `a missing projects folder is an empty list` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Лише macOS |
| AC-07, spec §5 | FAIL `file in place of projects or home is unreadable`, `link loop at the root is unreadable`, `projects folder without list permission is unreadable`; ROUTE `file in place of projects or home is unreadable`; STATE `unreadable state replaces the empty state` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Пропусків не було; Windows не перевірено |
| AC-08, spec §5 | FAIL `failing project listing is skipped and counted`, `project without list permission is skipped`, `file removed between listing and metadata is skipped`, `failing metadata is counted by entry type`, `project without search permission counts entries by type`; STATE `only skipped entries show empty state with counts` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Частина збоїв підставлена; Windows не перевірено |
| AC-09, spec §5 | LIST `nested, foreign and service files never become rows` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Повнота переліку службових імен є припущенням spec §8 |
| AC-10, spec §5 | LINK `exactly four rejected links are counted and add no rows`, `each boundary condition rejects a link on its own`, `looping or inaccessible link target is rejected`, `hard links are listed as two sessions`, `letter case in the home or a link target does not move the boundary`; CWD `link targets are never opened` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Windows (junction, file symlink) не перевірено; F4 (регістр шляху) виправлено в `b0fd35a`, перевірено лише на macOS; на файловій системі з урахуванням регістру новий тест пропускається |
| AC-11, spec §5 | LINK `symlinked agent home lists the same sessions`, `symlinked projects folder is the boundary`; ROUTE `symlinked agent home lists the same sessions` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Пропусків не було; Windows не перевірено |
| AC-12, spec §5 | VIEW `markup in data is rendered as text`; ROUTE `markup in folder, file and cwd stays text end to end`; LIST `direction override in names becomes a replacement character`; CWD `cwd with unsafe characters is not used` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Рендер у браузері не перевірено; частина імен неможлива на Windows |
| AC-13, spec §5 | HG `skeleton tests pass unchanged`; SKEL (три тести); ROUTE `page keeps policy, reading line and static assets`, `started app accepts loopback only` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Незмінність `test/skeleton.test.js` прогін не доводить (diff не надано); вручну підтверджено лише роботу світлої й темної тем |
| AC-14, spec §5 | ROUTE `source tree is identical after every kind of request`, `source is only ever opened for reading` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Час доступу не порівнюється (Test plan) |
| AC-15, spec §5 | HG `foreign or missing host is refused on every route`, `local names with or without port are served`, `local host pattern accepts only the two names`, `request errors reveal no details`, `unexpected error reveals no details` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Запит із чужим `Host` до запущеного застосунку вручну не перевірено |
| AC-16, spec §5 | LIST `folders without cwd show derived paths`; VIEW `derived row is marked and has no name` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Справжнє кодування імен тек для не-латиниці та Windows є припущенням spec §8 |
| AC-17, spec §5 | LIST `non-uuid session file is listed` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Імена з теки справжнього користувача не звірялися |
| AC-18, spec §5 | CWD `foreign or nested cwd is ignored`, `unparseable record with cwd is ignored`, `record crossing the read window is ignored`, `last record without newline counts only at end of file`, `cwd length and long folder prefix limits`, `no more than the window is read from shown files only`, `file swapped for a link after listing is not read`, `file swapped for another file after listing is not read`, `file moved outside the projects folder after listing is not read`, `file swapped for a special file does not hang`, `every opened session file is closed`, `a failing close does not break the list` | ✔ названі тести, 2026-12-29 (`npm run verify`, exit 0) | прогін `npm run verify` агентом; `2fc353d` | Справжній іменований канал не перевіряється, лише сокет і прапори (spec, «Відоме обмеження») |
| NFR Передбачуваність, spec §6 | Тести AC-02; CI | ✔ тести AC-02 на macOS, 2026-12-29 | прогін `npm run verify` агентом; `2fc353d` | Інші ОС та CI не перевірено |
| NFR Стійкість, spec §6 | Тести AC-07, AC-08, AC-10 | ✔ тести AC-07, AC-08, AC-10, 2026-12-29 | прогін `npm run verify` агентом; `2fc353d` | Лише macOS; частина збоїв підставлена в тестах |
| NFR Переносимість, spec §6 | `npm run verify`; окремий тест не знайдено | частково: 85/85 на macOS, Node 26.14.0, 2026-12-29 | прогін `npm run verify` агентом; `2fc353d` | Linux, Windows, Node 22 і 24 не перевірено |
| NFR Простота залежностей, spec §6 | тест не знайдено; за spec це перегляд diff `package.json` на review | не перевірено | немає | Diff від бази не переглянуто в межах цієї записки |
| NFR Вигляд, spec §6 | тест не знайдено; за spec це огляд `npm run demo` | частково: світла й темна теми та вузький екран працюють коректно (людина, 2026-12-29) | спостереження людини, надане в чаті; `4133442` | Перенос довгого шляху не перевірено: шляхи у fixtures короткі |
| Security review, spec §6.1 | тест не знайдено; `/security-review` | не перевірено | немає | Обовʼязковий за spec |

Швидкодія та доступність сервісу: N/A за spec §6, тому рядків немає.

**Повний gate кандидата:**

~~~text
Команда: npm run verify
Дата: 2026-12-29
Коміт: 2fc353d9ef254ae3fdc8557a81bcde06fa2eb7b3
Результат: tests 85 / pass 85 / fail 0 / cancelled 0 / skipped 0 / todo 0
Код завершення: 0
Доказ: прогін агента (Node v26.14.0, macOS 27.3.1); "fixture mtimes pinned: 6 session files", "ℹ tests 85", "ℹ pass 85", "exit=0"
~~~

Попередній gate на `4133442`: 84/84, exit 0 (вивід, наданий людиною).

- **Екран і HTTP (на `4133442`):** `http://127.0.0.1:4180/?limit=3`: HTTP 200, три записи, `Showing 3 of 6 sessions`. `/?limit=0`: HTTP 200, усі 6 записів і повідомлення про незастосований `limit` над таблицею. За `limit=3` показано три найновіші; світла й темна теми працюють коректно. Вузький екран: норм. Перенос довгого шляху: не перевірено, бо шляхи короткі.
- **Автоматичний запуск:** не перевірено.
- **Блокування merge:** не перевірено.
- **Hook у репо:** не перевірено.

Код завершення 0 не доводить пропущену перевірку. Якщо потрібний для AC тест має skipped чи todo, це прогалина. Лічильник усіх тестів не замінює відповідності вимогам.

## 3. Сила одного тесту

Обери один зрозумілий критерій. Наприклад, порядок двох сесій з однаковим часом зміни: якщо тест має лише різні дати, він не перевіряє це правило.

- **Критерій:** `<ID і джерело>`.
- **Тест:** `<файл, назва>`.
- **Звідки очікування:** `<правило spec; чому очікування незалежне від production-функції>`.
- **Історичний RED:** `<власний хеш/стан, команда, точний рядок падіння й причина; або доказ не збережено>`.
- **Історичний GREEN:** `<його версія та результат; або поведінка працювала до змін>`.
- **GREEN кандидата:** `<посилання на фактичний запуск у §2>`.
- **Яку помилку тест може пропустити:** `<конкретний сценарій>`.
- **Перевірка чутливості:** `<фактично виконана на ізольованій копії: версія, зміна, команда й результат / не запускалася; лише гіпотеза>`.

Історичний RED має право належати старій версії: це доказ розвитку тесту, не приймання поточного коду. Помилка імпорту або середовища не є поведінковим RED. Якщо тест був зелений відразу, поясни наявну поведінку або слабкість перевірки; не вимагай штучного падіння.

Контрольована мутація необовʼязкова для цієї вправи. Її запускають тільки в окремій одноразовій копії точного коміту із синтетичними даними. Робочу реалізацію, видані fixtures та особисті логи заради демонстрації не змінюємо.

## 4. Незалежне ревʼю та виправлення

- **Рецензент:** `<свіжа сесія/модель або колега; дата>`.
- **Обсяг:** `<точні базовий і кандидатний хеші; вся зміна фічі>`.
- **Отримані джерела:** `<spec, SAD, ADR, задачі, diff, код, тести, фактичні докази>`.
- **Права:** `<фактичне технічне обмеження / лише інструкція не редагувати>`.
- **Звіт:** `<точний шлях у docs/features/session-index/_review/ або інший фактичний запис>`.
- **Вердикт і межі:** `<PASS / CHANGES REQUESTED або фактичний вердикт колеги; що не перевірено>`.

Три погляди на один обсяг. Другий і третій запускаються після першого в свіжому контексті; порожній список із названими межами теж результат.

| Погляд | Інструмент | Обсяг | Знахідок | Звіт |
|---|---|---|---|---|
| Ревʼю за spec | `/sdd:review session-index` або відповідник | `<FEATURE_BASE_COMMIT..CANDIDATE_COMMIT>` | `<число>` | `<шлях у _review/>` |
| Коректність коду | `/code-review medium <BASE>...<CANDIDATE>` або запит C | `<той самий діапазон>` | `<число або «не знайдено в обсязі»>` | `<де збережено вивід>` |
| Безпека | `/security-review` або блок «безпека» запиту C | `<той самий діапазон>` | `<число або «не знайдено в обсязі»; класи, які дивились>` | `<де збережено вивід>` |

| Знахідка та місце | Вплив / порушене правило | Рішення людини | Виправлення й повторна перевірка |
|---|---|---|---|
| `<ID, file:line, джерело>` | `<наслідок і доказ>` | `<виправити / відкласти: чому, хто, коли / відхилити: доказ>` | `<новий хеш, команда, результат і повторний review / не застосовується>` |

Якщо знахідок немає, напиши «не знайдено в перевіреному обсязі» та назви межі. Вигадувати дефект не потрібно. Зміни коду або тестів створюють нового кандидата: повтори його gate, зачеплені ручні сценарії й незалежне ревʼю. Старі звіти залишаються історією.

Відкладений дефект, який порушує погоджений AC або безпеку, не стає прийнятним через запис у таблиці. Потрібне виправлення чи явне нове погодження вимог із наступною перевіркою.

## 5. Рішення людини

- **Перевірений кандидат:** `<повний хеш>`.
- **Моє рішення:** `<прийнято / не прийнято / прийнято з явно погодженим обмеженням>`.
- **Підстава:** `<усі AC/NFR/DoD підтверджено; review завершено; або конкретні прогалини>`.
- **Обмеження й залишковий ризик:** `<що не перевірено, чому це припустимо або що блокує приймання>`.
- **Хто погодив і коли:** `<імʼя, дата>`.
- **Наступна дія:** `<потрібне виправлення / тема для уроку 6>`.
- **Один висновок для Learning:** `<що пропустило помилку; який тест, уточнення або gate варто обговорити; або чому нового механізму не потрібно>`.

Це локальне приймання. Воно не запускає автоматично ship, push, PR, merge чи deploy. Рекомендація скіла перейти далі не замінює дозволу людини.

## Перевір себе

- [ ] База та кандидат названі повними хешами; стан Git і зміни доказових документів зрозумілі.
- [ ] Усі задачі завершені; кожен AC і потрібна NFR мають доказ кандидата або чесну прогалину.
- [ ] Є фактичний gate; skipped, todo й межі не сховані.
- [ ] Один тест пояснено без штучного RED; історичні докази мають власні версії.
- [ ] Незалежне ревʼю охопило всю зміну; findings мають рішення, після виправлень перевірки оновлено.
- [ ] Рішення про приймання моє; обмеження й наступна дія записані.
