---
status: Draft
owner: "maintainer"
reviewers: ["maintainer"]
updated_at: "2026-12-29"
feature_size: S
target_surfaces: [web-frontend, backend-service]
---

# Software Architecture Document — session-index

> Джерела: [spec.md](spec.md), [CONTEXT.md](../../../CONTEXT.md), [карта архітектури](../../architecture-map.md) (`reflects_commit: 272ddd5`, код звірено з поточним), [дизайн-система](../../design-system.md), репозиторні [ADR-0001](../../adr/0001-read-only-agent-home-closed-field-list.md) і [ADR-0003](../../adr/0003-server-rendered-html-csp-state-in-url.md).
> Описані тут зміни **реалізовано** (задачі T1–T8). «Стан зараз» у §3 і §5 означає стан до реалізації.

## 1. Introduction and goals

**Intent.** Розробник бачить на головній сторінці недавні сесії Claude Code з усіх проєктів, розуміє, до якого проєкту належить кожна, і чи повний список (spec §2).

**Top-3 quality goals (сценарії в §10):**

1. Приватність і лише читання: з вмісту сесії назовні виходить тільки відповідний `cwd`, у джерело нічого не пишеться.
2. Стійкість: збій одного проєкту, файла чи посилання не валить сторінку й сервер.
3. Передбачуваність: ті самі дані й ліміт дають той самий порядок на кожній системі.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| розробник | знаходить недавню сесію | No |
| maintainer | погоджує вимоги, SAD і ADR | Yes |

**Decision overrides.**

- **Decision override: маршрут без стадій `ux-flows`, `sequences`, `data-model`, `api`, `screens`**, rationale: навчальний override, погоджений для цієї вправи. `.size=S` і `.route=standard` не змінюються. Це **не** штатне правило «`standard` пропускає UI чи API»: нова сторінка й HTTP-контракт тут є. Тому їхній зміст зібрано в цьому SAD: потік із помилковими гілками (§6), стани сторінки та HTTP-контракт (§5). `tasks` і `plan-tests` беруть їх звідси й не чекають на `screens.md`, `openapi.yaml` чи `ux-flows.md`. `data-model` не потрібен і по суті: бази даних і міграцій немає.

## 2. Constraints

**Technical.**
- Node >=22 (`.nvmrc` 24; CI: 22, 24, 26 на Linux, macOS, Windows), ESM.
- `express ^5.2.1`, єдина залежність; dev-залежностей немає.
- Бази даних і збірки фронтенду немає; HTML рендерить сервер (репозиторний ADR-0003).
- Слухаємо лише `127.0.0.1`; CSP у `layout()` не змінюється.

**Organisational.**
- Навчальна вправа, один maintainer, дедлайну й оцінки трудовитрат немає.

**Conventions.**
- [AGENTS.md](../../../AGENTS.md), `.claude/rules/{javascript,tests,views}.md`, [views/AGENTS.md](../../../views/AGENTS.md).
- Named exports, без класів, синхронний `node:fs`, префікс `node:`; значення з даних у HTML лише через `esc()`.
- Ворота: `npm run verify`.

**Regulatory / external.**
- Дані confidential (spec §6.1). Нічого не зберігається й не передається за межі машини.
- Читання вмісту обмежене переліком репозиторного ADR-0001; S1 бере лише `cwd`.

## 3. Context and scope

Локальний дашборд читає домашню теку Claude Code на машині розробника й показує її як сторінку. Межа довіри проходить двічі: між браузером і сервером (чужа вебсторінка може спробувати дістатися `127.0.0.1`) та між сервером і файлами домашньої теки (імена, посилання й вміст вважаємо неперевіреними).

<!-- brownfield: каркас із /api/health і заглушкою /; файлів сесій код ще не читає -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| розробник | Person | відкриває головну сторінку в браузері |
| домашня тека Claude Code (`CLAUDE_HOME`) | System (external, лише читання) | переліки, метадані, обмежене читання `cwd` |
| мережеві сервіси | — | немає, свідомо |

**C4 Context (L1):**

```mermaid
C4Context
    title session-index - System Context

    Person(dev, "Розробник", "Шукає недавню сесію")
    System(app, "agent-ops-dashboard", "Локальний дашборд на 127.0.0.1")
    System_Ext(home, "CLAUDE_HOME", "Файли сесій Claude Code на диску")

    Rel(dev, app, "Відкриває список сесій", "HTTP")
    Rel(app, home, "Лише читає", "файлова система")
```

## 4. Solution strategy

1. **Дві поверхні в одному процесі.** `backend-service` (Express: маршрут, перевірка імені, читання джерела) і `web-frontend` (серверний HTML). Окремого деплою чи клієнтського застосунку немає.
2. **UI-архітектура: серверний рендер.** Успадковано з репозиторного ADR-0003: без клієнтського JavaScript для списку, стан (`limit`) живе в адресі.
3. **Прямий імпорт адаптера.** `server.js` імпортує `listSessions` з `lib/claude/index.js`, реєстр не розширюється ([ADR-0001](adr/0001-import-claude-session-index-directly.md)).
4. **Спершу метадані, потім вміст.** Перелік, підрахунки, сортування й ліміт будуються без читання файлів; `cwd` читається лише для показаних рядків (FR-04, FR-14).
5. **Без кешу.** Кожен запит читає диск наново. Репозиторний ADR-0006 (мемо) стосується чисел із журналів і тут не застосовується.

## 5. Building block view

Шари лишаються як є: `server.js` складає сторінку, `lib/` читає джерело, `views/` перетворює дані на рядок HTML. `views/` не імпортує `lib/`.

**Наявні файли (стан до реалізації):**

| Файл | Що є |
|---|---|
| `server.js` | `express.static`, `GET /api/health`, `GET /` із заглушкою; прямі імпорти `claudeHome` і `listSources` |
| `lib/claude/index.js` | `claudeHome()`, `projectsDir()`, `registerSource()` |
| `lib/sources.js` | реєстр `id`, `label`, `home`; `listSessions()` згадано лише в коментарі |
| `views/layout.js` | `esc`, `icon`, `layout`, `empty` |
| `public/style.css` | `.sub`, `.note`, `.empty`, `.table-wrap`, `.num`, `.id`, `.dim`, `.project*` |
| `test/`, `fixtures/claude-home/` | три тести скелета; шість синтетичних сесій у трьох проєктах |

**Заплановані зміни:**

| Файл | Зміна |
|---|---|
| `server.js` | перевірка `Host` **перед** `express.static`; розбір `limit`; `GET /` викликає `listSessions` і `renderSessionIndex`; обробник помилок останнім |
| `lib/claude/index.js` | новий експорт `listSessions({ limit })` |
| `views/session-index.js` (новий) | `renderSessionIndex(model)`: body сторінки, формат часу й розміру |
| `public/style.css` | модифікатор `.stacked` для комірки проєкту |
| `views/AGENTS.md` | другий файл шару |
| `AGENTS.md` | «Де що лежить»: `lib/claude/index.js` також віддає `listSessions` |
| `docs/design-system.md` | реєстрація `.project.stacked` і текстової позначки похідного шляху |
| `test/` | нові `*.test.js`; склад визначає `plan-tests` |

Не змінюються: `lib/sources.js`, `views/layout.js`, `public/theme.js`, `test/skeleton.test.js`, `test/helpers.js`, `package.json`.

**C4 Container (L2):**

```mermaid
C4Container
    title session-index - Containers

    Person(dev, "Розробник")

    Container_Boundary(app, "agent-ops-dashboard") {
        Container(web, "web-frontend", "HTML + CSS", "views/, public/: сторінка зі списком")
        Container(api, "backend-service", "Node + Express 5", "server.js: Host, limit, маршрути")
        Container(claude, "Claude adapter", "lib/claude", "Перелік, метадані, cwd")
    }

    System_Ext(home, "CLAUDE_HOME", "projects/тека/сесія.jsonl")

    Rel(dev, api, "GET /", "HTTP")
    Rel(api, claude, "listSessions()", "прямий імпорт")
    Rel(claude, home, "Читає", "node:fs")
    Rel(api, web, "renderSessionIndex(), layout()", "виклик функції")
    Rel(web, dev, "HTML і CSS", "HTTP")
```

### HTTP contract

**`GET /`** (`HEAD` обробляє Express тим самим маршрутом).

| Параметр | Тип | Дефолт | Правило |
|---|---|---|---|
| `limit` (query, необовʼязковий) | рядок із цифр `0`–`9` | `50` | дійсний, якщо означає число 1–1000 (`007` це 7). Порожній, `0`, понад 1000, будь-який нецифровий символ, повтор параметра: діє 50 і сторінка показує попередження. Інші назви параметрів (зокрема `Limit`, `limit[]`) ігноруються |

**Відповіді:**

| Умова | Статус | `Content-Type` | Тіло |
|---|---|---|---|
| список, порожньо, часткові пропуски, непрочитане джерело, неправильний `limit` | 200 | `text/html; charset=utf-8` | сторінка (стани нижче) |
| `Host` не локальний, **усі маршрути й статика** | 403 | `text/plain; charset=utf-8` | `Forbidden` |
| HTTP/1.1 без `Host` | 400 | — | відповідає сам Node до застосунку, без даних |
| помилка з наявним статусом 4xx (зокрема 412 і 416 статики) | той самий 4xx | `text/plain; charset=utf-8` | загальна назва статусу, без тексту помилки й запису в консоль |
| неочікувана помилка застосунку | 500 | `text/plain; charset=utf-8` | `Internal error`, без тексту помилки, стека й запису в консоль |

Локальний `Host` відповідає `^(127\.0\.0\.1|localhost)(:\d+)?$` без урахування регістру. Якщо відповідь уже почато (`res.headersSent`), обробник лише закриває зʼєднання й нічого не передає стандартному обробнику Express, який пише в консоль.

Для локального `Host` інше поводиться як зараз: `OPTIONS` на наявних маршрутах відповідає сам Express (200, `Allow`), решта методів і невідомі шляхи дають 404.

**`GET /api/health`** не змінює формат: `{ ok: true, sources: [{ id: string, label: string }], claudeHome: string }`; додається тільки перевірка `Host`. JSON-ендпоінта для списку сесій у S1 **немає** (roadmap, крок 4).

**Дані сторінки** (результат `listSessions({ limit })`):

| Поле | Тип | Значення |
|---|---|---|
| `status` | `'ok'` \| `'unreadable'` | чи отримано перелік теки проєктів; відсутня тека це `'ok'` з порожнім списком |
| `sessions` | масив рядків | не довший за `limit`, у порядку нижче |
| `total` | ціле ≥0 | придатні файли з отриманими метаданими |
| `skippedProjects` | ціле ≥0 | теки проєктів, перелік яких не отримано |
| `skippedFiles` | ціле ≥0 | файли, метадані яких не отримано |
| `rejectedLinks` | ціле ≥0 | відхилені symlink (FR-11) |

| Поле рядка | Тип | Значення |
|---|---|---|
| `sessionId` | string | імʼя файла без `.jsonl`; небезпечні символи замінено на `U+FFFD` |
| `projectName` | string \| null | остання непорожня частина `cwd` (поділ за `/` і `\`); `null` для похідного шляху або якщо частини немає |
| `projectPath` | string | відповідний `cwd` без змін або похідний шлях (FR-02) з `U+FFFD` замість небезпечних |
| `derived` | boolean | `true`, якщо шлях відновлено з імені теки |
| `sizeBytes` | ціле ≥0 | розмір файла |
| `mtimeMs` | ціле | час зміни, мілісекунди, дрібніші частки відкинуто |

Усередині адаптера `dev`, `ino`, `size` і `mtimeMs` лишаються `BigInt` (`lstatSync` і `fstatSync` з `{ bigint: true }`); у модель `sizeBytes` і `mtimeMs` віддаються як `Number(...)`.

За `status: 'unreadable'` масив порожній, а всі лічильники 0.

**Аргумент view:** `renderSessionIndex({ ...результат listSessions, claudeHome, invalidLimit })`: крім полів із таблиць вище, `claudeHome` (string) це шлях домашньої теки для рядка `Reading …`, а `invalidLimit` (boolean) дорівнює `true`, коли параметр `limit` недійсний.

**Порядок:** `mtimeMs` за спаданням, далі імʼя теки проєкту, далі імʼя файла за зростанням; порівняння рядків операторами `<` і `>` (без локалі). Спершу сортування всіх, потім обрізання.

### Page states

Незмінне в усіх станах: `layout({ title: 'agent-ops' })`, `<h1>agent-ops</h1>`, `<p class="sub">Reading {claudeHome()}</p>`. Інтерфейс англійською.

| Стан | Умова | Вміст (після `Reading …`) | Компоненти |
|---|---|---|---|
| Список | `total` від 1 до `limit` | таблиця `Project`, `Session`, `Size`, `Modified` | `.table-wrap`, `table` |
| Обрізаний | `total > limit` | `Showing {N} of {total} sessions` і таблиця | `.sub` |
| Порожній | `status ok`, `total = 0` | `No Claude Code sessions found.` | `empty()` |
| Джерело не читається | `status unreadable` | `Could not read the Claude Code projects folder.`, без порожнього стану | `.note` |
| Часткові пропуски (поверх списку чи порожнього) | лічильник > 0 | окремий `Note` на кожен ненульовий: `Skipped projects that could not be read: {n}`, `Skipped session files that could not be read: {n}`, `Rejected links: {n}` | `.note` |
| Неправильний `limit` (поверх будь-якого) | параметр недійсний | `The limit value was not applied. Use a whole number from 1 to 1000. The default of 50 is in effect.` Введене значення не повторюємо | `.note` |

Порядок блоків: попередження про `limit`, пропуски, лічильник показаних, потім таблиця, порожній стан або помилка. Стану завантаження немає.

**Комірки рядка** (`td` з `data-label` для екрана до 720px):

- `Project`: `.project.stacked` без кольорової мітки. `.project-name` (якщо є), під нею `.project-path`, обидва переносяться без обрізання. За `derived: true` після шляху видимий текст `derived path` класом `.dim`.
- `Session`: `td.id` з обрізанням і повним значенням у `title` (як у дизайн-системі).
- `Size`: `td.num`. До 1024 байтів `512 B`; далі ділимо на 1024 і показуємо `KB`, `MB`, `GB` з одним знаком після крапки (`1.5 KB`). Якщо округлене значення сягає 1024, беремо наступну одиницю: `1.0 MB`, а не `1024.0 KB`.
- `Modified`: `td.when`, місцевий час `YYYY-MM-DD HH:mm` з методів `Date` (не `toLocaleString`).

**Новий примітив** `NEW: .project.stacked`: наявна `.project` ставить назву й шлях в один рядок і обрізає шлях, а FR-02 вимагає шлях під назвою з переносом. Інших нових компонентів немає; inline-стилів і скриптів немає.

## 6. Runtime view

**Critical flow 1: відкриття списку** (US-01, US-02, US-03)

```mermaid
sequenceDiagram
    actor Dev as Розробник
    participant Api as backend-service
    participant Claude as Claude adapter
    participant Home as CLAUDE_HOME
    participant Web as web-frontend

    Dev->>Api: відкриває головну сторінку
    alt імʼя запиту не локальне
        Api-->>Dev: відмова без даних
    else локальне імʼя
        Api->>Api: перевіряє limit, інакше 50 і попередження
        Api->>Claude: перелік із лімітом
        Claude->>Home: перевіряє домашню теку й теку проєктів
        alt теки проєктів немає
            Claude-->>Api: порожній перелік
        else інша помилка переліку
            Claude-->>Api: джерело не читається
        else перелік отримано
            loop кожна тека проєкту
                Claude->>Home: перелік і метадані
                Note over Claude,Home: збій проєкту чи файла додається до пропусків, поганий symlink до відхилених
            end
            Claude->>Claude: сортує все, обрізає за лімітом
            Claude->>Home: читає cwd лише для показаних
            Claude-->>Api: рядки, total і лічильники
        end
        Api->>Web: модель і попередження
        Web-->>Api: HTML з екранованими значеннями
        Api-->>Dev: сторінка
    end
    opt неочікувана помилка
        Api-->>Dev: загальна помилка без подробиць
    end
```

**Critical flow 2: безпечне читання `cwd` одного рядка** (FR-14, AC-18)

```mermaid
sequenceDiagram
    participant Claude as Claude adapter
    participant Home as CLAUDE_HOME

    Claude->>Home: відкриває файл без очікування й без переходу за посиланням
    alt відкрити не вдалося
        Claude->>Claude: похідний шлях
    else відкрито
        Claude->>Home: перевіряє відкритий файл
        alt не звичайний, інший файл або вже поза текою проєктів
            Claude->>Claude: вміст не читає, похідний шлях
        else той самий файл
            Claude->>Home: читає не більше 65536 байтів
            alt є відповідний cwd у повному рядку
                Claude->>Claude: назва й шлях із cwd
            else жодного відповідного cwd або помилка читання
                Claude->>Claude: похідний шлях, помилку не виводить
            end
        end
        Claude->>Home: закриває файл
    end
```

**Правила реалізації потоку:**

- **Корінь.** Одне правило для `statSync` домашньої теки й `projects`, `realpathSync.native(projects)` та `readdirSync(projects)`: `ENOENT` дає порожній перелік; не тека, `EACCES`, `ELOOP` та інші помилки дають `unreadable`. Теку без права читання `stat` пропускає, а падає вже `readdirSync`. Перевірка домашньої теки окремо потрібна, бо на Windows шлях крізь файл може давати `ENOENT`. Межа symlink це `realpathSync.native(projects)`: він повертає написання з диска, тому регістр у `CLAUDE_HOME` чи в цілі посилання не зсуває межу.
- **Записи кореня.** Тека це проєкт. Symlink лише класифікується (рядків не додає). Решту ігноруємо.
- **Записи проєкту.** Тільки імена файлів сесій (spec §1: `*.jsonl` без `agent-*.jsonl` та `*.orphaned-*.jsonl`): звичайний файл отримує `lstatSync(..., { bigint: true })`, symlink класифікується.
- **Symlink прийнятий**, якщо `realpathSync.native` вдається і ціль або основна сесія (`корінь/проєкт/файл сесії`), або тека проєкту (`корінь/проєкт`). Інакше `rejectedLinks`.
- **Читання.** `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` (на Windows двох останніх прапорів немає, тоді 0). Після відкриття: `fstatSync(fd, { bigint: true })` показує звичайний файл із тими самими `dev` та `ino`, що в переліку; `realpath` шляху лежить у корені й веде на той самий файл.
- **Розбір.** Кожен рядок розбираємо окремо: рядок, що не розбирається або не є обʼєктом (зокрема `null`), пропускаємо й читаємо далі. Останній фрагмент без `\n` беремо лише тоді, коли файл прочитано до кінця. Відповідність `cwd`: `cwd.replace(/[^A-Za-z0-9]/g, '-')` (одиниці UTF-16) дорівнює імені теки; за довжини понад 200 імʼя теки починається з перших 200. Довжина `cwd` не більше 4096, без небезпечних символів. Перший відповідний.

## 7. Deployment view

<!-- N/A: той самий локальний процес (`npm run demo` / `npm start`), інфраструктура, моніторинг і масштабування не змінюються -->

N/A: фіча не додає процесів, портів чи сховищ.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging | нових записів немає; помилки читання, розбору й запиту не виводяться в консоль | FR-14, AGENTS.md «Чого не робити» |
| Access control | облікових записів немає; `127.0.0.1` плюс перевірка `Host` | FR-13, §5 |
| Error handling | очікуваний збій стає станом або лічильником; `catch` без привʼязки з дефолтом. Виняток: там, де треба відрізнити `ENOENT` від інших помилок (корінь джерела), код помилки читаємо | `.claude/rules/javascript.md`, §6 |
| Escaping / CSP | кожне значення з даних через `esc()`, також у `title`; CSP без змін | `.claude/rules/views.md` |
| Read-only | лише `stat`, `lstat`, `realpath`, `readdir`, `open` на читання | AGENTS.md «Межі» |
| Dates | місцевий час машини, цифровий формат | FR-03 |
| Internationalisation | N/A, інтерфейс англійською | spec §6 |
| Events, caching | N/A | §4 |

Відступи від канону вигляду (spec §6 і це рішення): немає перемикача ліміту й «All N», немає кольорової мітки, шлях під назвою з переносом, похідний шлях позначено текстом `derived path`, а не зірочкою (зірочка без легенди не пояснює себе).

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | [Import the Claude session index directly into server.js](adr/0001-import-claude-session-index-directly.md) | Accepted | §4, §5 |

Успадковані репозиторні рішення (не входять у таблицю фічі): ADR-0001 (лише читання, закритий перелік полів), ADR-0003 (серверний HTML, стан в адресі).

Рішення без окремого ADR, бо переробити їх дешево або їх уже задано: лише `GET /` без JSON; 200 для непрочитаного джерела й 403 для чужого імені; розмір у `KB` по 1024 (закриває припущення spec §8 про формат розміру).

## 10. Quality requirements

**QG-1. Приватність і лише читання**
- **When:** список відкрито на даних з чужим `cwd`, вкладеним `cwd`, текстом розмови поруч, підміненим файлом; або запит прийшов з чужим імʼям.
- **Then:** на сторінці й у консолі немає тексту розмови, чужого `cwd` чи тексту помилки; читається не більше 65536 байтів на показаний рядок; файли джерела не змінені; чуже імʼя отримує відмову.
- **How verify:** AC-14, AC-15, AC-18 на тимчасових синтетичних даних; `/security-review`.

**QG-2. Стійкість**
- **When:** один проєкт, файл чи посилання недоступні або зіпсовані.
- **Then:** «Збій одного проєкту, файла чи посилання не валить сторінку й сервер» (spec §6).
- **How verify:** AC-07, AC-08, AC-10 на тимчасових синтетичних даних.

**QG-3. Передбачуваність**
- **When:** повторні запити на тих самих даних, зокрема з однаковим часом зміни.
- **Then:** «Ті самі дані й ліміт дають той самий порядок на кожній системі» (spec §6).
- **How verify:** AC-02 у матриці CI.

Решта NFR spec §6: переносимість (`npm run verify` на Linux, macOS, Windows і Node 22, 24, 26; сценарії, які система не дозволяє створити, пропускаються з названою причиною), одна залежність (diff `package.json` на review), вигляд (огляд `npm run demo` у двох темах). Швидкодія й доступність: N/A за spec §6.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| `dev`/`ino` з `fstat` і `lstat` можуть не збігатися на Windows, тоді всі рядки стануть похідними | Medium | `{ bigint: true }`; AC-01 у CI на Windows покаже розбіжність; перевірку тотожності не послаблювати без рішення людини | maintainer |
| Заміна проміжної теки між перевіркою й читанням (TOCTOU) | Low | читаємо лише вже відкритий дескриптор із тотожністю показаного файла; атакувальник із правом запису в домашню теку поза моделлю загроз | maintainer |
| `cwd` узгоджений з іменем теки, але не обовʼязково справжній | Low | показуємо лише як текст, за ним нічого не відкриваємо (spec §6.1) | maintainer |
| Перелік службових файлів може бути неповним (spec §8) | Low | звірити з іменами власної теки без читання вмісту, before `/sdd:ship` | maintainer |
| Кодування імені теки для не-латиниці не підтверджене (spec §8) | Low | помилка дає лише похідний шлях; перевірити before `/sdd:ship` | maintainer |
| Час зміни може не відповідати активності сесії (spec §8) | Low | перевірити на власній теці before `/sdd:ship` | maintainer |
| Типового ліміту 50 може бути замало (spec §8) | Low | переглянути після першого використання, before `/sdd:ship` | maintainer |
| Symlink і нечитабельні теки можуть не створюватися на частині CI (spec §8) | Low | пропуск із названою причиною; перевірити за першим прогоном CI, before `/sdd:ship` | maintainer |
| Синхронне читання до 1000 файлів блокує процес на час запиту | Low | локальний дашборд одного користувача; NFR швидкодії N/A | maintainer |

**Accepted debt:**
- `GET /` привʼязаний до Claude Code, а коментар `lib/sources.js:3-8` обіцяє інше (ADR-0001 фічі; крок 5 roadmap).
- Тести скелета не перевіряють директиви CSP і привʼязку до `127.0.0.1`.
- `docs/architecture-map.md` застаріє після реалізації; оновлює `survey`.

## 12. Glossary

| Term | Meaning |
|---|---|
| сесія | файл `<sessionId>.jsonl` безпосередньо в теці проєкту; вкладені й службові файли не є сесіями ([CONTEXT.md](../../../CONTEXT.md)) |
| проєкт | тека проєкту в домашній теці джерела |
| індекс сесій | перелік сесій усіх проєктів із метаданих файлів |
| джерело | coding-агент, чиї сесії читає дашборд; тут Claude Code |
| похідний шлях | шлях, відновлений з імені теки за FR-02; неточний |
| відповідний `cwd` | поле `cwd` верхнього рівня, що проходить перевірку FR-14 |
| небезпечні символи | керівні та знаки напряму тексту (spec §1) |
