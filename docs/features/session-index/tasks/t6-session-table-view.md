---
id: T6
title: "Створити renderSessionIndex із таблицею сесій і стилем .project.stacked"
layer: "ui"
deps: []
blocks: ["T7"]
acs: ["AC-01", "AC-12", "AC-16"]
files_hint: ["views/session-index.js", "public/style.css", "views/AGENTS.md", "docs/design-system.md"]
owner: "maintainer"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Створити renderSessionIndex із таблицею сесій і стилем .project.stacked

## Place in the sequence

- **Blocked by:** — · **Blocks:** T7 — Додати в renderSessionIndex порожній стан, помилку, пропуски, обрізання й попередження limit · **Wave:** перша хвиля: спирається на форму моделі з SAD, а не на код адаптера.
- **Lane:** `views/session-index.js` спільний з T7.

## Why (user story)

> **As a** розробник
> **I want** бачити сесії всіх проєктів від свіжих до старих з проєктом, розміром і часом
> **So that** швидко знайти недавню розмову
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Ця задача показує рядки списку.

## Inlined context

> Незмінне в усіх станах: `layout({ title: 'agent-ops' })`, `<h1>agent-ops</h1>`, `<p class="sub">Reading {claudeHome()}</p>`. Інтерфейс англійською.
>
> | Стан | Умова | Вміст (після `Reading …`) | Компоненти |
> |---|---|---|---|
> | Список | `total` від 1 до `limit` | таблиця `Project`, `Session`, `Size`, `Modified` | `.table-wrap`, `table` |
>
> — `sad.md §5, «Page states», стан «Список», abridged` · full text: [sad.md](../sad.md)

> **Комірки рядка** (`td` з `data-label` для екрана до 720px):
>
> - `Project`: `.project.stacked` без кольорової мітки. `.project-name` (якщо є), під нею `.project-path`, обидва переносяться без обрізання. За `derived: true` після шляху видимий текст `derived path` класом `.dim`.
>
> - `Session`: `td.id` з обрізанням і повним значенням у `title` (як у дизайн-системі).
>
> - `Size`: `td.num`. До 1024 байтів `512 B`; далі ділимо на 1024 і показуємо `KB`, `MB`, `GB` з одним знаком після крапки (`1.5 KB`). Якщо округлене значення сягає 1024, беремо наступну одиницю: `1.0 MB`, а не `1024.0 KB`.
>
> - `Modified`: `td.when`, місцевий час `YYYY-MM-DD HH:mm` з методів `Date` (не `toLocaleString`).
>
> **Новий примітив** `NEW: .project.stacked`: наявна `.project` ставить назву й шлях в один рядок і обрізає шлях, а FR-02 вимагає шлях під назвою з переносом. Інших нових компонентів немає; inline-стилів і скриптів немає.
>
> — `sad.md §5, «Page states», комірки рядка, verbatim` · full text: [sad.md](../sad.md)

> - **FR-02.** Рядок містить проєкт, ідентифікатор сесії (імʼя файла без `.jsonl`), розмір файла й час зміни. Якщо у файлі цього рядка є відповідний `cwd`, проєкт це назва (остання непорожня частина `cwd`, як записана; поділ за `/` і `\`) та під нею повний `cwd` без змін, меншим і приглушеним текстом; якщо такої частини немає, лише шлях. Інакше показуємо тільки похідний шлях із позначкою, що він похідний, без назви: латинська літера та два дефіси на початку імені теки (диск Windows) стають `<літера>:/`, кожен інший дефіс стає `/`. Повний `cwd` і похідний шлях не обрізаємо: довгий переноситься на нові рядки. Небезпечні символи (§1) в іменах тек і файлів показуємо як `U+FFFD`, рядок лишається в списку. Кольорової мітки немає. (US-01)
>
> - **FR-03.** Час зміни показуємо місцевим часом машини у вигляді `РРРР-ММ-ДД ГГ:хх` (24-годинний), однаково на всіх системах; секунди відкидаємо, не округлюємо. (US-01)
>
> — `spec.md §2, FR-02, FR-03, verbatim` · full text: [spec.md](../spec.md)

> Шари лишаються як є: `server.js` складає сторінку, `lib/` читає джерело, `views/` перетворює дані на рядок HTML. `views/` не імпортує `lib/`.
>
> | `views/session-index.js` (новий) | `renderSessionIndex(model)`: body сторінки, формат часу й розміру |
>
> — `sad.md §5, «Building block view», abridged` · full text: [sad.md](../sad.md)

> | Escaping / CSP | кожне значення з даних через `esc()`, також у `title`; CSP без змін | `.claude/rules/views.md` |
>
> — `sad.md §8, Escaping / CSP, verbatim` · full text: [sad.md](../sad.md)

> Відступи від канону вигляду (spec §6 і це рішення): немає перемикача ліміту й «All N», немає кольорової мітки, шлях під назвою з переносом, похідний шлях позначено текстом `derived path`, а не зірочкою (зірочка без легенди не пояснює себе).
>
> — `sad.md §8, відступи від канону, verbatim` · full text: [sad.md](../sad.md)

**Повторно використовуємо:** `esc()` з `views/layout.js`; класи `.sub`, `.table-wrap`, `table`, `td.num`, `td.id`, `td.when`, `.dim`, `.project`, `.project-name`, `.project-path` з `public/style.css`; атрибут `data-label`. `layout()` викликає `server.js` (T8), view його не викликає.

**Факт коду:** `.project-name` і `.project-path` мають `white-space: nowrap`, `.project-path` ще `max-width: 34ch` з обрізанням, а `.project-name + .project-path` додає `margin-left`; `.project.stacked` має це скасувати.

**Fallback:** якщо зрізу не вистачає або він суперечить коду, прочитай названий файл повністю ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) і дій за ним. Не вигадуй.

## Data delta

No DB changes.

## API contract

Власного ендпоінта немає: задача споживає модель, яку віддасть `listSessions`.

> **Дані сторінки** (результат `listSessions({ limit })`):
>
> | Поле | Тип | Значення |
> |---|---|---|
> | `sessions` | масив рядків | не довший за `limit`, у порядку нижче |
>
> | Поле рядка | Тип | Значення |
> |---|---|---|
> | `sessionId` | string | імʼя файла без `.jsonl`; небезпечні символи замінено на `U+FFFD` |
> | `projectName` | string \| null | остання непорожня частина `cwd` (поділ за `/` і `\`); `null` для похідного шляху або якщо частини немає |
> | `projectPath` | string | відповідний `cwd` без змін або похідний шлях (FR-02) з `U+FFFD` замість небезпечних |
> | `derived` | boolean | `true`, якщо шлях відновлено з імені теки |
> | `sizeBytes` | ціле ≥0 | розмір файла |
> | `mtimeMs` | ціле | час зміни, мілісекунди, дрібніші частки відкинуто |
>
> — `sad.md §5, «Дані сторінки», abridged` · full text: [sad.md](../sad.md)

> **Аргумент view:** `renderSessionIndex({ ...результат listSessions, claudeHome, invalidLimit })`: крім полів із таблиць вище, `claudeHome` (string) це шлях домашньої теки для рядка `Reading …`, а `invalidLimit` (boolean) дорівнює `true`, коли параметр `limit` недійсний.
>
> — `sad.md §5, «Аргумент view», verbatim` · full text: [sad.md](../sad.md)

## Acceptance criteria

### AC-01 — happy path

> **Given** видані синтетичні дані з шістьма основними файлами сесій у трьох проєктах і з вирівняними часами зміни
> **When** розробник відкриває список без заданого ліміту
> **Then** бачить рівно шість рядків від свіжих до старих; у кожному назва проєкту й повний шлях із `cwd` (зокрема `checkout-api` та `/Users/demo/sources/checkout-api`) без позначки «похідний», ідентифікатор сесії, розмір і місцевий час зміни у вигляді `РРРР-ММ-ДД ГГ:хх`
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — names are shown as text

> **Given** імʼя теки проєкту, імʼя файла сесії або відповідний `cwd` містить символи розмітки
> **When** розробник відкриває список
> **Then** бачить ці символи як звичайний текст, без зміни розмітки сторінки; небезпечний символ в імені теки чи файла показано як `U+FFFD`, а `cwd` з таким символом не використано
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — derived project path

> **Given** сесії без `cwd` у теках проєктів `-Users-demo-sources-checkout-api` і `C--Users-demo`
> **When** розробник відкриває список
> **Then** бачить шляхи `/Users/demo/sources/checkout/api` та `C:/Users/demo`, кожен із позначкою, що він похідний, без назви проєкту
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Named export `renderSessionIndex(model)`: `h1`, `Reading …`, таблиця; без імпортів із `lib/` — `views/session-index.js`
- [ ] Комірки `Project`, `Session`, `Size`, `Modified` з `data-label`; формат розміру й часу без `toLocaleString` — `views/session-index.js`
- [ ] Модифікатор `.project.stacked`: колонка, перенос без обрізання, без inline-стилів — `public/style.css`
- [ ] Зареєструвати `.project.stacked` і позначку `derived path` — `docs/design-system.md`; додати другий файл шару — `views/AGENTS.md`
- [ ] Тести функції на моделях-обʼєктах — `test/*.test.js`
- [ ] Перевірки з `spec.md` Test plan, назви дослівно: `row renders project, id, size and local time`; `markup in data is rendered as text`; `derived row is marked and has no name` — `test/*.test.js`

## Edge cases

| Case | Behaviour |
|---|---|
| розмітка в `sessionId`, `projectName`, `projectPath`, шляху домашньої теки, зокрема в `title` | видно як текст |
| `projectName: null` | лише шлях |
| `derived: true` | після шляху текст `derived path` класом `.dim`, без назви |
| 1023, 1024, 1536 байтів | `1023 B`, `1.0 KB`, `1.5 KB` |
| секунди 59.999 | відкидаються, хвилина не округлюється |

## Definition of Done

- [ ] тест рядка перевіряє поля, формати, екранування й позначку похідного шляху (AC-01, AC-12, AC-16)
- [ ] усі наведені вище обмеження досі виконуються; залежність лишилася одна (`express`); у `CLAUDE_HOME` нічого не пишеться
- [ ] `npm run verify` пройшов; фактичний результат записано; три тести `test/skeleton.test.js` не змінені
