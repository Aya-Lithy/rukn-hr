# Rukn

HR for small companies in Egypt: payroll, time off and the deadlines of the labour law, in Arabic and in
English.

It has one idea: **every number explains itself.**

Most payroll software shows a result. "Social insurance: 1,173.00." Rukn lets you press that number and see
the working: which pay was counted, which rate was used, and which law says so. The same is true for tax,
leave balances, and the difference between this month and last month.

![The home page of the demo company, in English](docs/images/home-en.png)

| A payslip in Arabic                                | A payroll month, in English                             |
| -------------------------------------------------- | ------------------------------------------------------- |
| ![A payslip in Arabic](docs/images/payslip-ar.png) | ![The payroll of one month](docs/images/payroll-en.png) |

## Please read this first

- This is a **portfolio project**. It is not a company, and nobody runs a real payroll on it.
- It is **not legal advice**. The rules were read with care, but no lawyer or accountant has checked them.
  [docs/law.md](docs/law.md) says where each rule comes from and what is simplified.
- It is **not deployed yet**. For now you run it on your own computer.
- The demo company, Fanar Coffee, is made up. So are its people and their pay.
- **How it was made:** the code, backend included, was written by an AI agent (Claude Code), directed by the
  owner of this repo.

## Run it

You need Node 22.12 or newer, and pnpm. You do not need a database, Docker, an account or a `.env` file.

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000 and start the demo. You get a private company with 28 people, already full of leave
requests, payslips and deadlines. It ends after a day, and a later demo clears it away.

The database is a real Postgres, compiled to WebAssembly (PGlite). It runs inside the Node process and keeps
its files in `.data/`. Delete that folder to start again.

The demo is built around today's date. To see the days before the new rules of January 2027, put this in a
file named `.env.local` and restart:

```bash
RUKN_TODAY=2026-12-30
```

With your own Postgres (version 15 or newer), put `DATABASE_URL` in a file named `.env` and create the tables
first:

```bash
pnpm db:migrate
```

All settings are optional. They are listed in [.env.example](.env.example).

## What to look at in five minutes

1. **Open the demo.** You are Mona, who runs HR. The line under the greeting is an answer and not a label: it
   says what waits for you.
2. **Payroll, then the latest month.** The page says why the total is not last month's total. Press a reason
   to see its people. Open a person and press any number with a dotted line under it.
3. **Switch the language** in the account menu. The whole page turns around, also the line that runs from a
   number to its note.
4. **Become Salma, then Karim,** in the strip at the top. Salma sees her own pay and nobody else's. Karim sees
   how many leave days his team has left, but not why.
5. **Time off, then ask for time off.** Choose a week with a holiday in it. The page counts the days and
   checks the law while you choose.

Then read three files:

- [src/domain/payroll/payslip.ts](src/domain/payroll/payslip.ts): a payslip that explains itself, as plain
  functions.
- [src/ui/margin.tsx](src/ui/margin.tsx): the number, the line and the note.
- [src/server/db/migrations/0001_security.sql](src/server/db/migrations/0001_security.sql): how the database
  itself keeps companies apart.

## Built with

| Part      | What                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Pages     | Next.js 16 (App Router, Cache Components), React 19 with the React Compiler, TypeScript in strict mode |
| Interface | Tailwind CSS 4 with its own colours and sizes, Base UI for menus, dialogs and messages                 |
| Languages | next-intl, with Arabic and English for every text                                                      |
| Data      | Postgres with row level security, Drizzle, Zod. PGlite on your computer, `pg` on a server              |
| Tests     | Vitest, fast-check, Testing Library, Playwright with axe                                               |

## Commands

| Command            | What it does                                                   |
| ------------------ | -------------------------------------------------------------- |
| `pnpm dev`         | Runs the app while you change it                               |
| `pnpm build`       | Makes the version for production. `pnpm start` runs it         |
| `pnpm check`       | Types, lint, format and tests. Run it before you push          |
| `pnpm typecheck`   | Only the types                                                 |
| `pnpm lint`        | Only the lint rules. `pnpm test:lint` tests our own lint rules |
| `pnpm format`      | Formats all files                                              |
| `pnpm test`        | All tests except the browser tests                             |
| `pnpm e2e`         | The browser tests, with Playwright. Run `pnpm build` first     |
| `pnpm db:generate` | Writes a migration after a change in `src/server/db/schema.ts` |
| `pnpm db:migrate`  | Brings the Postgres in `DATABASE_URL` up to date               |

Run one group of tests with `pnpm test --project rules`, `server` or `interface`.

## Tests

- **The rules** (`src/domain`). Some tests check known examples. Others use made-up input (fast-check) and
  check what must always be true. Example: the lines of any payslip add up to the net pay, to the piaster.
- **The texts** (`src/i18n`). Both languages have the same sentences, Arabic has all its plural forms, and
  everything that the rule engine can say has words.
- **The server** (`src/server`). They run against PGlite, in memory. Some of them go around the app and ask
  the database directly: can company A read company B?
- **Two people at the same moment** (`src/server/db/concurrency.test.ts`). The built-in database has one
  connection, so these tests need a real server. They are skipped unless `TEST_DATABASE_URL` is set.
  [.env.example](.env.example) says how.
- **The interface** (`src/ui`, `src/features`). They press keys and buttons the way a person does. Example:
  the arrows walk from one number to the next.
- **The browser** (`e2e`). They open the built app in the Chrome on your computer, start a demo and work in it.
  They also check the pages with axe, which finds the accessibility mistakes that a machine can find.

**A known problem is written down as a test.** It is marked with `it.fails` and a comment. Right now there are
none.

[.github/workflows/ci.yml](.github/workflows/ci.yml) is set up to run all of it on GitHub, also on a real
Postgres.

## Read more

- [docs/product.md](docs/product.md): who it is for, and what was left out.
- [docs/architecture.md](docs/architecture.md): the layers, and one click followed to the database and back.
- [docs/law.md](docs/law.md): every rule, its source, and what is simplified.
- [docs/decisions](docs/decisions): the big choices, what they cost, and what would change them.
- [docs/study-guide.md](docs/study-guide.md): in which order to read the code, and questions about it.
- [AGENTS.md](AGENTS.md): the rules for people and AI agents who change this repo.

## Licence

The code is under the [MIT licence](LICENSE). The fonts have their own licence, in
[public/fonts/LICENSE.txt](public/fonts/LICENSE.txt).
