---
id: T8
title: "Підключити список сесій до GET / із розбором limit"
layer: "ports"
deps: ["T1", "T5", "T7"]
blocks: []
acs: ["AC-01", "AC-04", "AC-05", "AC-12", "AC-13", "AC-14"]
files_hint: ["server.js"]
owner: "maintainer"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Підключити список сесій до GET / із розбором limit

## Place in the sequence

- **Blocked by:** T1 — Відхиляти чужий Host на всіх маршрутах і віддавати помилки без подробиць, T5 — Читати відповідний cwd показаних рядків з обмеженнями FR-14, T7 — Додати в renderSessionIndex порожній стан, помилку, пропуски, обрізання й попередження limit · **Blocks:** — · **Wave:** остання хвиля: потрібні захист маршруту, повний адаптер і всі стани view.
- **Lane:** `server.js` спільний з T1.

## Why (user story)

> **As a** розробник
> **I want** задати, скільки сесій показати, і бачити, що список обрізано
> **So that** не гортати зайве й не вважати частину списку цілим
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Ця задача зʼєднує адаптер, view і маршрут у видиму фічу з керованою довжиною списку.

## Inlined context

> **Бажана зміна (S1).** Головна сторінка показує список сесій Claude Code: проєкт (назва й шлях з робочої теки, а без неї похідний шлях із позначкою), ідентифікатор сесії, розмір файла й час зміни, від свіжих до старих, із лімітом. S1 це вузький перший зріз кроку 1 з roadmap, а не весь крок.
>
> — `spec.md §1, «Бажана зміна (S1)», verbatim` · full text: [spec.md](../spec.md)

> Dev->>Api: відкриває головну сторінку
>
> Api->>Api: перевіряє limit, інакше 50 і попередження
>
> Api->>Claude: перелік із лімітом
>
> Api->>Web: модель і попередження
>
> Web-->>Api: HTML з екранованими значеннями
>
> Api-->>Dev: сторінка
>
> Api-->>Dev: загальна помилка без подробиць
>
> — `sad.md §6, Critical flow 1, кроки маршруту, abridged` · full text: [sad.md](../sad.md)

> - **FR-01.** Головна сторінка замість заглушки показує список придатних файлів із тек проєктів домашньої теки Claude Code. Наявний рядок `Reading …` лишається під заголовком у всіх станах сторінки й показує заданий шлях домашньої теки, а не ціль посилання. (US-01)
>
> — `spec.md §2, FR-01, verbatim` · full text: [spec.md](../spec.md)

> **Chosen:** варіант 1, прямий імпорт. Контракт із одним джерелом довелося б вгадувати, а крок 5 однаково його переробляє. Варіант 2 не прибрав би ні імпорту модуля адаптера (без нього немає реєстрації), ні зашитого в маршрут id `'claude'`.
>
> — `adr/0001-import-claude-session-index-directly.md «Decision outcome», abridged` · full text: [0001-import-claude-session-index-directly.md](../adr/0001-import-claude-session-index-directly.md)

> | `server.js` | перевірка `Host` **перед** `express.static`; розбір `limit`; `GET /` викликає `listSessions` і `renderSessionIndex`; обробник помилок останнім |
>
> Не змінюються: `lib/sources.js`, `views/layout.js`, `public/theme.js`, `test/skeleton.test.js`, `test/helpers.js`, `package.json`.
>
> — `sad.md §5, «Заплановані зміни», abridged` · full text: [sad.md](../sad.md)

> | Access control | облікових записів немає; `127.0.0.1` плюс перевірка `Host` | FR-13, §5 |
> | Logging | нових записів немає; помилки читання, розбору й запиту не виводяться в консоль | FR-14, AGENTS.md «Чого не робити» |
>
> — `sad.md §8, Access control і Logging, verbatim` · full text: [sad.md](../sad.md)

**Fallback:** якщо зрізу не вистачає або він суперечить коду, прочитай названий файл повністю ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) і дій за ним. Не вигадуй.

## Data delta

No DB changes.

## API contract

> **`GET /`** (`HEAD` обробляє Express тим самим маршрутом).
>
> | Параметр | Тип | Дефолт | Правило |
> |---|---|---|---|
> | `limit` (query, необовʼязковий) | рядок із цифр `0`–`9` | `50` | дійсний, якщо означає число 1–1000 (`007` це 7). Порожній, `0`, понад 1000, будь-який нецифровий символ, повтор параметра: діє 50 і сторінка показує попередження. Інші назви параметрів (зокрема `Limit`, `limit[]`) ігноруються |
>
> **Відповіді:**
>
> | Умова | Статус | `Content-Type` | Тіло |
> | список, порожньо, часткові пропуски, непрочитане джерело, неправильний `limit` | 200 | `text/html; charset=utf-8` | сторінка (стани нижче) |
> | `Host` не локальний, **усі маршрути й статика** | 403 | `text/plain; charset=utf-8` | `Forbidden` |
> | HTTP/1.1 без `Host` | 400 | — | відповідає сам Node до застосунку, без даних |
> | помилка з наявним статусом 4xx (зокрема 412 і 416 статики) | той самий 4xx | `text/plain; charset=utf-8` | загальна назва статусу, без тексту помилки й запису в консоль |
> | неочікувана помилка застосунку | 500 | `text/plain; charset=utf-8` | `Internal error`, без тексту помилки, стека й запису в консоль |
>
> — `sad.md §5, «HTTP contract», abridged` · full text: [sad.md](../sad.md)

> **Дані сторінки** (результат `listSessions({ limit })`):
>
> | Поле | Тип | Значення |
> |---|---|---|
> | `status` | `'ok'` \| `'unreadable'` | чи отримано перелік теки проєктів; відсутня тека це `'ok'` з порожнім списком |
> | `sessions` | масив рядків | не довший за `limit`, у порядку нижче |
> | `total` | ціле ≥0 | придатні файли з отриманими метаданими |
> | `skippedProjects` | ціле ≥0 | теки проєктів, перелік яких не отримано |
> | `skippedFiles` | ціле ≥0 | файли, метадані яких не отримано |
> | `rejectedLinks` | ціле ≥0 | відхилені symlink (FR-11) |
>
> — `sad.md §5, «Дані сторінки», abridged` · full text: [sad.md](../sad.md)

> **Аргумент view:** `renderSessionIndex({ ...результат listSessions, claudeHome, invalidLimit })`: крім полів із таблиць вище, `claudeHome` (string) це шлях домашньої теки для рядка `Reading …`, а `invalidLimit` (boolean) дорівнює `true`, коли параметр `limit` недійсний.
>
> — `sad.md §5, «Аргумент view», verbatim` · full text: [sad.md](../sad.md)

Рядки `403`, `400`, 4xx і 500 уже реалізує T1; тут їх не переписувати, обробник помилок лишається останнім.

## Acceptance criteria

### AC-01 — happy path

> **Given** видані синтетичні дані з шістьма основними файлами сесій у трьох проєктах і з вирівняними часами зміни
> **When** розробник відкриває список без заданого ліміту
> **Then** бачить рівно шість рядків від свіжих до старих; у кожному назва проєкту й повний шлях із `cwd` (зокрема `checkout-api` та `/Users/demo/sources/checkout-api`) без позначки «похідний», ідентифікатор сесії, розмір і місцевий час зміни у вигляді `РРРР-ММ-ДД ГГ:хх`
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — ordering and limit

> **Given** шість придатних файлів із різними відомими часами зміни
> **When** розробник відкриває список із лімітом 3
> **Then** бачить рівно три найсвіжіші в порядку від свіжих і те, що показано 3 із 6 (пропущені файли в це число не входять); за ліміту, не меншого за шість, бачить шість рядків без повідомлення про обрізання
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — invalid limit

> **Given** дашборд відкривається: список доступний, порожній або джерело прочитати не вдається
> **When** розробник задає `limit`, який порожній, дорівнює `0`, більший за 1000, містить не лише цифри (`-1`, `+5`, `10.0`, `1e2`, пробіл) або заданий кілька разів
> **Then** бачить список із типовим лімітом 50 і попередження, що значення не застосоване, з допустимими від 1 до 1000; `1`, `007` та `1000` приймаються без попередження; у порожньому стані й за помилки джерела попередження теж видно
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — names are shown as text

> **Given** імʼя теки проєкту, імʼя файла сесії або відповідний `cwd` містить символи розмітки
> **When** розробник відкриває список
> **Then** бачить ці символи як звичайний текст, без зміни розмітки сторінки; небезпечний символ в імені теки чи файла показано як `U+FFFD`, а `cwd` з таким символом не використано
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — unchanged behaviour

> **Given** скелет має перевірку здоровʼя, оболонку з CSP, перемикач теми, рядок із шляхом домашньої теки та привʼязку лише до `127.0.0.1`
> **When** розробник відкриває їх після додавання списку
> **Then** за локальним іменем вони працюють як раніше, дашборд і далі слухає лише `127.0.0.1`, а три наявні тести скелета проходять без змін
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — read-only source

> **Given** домашня тека агента з синтетичними сесіями
> **When** розробник відкриває список із будь-яким лімітом
> **Then** жоден файл і жодна тека джерела не створені, не змінені й не видалені
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Розбір `req.query.limit`: лише рядок із цифр, 1–1000, інакше 50 й `invalidLimit: true`; повтор параметра приходить масивом — `server.js`
- [ ] Імпорт `listSessions`; `GET /` віддає `layout({ title: 'agent-ops', body: renderSessionIndex({ ...result, claudeHome: claudeHome(), invalidLimit }) })`, заглушку прибрати — `server.js`
- [ ] Інтеграційні тести через `startServer()`: шість сесій, `limit`, незмінність джерела (знімок дерева: імена, типи, розміри, mtime, цілі посилань, хеш вмісту; окремо спостерігач за відкриттями) — `test/*.test.js`
- [ ] `npm run demo`: оглянути сторінку у світлій і темній темі та на вузькому екрані, записати, що видно
- [ ] Перевірки з `spec.md` Test plan, назви дослівно: `default list shows all six fixture sessions newest first`; `limit keeps only the newest rows and reports shown of total`; `limit at or above total shows no truncation message`; `skipped files are not part of the total`; `malformed limit values are rejected`; `boundary and zero-padded limits are accepted`; `invalid limit falls back to fifty with a warning`; `file in place of projects or home is unreadable`; `symlinked agent home lists the same sessions`; `markup in folder, file and cwd stays text end to end`; `skeleton tests pass unchanged`; `page keeps policy, reading line and static assets`; `started app accepts loopback only`; `source tree is identical after every kind of request`; `source is only ever opened for reading` — `test/*.test.js`
- [ ] `file in place of projects or home is unreadable` (AC-07, T3) і `symlinked agent home lists the same sessions` (AC-11, T4) тут повторити через `GET /`: відповідь на повторний запит і заданий шлях у `Reading …`

## Edge cases

| Case | Behaviour |
|---|---|
| `?limit=3` | три рядки й `Showing 3 of 6 sessions` |
| порожній, `0`, `1001`, `-1`, `+5`, `10.0`, `1e2`, пробіл, повтор | типовий 50 і попередження, статус 200 |
| `?Limit=3`, `?limit[]=3` | ігнорується, без попередження |
| `?limit=007` | 7, без попередження |
| непрочитане джерело | 200 зі сторінкою помилки, сервер відповідає далі |

## Definition of Done

- [ ] інтеграційні тести проходять для шести рядків, ліміту й неправильного значення (AC-01, AC-04, AC-05)
- [ ] розмітка в даних лишається текстом (AC-12); наявна поведінка й джерело не змінені (AC-13, AC-14)
- [ ] огляд `npm run demo` у двох темах виконаний і записаний
- [ ] усі наведені вище обмеження досі виконуються; залежність лишилася одна (`express`); у `CLAUDE_HOME` нічого не пишеться
- [ ] `npm run verify` пройшов; фактичний результат записано; три тести `test/skeleton.test.js` не змінені
