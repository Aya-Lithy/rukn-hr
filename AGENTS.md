# Rules for changing this repo

For people and for AI agents. Rukn is HR for small companies in Egypt. The one idea: every number explains
itself.

Read first: `docs/architecture.md`. For anything about pay or leave, also `docs/law.md`.

## Commands

- `pnpm dev`: run the app. `pnpm build` and `pnpm start`: the production version.
- `pnpm check`: types, lint, format and tests. Run it before you say that something is done.
- `pnpm test --project rules`: one group only. The groups are `rules`, `server` and `interface`.
- `pnpm build && pnpm e2e`: the browser tests. They use the built app and the Chrome on your computer.
- `pnpm db:generate`: write a migration after a change in `src/server/db/schema.ts`. `pnpm db:migrate`: apply
  it to `DATABASE_URL`.
- The app runs without any setup. `RUKN_TODAY=2026-12-30` fixes "today".
- One process at a time may use `.data/db`. For a second one, set `RUKN_DATA` to another folder or to
  `memory://`.
- Types such as `PageProps<'/…'>` are made by Next.js. `pnpm typecheck` makes them first.

## Layers

- `src/domain`: plain functions. No React, no database, no clock, no sentence. "Today" comes in as an
  argument.
- `src/server`: `queries.ts` reads, `commands.ts` writes. Throw a refusal with `insist(condition, 'code')`.
  Never return a text.
- `src/features`: screens, and Server Actions in `actions.ts`. In browser code, import only types from
  `src/server`.
- `src/ui`: the design system. It may use `src/domain` and `src/i18n`, never `src/features` or `src/server`.
- `src/app`: small files. A page gives a `<Suspense>` and a view.
- `eslint/rules.mjs` checks these borders. Do not switch a rule off to get past it.

## Data and safety

- All company work goes through `inCompany(scope, …)`. Never put one inside another: the built-in database has
  one connection.
- `asSystem` goes around row level security. Only `src/server/auth`, `src/server/demo` and the health check
  may use it.
- A query or command asks `can(…)` before it answers, unless everyone in the company may know the answer. A
  hidden link is not a lock.
- Call `requireSession()` next to the data, never in a layout.
- An id from the address goes through `idFrom` (`src/server/page.ts`). Input of an action goes through Zod.
- A new table with a `company_id` needs a policy in a new migration. `src/server/db/isolation.test.ts` fails
  without it.
- Never edit a migration that others have run. Add a new one.
- What a payroll reads is changed under `lockPayroll`. Someone's leave is changed under `lockLeave`. Take the
  lock first, then read what you decide on.
- Each change writes to the history with `record(…)`, in the same transaction.

## Money, dates and the law

- Money is a whole number of piasters. A rate is in basis points: 11.5% is `1150`. Divide only with
  `divideRounded`.
- A day is a text, `2027-01-01`. A month is `2027-01`. Use `src/domain/date.ts`, not `Date`.
- On the server, "today" comes from `src/server/clock.ts`.
- A change in the law is a **new entry** in `ruleBook`. Never edit an old entry.
- Do not add a rule without a source. Put the source in `src/domain/law/sources.ts` and in `docs/law.md`, and
  say how it was checked.
- `calculatePayslip` must give the same result for old input. Approved payslips explain themselves with it.
- A new number needs a `Working`, so it can explain itself.

## Texts and Arabic

- No text in the code. Every sentence is in `messages/en` **and** `messages/ar`, under the same key.
- Numbers and dates go through `useFormat()` or `getFormat()`. Plurals get `format.count(n)`: write `{n}` in
  the message.
- A digit written inside a message needs `format.text(…)` around it, so Arabic readers get their own digits.
- Arabic plurals need every form: one, two, few, many, other.
- **Arabic never guesses a gender.** Do not use a verb or an adjective that agrees with a named person. Write
  "الموافقة على طلب {name}", not "تم قبول {name}".
- Use the words people in Egypt use: مرتب, صافي المرتب, التأمينات الاجتماعية, ضريبة كسب العمل, شؤون العاملين.
- English is plain: short sentences, no "please", no blame. Say what happened and what to do.

## Design

- Read the theme in `src/app/globals.css` first. Tailwind's own colours, sizes and breakpoints are switched
  off.
- Breakpoints: `sm`, `rail`, `margin`, `wide`. `md:` and `lg:` do nothing.
- Say start and end, never left and right: `ms-2`, `ps-2`, `text-start`. Arrows get the class `turns`.
- The colour `why` means "this number can explain itself". Never use it for anything else.
- On a dark part, use the class `frame` and the ordinary buttons. Never write a colour for "on dark".
- `voice` is for titles and totals, from `text-subtitle` up. Small headings use `heading`.
- A new colour goes into `src/ui/theme.test.ts` too, next to the grounds it stands on.
- `<Why>` needs a `Page` around it. Do not use it inside a dialog or inside the margin.
- The title of a page is an answer, not a label, wherever there is something to answer.
- One main button on a screen.
- Offer Undo. Ask first only when there is no way back.
- Never carry a meaning by colour alone. Keep `prefers-reduced-motion` working.
- Look at every changed screen in Arabic and in English, light and dark, wide and on a phone.

## Next.js

- `cacheComponents` is on. Whatever reads a cookie, the clock or the database stands inside a `<Suspense>`.
- Pass a promise to a client component and read it with `use()`, when only a small part needs it.
- Next.js keeps visited pages. Close menus and notes when a page goes away.
- This version is newer than what most models know. Its docs are in `node_modules/next/dist/docs`.

## Before you finish

- A bug that you find and do not fix gets a test with `it.fails` and a comment. When you fix one, turn it into
  `it`.
- Run `pnpm check`, and say honestly what you did not run.
- Comments say why, in short plain English.
- Commit messages and pull requests have no AI-attribution lines.
