---
status: Accepted
owner: "maintainer"
reviewers: []
updated_at: "2026-12-24"
feature_size: S
ticket: "session-index (roadmap, крок 1)"
---

# 0001 — Import the Claude session index directly into server.js

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** maintainer

## Context

Головна сторінка вперше потребує переліку сесій, а він живе в адаптері Claude Code. Коментар у `lib/sources.js` каже, що дашборд не імпортує адаптери напряму, але `server.js` уже імпортує `claudeHome` з `lib/claude/index.js`, а реєстр перевіряє й віддає лише те, що є сьогодні (`id`, `label`, `home`). Треба вибрати, яким шляхом маршрут отримує перелік.

## Decision drivers

- Spec §3: друге джерело не входить у S1.
- `docs/roadmap.md`, крок 5: контракт реєстру узагальнюється разом із другим джерелом, а функції кроків 1–2 лишаються експортами й нікуди не переїжджають.
- Найменша зміна наявного коду, яку можна перевірити (`.size=S`).

## Considered options

1. **Прямий імпорт.** `server.js` імпортує `listSessions` з `lib/claude/index.js` поруч із `claudeHome`.
2. **Через реєстр.** Адаптер додає `listSessions()` у зареєстрований обʼєкт, а маршрут викликає `getSource('claude').listSessions()`.

## Decision outcome

**Chosen:** варіант 1, прямий імпорт. Контракт із одним джерелом довелося б вгадувати, а крок 5 однаково його переробляє. Варіант 2 не прибрав би ні імпорту модуля адаптера (без нього немає реєстрації), ні зашитого в маршрут id `'claude'`.

## Consequences

**Positive**
- Одна функція й один імпорт, `lib/sources.js` не змінюється.
- Той самий спосіб підключення, що вже є для `claudeHome`.

**Negative**
- Маршрут `GET /` привʼязаний до Claude Code. Друге джерело вимагатиме змін у `server.js`.
- Коментар `lib/sources.js:3-8` і далі не відповідає коду (борг у SAD §11).

**Neutral**
- Крок 5 обгортає `listSessions` у контракт реєстру; форма результату з SAD §5 тоді стає кандидатом у спільний контракт, але не є ним зараз.

## Links

- Spec: [spec.md](../spec.md) US-01
- SAD: [sad.md](../sad.md) §4, §5
- Roadmap: [roadmap.md](../../../roadmap.md), крок 5
