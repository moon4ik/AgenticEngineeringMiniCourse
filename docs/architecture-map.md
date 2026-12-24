---
status: current
mode: current
updated_at: "2026-12-24"
reflects_commit: "272ddd5"
language: "node >=22 (ESM), .nvmrc 24"
build_cmd: ""
test_cmd: "npm run verify"
lint_cmd: ""
migration_tool: ""
frontend: "server-rendered HTML strings + vanilla CSS (no framework)"
---

# Architecture map — agent-ops-dashboard

> Поточна архітектура (що є зараз), створена `survey`. Оновлюється `survey` після дрейфу від `reflects_commit`. Авторські документи (`AGENTS.md`, `docs/adr/`, `views/AGENTS.md`) мають пріоритет; тут вони лише зведені.

## Stack

- Language / runtime: Node >=22, ESM (`package.json:5,7-9`), Node 24 у `.nvmrc`; CI ганяє 22/24/26 на Linux/macOS/Windows (`.github/workflows/verify.yml`).
- Frameworks: рівно одна залежність, `express ^5.2.1` (`package.json:19-21`). Dev-залежностей нуль.
- Build: немає (`build_cmd` порожній). Test: `npm run verify` = `node --test` по `test/*.test.js` (`package.json:16`); `preverify` вирівнює mtime фікстур. Lint: немає.

## C4 — system as it is

```mermaid
C4Container
    title Current containers — agent-ops-dashboard
    Person(dev, "Розробник", "Відкриває дашборд у браузері на своїй машині")
    Container(server, "server.js", "Node + Express 5", "Маршрути, складання сторінок, 127.0.0.1:4180")
    Container(views, "views/layout.js", "JS template strings", "layout, esc, empty, icon; CSP")
    Container(registry, "lib/sources.js", "JS Map", "Реєстр адаптерів джерел")
    Container(claude, "lib/claude/index.js", "JS", "Адаптер Claude Code")
    Container(assets, "public/", "CSS + JS", "style.css, theme.js через express.static")
    ContainerDb(home, "CLAUDE_HOME", "Файли JSONL (лише читання)", "projects/<dir>/<sessionId>.jsonl")
    Rel(dev, server, "HTTP")
    Rel(server, views, "layout()")
    Rel(server, registry, "listSources()")
    Rel(server, claude, "claudeHome()")
    Rel(claude, registry, "registerSource() на імпорті")
    Rel(claude, home, "будує шлях; читання ще немає")
    Rel(server, assets, "express.static")
```

## Module inventory

| Module | Path | Layers | Wired at | Responsibility |
|---|---|---|---|---|
| server | `server.js` | routes + page assembly | entry (`package.json:11`) | `/api/health`, `/`, static, listen на `127.0.0.1` (`server.js:26-30`) |
| source registry | `lib/sources.js` | domain registry | `server.js:5` | `registerSource/getSource/listSources`, `Map` у замиканні (`lib/sources.js:12-28`) |
| Claude adapter | `lib/claude/index.js` | infra adapter | `server.js:4` (імпорт = реєстрація) | `claudeHome()`, `projectsDir()`, `registerSource({id:'claude',...})` (`lib/claude/index.js:13-18`) |
| views | `views/layout.js` | HTML shell | `server.js:6` | `esc`, `icon`, `layout`, `empty`; жодних імпортів (`views/layout.js:3,40,58,96`) |
| assets | `public/style.css`, `public/theme.js` | static | `server.js:11` | єдиний стиль (токени як CSS-змінні), тема до першого кадру |
| scripts | `scripts/*.mjs` | standalone | `package.json:10-17` | demo, pin-fixture-mtimes, verify-hook, cert-check. `startDemo()` у `demo.mjs` — друга точка запуску: примусово ставить фікстури та порт 4180, потім імпортує `app` і сам слухає `127.0.0.1` (`scripts/demo.mjs:8-26`) |
| tests | `test/` | gates | `package.json:16` | `helpers.js`, `oracle.js`, `skeleton.test.js` |

Зараз працюють лише `/api/health` і заглушка `/`; сторінки сесій ще не збудовані (див. `docs/roadmap.md`, крок 1 `session-index`).

## Conventions (cited — the rules a new feature must match)

- **Module wiring / registration:** адаптер викликає `registerSource()` на імпорті, а `server.js` мусить його імпортувати — інакше `listSources()` його не покаже — `lib/claude/index.js:13`, `server.js:4`.
- **Error handling:** `throw new Error('текст')`, без кодів і власних класів; `catch` без привʼязки з дефолтом — `lib/sources.js:15,25`, `.claude/rules/javascript.md`.
- **IDs:** id джерела — рядок (`'claude'`); id сесії — імʼя файла `<sessionId>.jsonl` — `lib/claude/index.js:14`, `CONTEXT.md` (сесія).
- **Persistence / DB access:** БД немає. Стан сесій — лише читання файлів з `CLAUDE_HOME`; власне сховище дашборду має лежати поза домашньою текою агента — `docs/adr/0001-read-only-agent-home-closed-field-list.md`, `docs/adr/0002-dashboard-store-outside-agent-home.md`; кеш лише в памʼяті — `docs/adr/0006-in-memory-memo-no-persisted-cache.md`.
- **Migrations:** немає.
- **Tests:** `node:test` + `node:assert/strict`; сервер через `startServer()` на порту 0; `CLAUDE_HOME` ставиться імпортом `helpers.js` на фікстури; підрахунки з диска через `oracle.js` без shell — `test/helpers.js:9-24`, `test/skeleton.test.js:5-6`, `test/oracle.js:1-5`. `*.check.js` — ручні контракти, не ворота.
- **Files / style:** синхронний `node:fs`, named exports, без класів, префікс `node:` — `.claude/rules/javascript.md`.
- **Inter-module communication:** прямі виклики функцій; сторінки не знають про `lib/*` (вʼю — кінцева точка графа) — `views/AGENTS.md`.
- **UI / styling:** сторінка = рядок → `layout()` → `res.type('html').send()` — `server.js:18-24`; деталі нижче.

## Datastores

| Store | Engine | Accessed via | Notes |
|---|---|---|---|
| Домашня тека агента | файли JSONL у `$CLAUDE_HOME/projects/<dir>/<id>.jsonl` | поки нічим: `projectsDir()` (`lib/claude/index.js:10-12`) | Поточний код не читає файлів сесій: `projectsDir()` лише будує шлях і не має викликів. Читання метаданих і JSONL заплановане: лише читання; переліки з метаданих (імʼя, розмір, mtime); вміст JSONL тільки де специфікація вимагає (`AGENTS.md`, «Межі») |
| Сховище дашборду | немає зараз | — | заплановано поза `CLAUDE_HOME` (ADR-0002; roadmap крок 4) |

## Frontend / UI foundation

- **Component library / design system:** власна, описана в `docs/design-system.md` (інвентар компонентів); шеринг-примітиви у `views/layout.js` (`esc`, `icon`, `empty`).
- **Design tokens:** CSS-змінні на початку `public/style.css:5-14` (`--bg`, `--surface`, `--line`, `--text`, `--muted` …); світла/темна тема тими ж токенами, системна за замовчуванням — `docs/adr/0004-theme-same-tokens-system-first.md`, `public/theme.js`.
- **Styling approach:** один vanilla-файл `public/style.css`; без Tailwind/модулів/збірки.
- **Shared primitives:** `layout()` (шапка, навігація `NAV` у `views/layout.js:47`, футер), `empty()`, `icon()` зі спрайтом `ICONS` (`views/layout.js:19`); нову іконку додають у `ICONS`. `body`, `head`, `nav` вставляються в `layout()` без екранування, тому значення в них екранує той, хто викликає.
- **State / data-fetching:** немає клієнтського стану; стан у URL (`docs/adr/0003-server-rendered-html-csp-state-in-url.md`).
- **Closest UI precedent:** `GET /` у `server.js:17-24` + `layout()`. `source` і `home` у `layout()` необовʼязкові; `GET /` їх не передає й виводить «Reading …» у `body`.

## Where things live / closest precedents

- Нове джерело → `lib/<vendor>/index.js` за зразком `lib/claude/index.js`, плюс імпорт у `server.js`.
- Нова сторінка → маршрут у `server.js`, рядок HTML через `layout()`; значення даних через `esc()` (`.claude/rules/views.md`).
- Нові тести → `test/*.test.js`, за зразком `test/skeleton.test.js`.
- Нові скрипти → `scripts/*.mjs`.
- Фікстури → `fixtures/claude-home/`; після змін `node scripts/pin-fixture-mtimes.mjs`.
- Фічі й специфікації → `docs/features/<slug>/` (зараз `session-index`: лише `.size`=standard, `.route`=S).

## Constraints & known tech-debt

- CSP у `layout()` (`views/layout.js:66`: `default-src 'none'`, лише `'self'`/`data:`) і привʼязка до `127.0.0.1` не послаблюються без рішення людини — inline-скриптів і стилів немає. Привʼязку треба берегти в обох точках запуску: `server.js` і `startDemo()` у `scripts/demo.mjs`.
- Нова залежність, UI-фреймворк, збірка фронтенду — лише за рішенням людини (`AGENTS.md`, «Межі»).
- Застосунок не пише в `CLAUDE_HOME`; єдиний виняток — `scripts/pin-fixture-mtimes.mjs` на фікстурах.
- Текст розмов не потрапляє в репо, логи й фікстури; тести лише на синтетичних фікстурах.
- `registerSource()` вимагає `id`, `label`, `home` і зберігає весь обʼєкт адаптера; `listSources()` віддає лише `id` та `label` (`lib/sources.js:12-27`). `listSessions()`/`readSession()` згадані тільки в коментарі, їх не реалізовано й не перевіряється. Розширення під Codex (roadmap, крок 5) — план.
- Немає лінтера, тому `lint_cmd` порожній; `gate_lint/gate_vet` вимкнені в `.claude/sdd.local.md`.
- Кодова база ще каркас: маршрутів, окрім `/api/health` і `/`, немає.
- **Техборг:** callback у `app.listen` (`server.js:28-30`) ігнорує аргумент помилки. Express 5 викликає той самий callback і при помилці, тож на зайнятому порту сервер надрукує повідомлення про успішний старт. `startDemo()` це обробляє.
- **Техборг:** `GET /api/health` і `GET /` (`server.js:13-24`) беруть `claudeHome()` прямо з адаптера, а не з реєстру. Другий адаптер зʼявиться в `listSources()` лише після імпорту, а сторінки й далі показуватимуть тільки Claude.
- **Техборг:** `app` у `server.js` не перевіряє заголовок `Host`. Привʼязка до `127.0.0.1` не захищає від DNS rebinding: чужа сторінка могла б прочитати шлях домашньої теки з `GET /api/health`, а згодом і дані сесій. Висновок із коду, атакою не перевірено.
- **Техборг:** тест «the shell renders and declares a CSP» (`test/skeleton.test.js:15-19`) перевіряє лише наявність рядка `Content-Security-Policy`, а не директиви. Привʼязку до `127.0.0.1` у `server.js` і `demo.mjs` цей файл не перевіряє: `startServer()` слухає сам. Обидві межі можна послабити без червоного тесту.

## Reconciliation with the authored architecture doc

Окремого `docs/architecture.md` немає. Авторські джерела — `AGENTS.md`, `views/AGENTS.md`, `CONTEXT.md`, `docs/adr/0001–0007` (усі Accepted), `docs/design-system.md`, `docs/roadmap.md`. Коментар модуля `lib/sources.js:3-8` обіцяє, що дашборд не імпортує адаптери напряму. Поточний код це робить (див. техборг). Методи сесій у коментарі — ще не реалізований контракт.
