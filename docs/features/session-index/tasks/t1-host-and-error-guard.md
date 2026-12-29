---
id: T1
title: "Відхиляти чужий Host на всіх маршрутах і віддавати помилки без подробиць"
layer: "ports"
deps: []
blocks: ["T8"]
acs: ["AC-15", "AC-13"]
files_hint: ["server.js"]
owner: "maintainer"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Відхиляти чужий Host на всіх маршрутах і віддавати помилки без подробиць

## Place in the sequence

- **Blocked by:** — · **Blocks:** T8 — Підключити список сесій до GET / із розбором limit · **Wave:** перша хвиля: не залежить від адаптера й view.
- **Lane:** `server.js` спільний з T8, тому T8 чекає на цю задачу.

## Why (user story)

> **As a** розробник
> **I want** бачити сесії всіх проєктів від свіжих до старих з проєктом, розміром і часом
> **So that** швидко знайти недавню розмову
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Ця задача захищає дані списку (і вже наявні `/api/health`) від запитів за чужим іменем.

## Inlined context

> - **FR-13.** Дашборд відповідає лише на запити, адресовані локальному імені: `127.0.0.1` або `localhost` (регістр не важить), з будь-яким портом чи без нього. Запит з іншим іменем або без нього отримує відмову без даних і шляхів. Правило діє для всіх адрес дашборду, включно з перевіркою здоровʼя та статичними файлами. (захист даних US-01)
>
> — `spec.md §2, FR-13, verbatim` · full text: [spec.md](../spec.md)

> **Захищена поведінка.** Перевірка здоровʼя, оболонка з CSP, перемикач теми та привʼязка лише до `127.0.0.1` працюють як раніше для запитів за локальним іменем (FR-13). Свідома зміна S0: запити з іншим іменем дашборд відхиляє.
>
> — `spec.md §1, «Захищена поведінка», verbatim` · full text: [spec.md](../spec.md)

> | `server.js` | перевірка `Host` **перед** `express.static`; розбір `limit`; `GET /` викликає `listSessions` і `renderSessionIndex`; обробник помилок останнім |
>
> Не змінюються: `lib/sources.js`, `views/layout.js`, `public/theme.js`, `test/skeleton.test.js`, `test/helpers.js`, `package.json`.
>
> — `sad.md §5, «Заплановані зміни», abridged` · full text: [sad.md](../sad.md)

> | Error handling | очікуваний збій стає станом або лічильником; `catch` без привʼязки з дефолтом. Виняток: там, де треба відрізнити `ENOENT` від інших помилок (корінь джерела), код помилки читаємо | `.claude/rules/javascript.md`, §6 |
> | Logging | нових записів немає; помилки читання, розбору й запиту не виводяться в консоль | FR-14, AGENTS.md «Чого не робити» |
>
> — `sad.md §8, Error handling і Logging, verbatim` · full text: [sad.md](../sad.md)

**Fallback:** якщо зрізу не вистачає або він суперечить коду, прочитай названий файл повністю ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) і дій за ним. Не вигадуй.

## Data delta

No DB changes.

## API contract

> **Відповіді:**
>
> | Умова | Статус | `Content-Type` | Тіло |
> |---|---|---|---|
> | `Host` не локальний, **усі маршрути й статика** | 403 | `text/plain; charset=utf-8` | `Forbidden` |
> | HTTP/1.1 без `Host` | 400 | — | відповідає сам Node до застосунку, без даних |
> | помилка з наявним статусом 4xx (зокрема 412 і 416 статики) | той самий 4xx | `text/plain; charset=utf-8` | загальна назва статусу, без тексту помилки й запису в консоль |
> | неочікувана помилка застосунку | 500 | `text/plain; charset=utf-8` | `Internal error`, без тексту помилки, стека й запису в консоль |
>
> Локальний `Host` відповідає `^(127\.0\.0\.1|localhost)(:\d+)?$` без урахування регістру. Якщо відповідь уже почато (`res.headersSent`), обробник лише закриває зʼєднання й нічого не передає стандартному обробнику Express, який пише в консоль.
>
> Для локального `Host` інше поводиться як зараз: `OPTIONS` на наявних маршрутах відповідає сам Express (200, `Allow`), решта методів і невідомі шляхи дають 404.
>
> **`GET /api/health`** не змінює формат: `{ ok: true, sources: [{ id: string, label: string }], claudeHome: string }`; додається тільки перевірка `Host`. JSON-ендпоінта для списку сесій у S1 **немає** (roadmap, крок 4).
>
> — `sad.md §5, «HTTP contract», abridged` · full text: [sad.md](../sad.md)

## Acceptance criteria

### AC-15 — local name only

> **Given** дашборд запущений із синтетичними сесіями
> **When** приходить запит на список, перевірку здоровʼя чи статичний файл, адресований чужому імені (зокрема схожому, як-от `localhost.example.com`) або без імені
> **Then** він отримує відмову без сесій і шляхів; запити за `127.0.0.1` і `localhost`, з портом чи без, працюють як звичайно
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — unchanged behaviour

> **Given** скелет має перевірку здоровʼя, оболонку з CSP, перемикач теми, рядок із шляхом домашньої теки та привʼязку лише до `127.0.0.1`
> **When** розробник відкриває їх після додавання списку
> **Then** за локальним іменем вони працюють як раніше, дашборд і далі слухає лише `127.0.0.1`, а три наявні тести скелета проходять без змін
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Middleware перевірки `req.headers.host` за регуляркою з контракту, зареєстрований **перед** `express.static` — `server.js`
- [ ] Обробник помилок останнім: 4xx зберігає статус і віддає його загальну назву, інше 500 `Internal error`; за `res.headersSent` лише закрити зʼєднання; у консоль нічого; named export `errorHandler` — `server.js`
- [ ] Тест 500: змонтувати `errorHandler` в окремий Express-застосунок із маршрутом, що кидає помилку; тестового маршруту в `server.js` немає — `test/*.test.js`
- [ ] Тести: локальні імена з портом і без, інший регістр, чужі й схожі імена, запит без імені, `/`, `/api/health`, статика, 412/416 статики (свій `Host` через `node:http`) — `test/*.test.js`
- [ ] Перевірки з `spec.md` Test plan, назви дослівно: `foreign or missing host is refused on every route`; `local names with or without port are served`; `local host pattern accepts only the two names`; `request errors reveal no details`; `unexpected error reveals no details`; `skeleton tests pass unchanged` — `test/*.test.js`

## Edge cases

| Case | Behaviour |
|---|---|
| `localhost.example.com`, `127.0.0.1.example.com` | 403 `Forbidden`, без даних |
| `LOCALHOST:4180` | обслуговується як звичайно |
| HTTP/1.1 без `Host` | 400 від самого Node, до застосунку не доходить |
| невідомий шлях або `POST` з локальним `Host` | 404, як зараз |
| помилка після початку відповіді | зʼєднання закривається, стандартний обробник Express не викликається |

## Definition of Done

- [ ] тест на списку, health і статиці: чужий `Host` отримує 403; запит без `Host` отримує відмову без даних (HTTP/1.1: 400 від Node, HTTP/1.0: 403) (AC-15)
- [ ] локальні запити, CSP, перемикач теми й привʼязка до `127.0.0.1` працюють як раніше (AC-13)
- [ ] тест `errorHandler`: 500 `Internal error`, у тілі немає тексту помилки й стека, у консоль нічого не записано
- [ ] усі наведені вище обмеження досі виконуються; залежність лишилася одна (`express`); у `CLAUDE_HOME` нічого не пишеться
- [ ] `npm run verify` пройшов; фактичний результат записано; три тести `test/skeleton.test.js` не змінені
