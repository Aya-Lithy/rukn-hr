# Architecture

Rukn is one Next.js app and one Postgres database. There is no separate API and no job that runs at night. The
code is split into layers, and each layer may only use the ones below it.

## The layers

```mermaid
flowchart TD
  app["src/app<br/>addresses, one small file each"] --> features
  features["src/features<br/>screens and Server Actions"] --> server
  features --> ui["src/ui<br/>design system"]
  features --> domain
  server["src/server<br/>queries, commands, sign-in"] --> domain["src/domain<br/>the rules, plain functions"]
  server --> db[("Postgres<br/>row level security")]
  ui --> domain
```

| Folder         | What is in it                                             | What it never does                                     |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------ |
| `src/domain`   | Pay, tax, leave, dates, money, permissions                | Read a database, a clock or a cookie. Write a sentence |
| `src/server`   | Queries (read), commands (write), sessions, the database  | Return a text for the screen                           |
| `src/features` | One folder for each part of the product                   | Work out a rule of the law by itself                   |
| `src/ui`       | Buttons, fields, dialogs, the margin                      | Know anything about HR                                 |
| `src/i18n`     | Languages, numbers, dates, searching in Arabic            |                                                        |
| `src/app`      | One `page.tsx` for each address, and two small API routes | Hold logic                                             |

`src/i18n` stands at the side: the screens and the design system use it. One file of the server uses it too,
to redirect to the sign-in page in the right language (`src/server/auth/session.ts`).

A file in `src/features` that runs in the browser may import **types** from `src/server`, and never code. The
queries, the commands and the sign-in code start with `import 'server-only'`, so a mistake there breaks the
build and does not reach the browser. `eslint/rules.mjs` holds these borders as lint rules.

## One click, from the button to the database and back

Karim presses "Approve" on a leave request.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Server Action
  participant C as answerLeave
  participant P as Postgres
  B->>A: answerRequest(id, approved)
  A->>A: find the session, check the shape (Zod)
  A->>C: scope: which company, which person, which role
  C->>P: begin, step down to rukn_app, lock this person's leave
  C->>P: update the request where it still waits
  C->>P: mark the days, write the history
  P-->>C: commit
  A-->>B: the answer and the fresh page, in one response
  B->>B: the line stays, says "Approved", offers Undo
```

Step by step, with the files:

1. **The button.** `src/features/time-off/waiting-card.tsx` calls `run(() => answerRequest(…))`. `run` comes
   from `useAct` in `src/features/use-act.ts`. It uses a React transition, so the page stays usable while it
   works.
2. **The Server Action.** `answerRequest` in `src/features/time-off/actions.ts` checks the shape of the input
   with Zod. Anyone can call a Server Action with any input, so nothing that comes in is trusted.
3. **Who is asking.** `act` in `src/server/act.ts` reads the session from the cookie. It gives the command a
   `scope`: company, person and role. The browser never sends these.
4. **The command.** `answerLeave` in `src/server/leave/commands.ts` opens a transaction with `inCompany`,
   takes a lock on this person's leave, reads the request, and asks `can(scope, 'leave.decide', subject)`.
5. **The change.** The update says `where status = 'waiting'`. If a second manager was faster, no row changes,
   and the command refuses with `alreadyAnswered`.
6. **The record.** The line in `history` is written in the same transaction. Neither can exist without the
   other.
7. **Back.** `act` calls `refresh()`, and Next.js sends the new page back in the same response as the answer.
   The list from the server no longer has this request. `useSettled` (`src/ui/use-settled.ts`) keeps the line
   where it was, with an Undo button.

## When the answer is no

There are two kinds of failure, and they are treated differently.

**A refusal** is a "no" that the person should read. The command calls `insist(condition, 'monthLocked')`,
which throws a `Refusal` with a code (`src/server/refusal.ts`). `act` turns it into
`{ ok: false, code: 'monthLocked' }`. The browser finds the sentence for that code in
`messages/en/refusal.json` or `messages/ar/refusal.json`. The server does not send a sentence.

Input with the wrong shape gets a code too, `invalid`.

**Anything else is a bug.** It goes to the log of the server. The person sees "Something broke on our side",
and no detail leaves the server.

A page works the same way. `orNotFound` in `src/server/page.ts` shows the same "not found" page for "this does
not exist" and "you may not see this". The difference between the two would already tell a stranger something.

## A static frame, and data that streams in

`next.config.ts` sets `cacheComponents: true`. This means: whatever does not depend on the visitor is built
ahead of time and arrives at once. Whatever does depend on the visitor must stand inside a `<Suspense>`, and
streams in later.

A page looks like this (`src/app/[locale]/(app)/payroll/[month]/page.tsx`):

```tsx
export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<ListBones />}>
      <Run params={params} />
    </Suspense>
  );
}
```

`Page` does not wait for anything. `Run` reads the session, loads the data and draws the screen. Until it is
ready the visitor sees grey bars in the shape of the page (`src/features/shell/bones.tsx`).

The landing page has no visitor data, so all of it is built ahead of time. It only needs to know the day, and
it keeps that for a while with `'use cache'` (`recentDay` in `src/features/landing/landing.tsx`).

Two rules follow:

- **The session is read next to the data, and not in a layout.** A layout does not run again when someone
  moves between pages, so a check there would be out of date. Every view calls `requireSession()`
  (`src/server/auth/session.ts`). React's `cache` makes sure that one request asks the database only once.
- **`src/proxy.ts` is a shortcut and not a lock.** It only looks whether a cookie is there, to send a visitor
  to the sign-in page faster. The real check is at the data.

## One rule engine, in the browser and on the server

`src/domain` is only functions: the same input gives the same output. It has no clock, no database and no
text. So the same code can run in both places.

- **Leave.** `reviewRequest` (`src/domain/leave/request.ts`) runs in the form while someone chooses dates, and
  again in `askForLeave` on the server. Only the second answer counts.
- **Pay.** `ordinaryMonth` (`src/domain/payroll/offer.ts`) runs in the browser on every key press, for example
  in `src/features/people/pay-dialog.tsx`: "with this raise the person takes home this much". It uses the same
  `calculatePayslip` that makes the real payslip. The payslip on the landing page comes from it too
  (`src/features/landing/hero-payslip.tsx`).

**The engine returns the working, not only the number.** A line of a payslip holds a `Working`: some lines, a
total, and the sources (`src/domain/working.ts`). There is no sentence in it. A line says
`{ key: 'insurance.overCeiling', values: { wage, ceiling, year } }`, and `src/i18n/say.ts` turns that into
Arabic or English.

**It also explains a change.** `explainChange` in `src/domain/payroll/change.ts` starts with last month's case
and changes one thing at a time: the pay, the overtime, the bonus, the insurance rate, and so on. After each
step it works out the whole payslip again. The difference is what that one reason did to the net pay. The
steps always add up to the whole difference, and a test checks this with made-up cases. The order of the steps
is fixed. With another order, some of the difference would move from one reason to another.

**Drafts are not stored.** Leave balances and open payroll months are worked out each time someone looks. Only
an approved payroll is written down. See [decision 2](decisions/0002-store-facts-not-results.md).

## Row level security

Every table that belongs to a company has a `company_id`. The app does not rely on every query to filter by
it.

`inCompany` (`src/server/db/scope.ts`) opens a transaction and does two things first:

1. It writes the company, the person, "is this HR?" and "does this person answer requests?" into settings of this
   transaction.
2. It steps down to a weaker database role, `rukn_app`.

From then on, Postgres itself adds the conditions, from the policies in
`src/server/db/migrations/0001_security.sql` and `0003_managers_and_last_hr.sql`:

- Rows of other companies do not exist.
- Salaries, personal details, payslips and corrections of leave can be read by HR and by the person
  themselves.
- `payslips`, `payrolls`, `history` and `leave_adjustments` can be added to. They cannot be changed or
  deleted, not even by HR.
- Accounts, sessions and invites cannot be read at all with this role.

A read runs as `repeatable read, read only`. So all the numbers of one `inCompany` call come from the same
moment, even while someone else is saving. The home page of HR makes two calls (`getHrHome` in
`src/server/home/queries.ts`), so its list of requests can be a moment older than the rest.

`throughHr` lifts one limit for one narrow question. A manager needs to know how many days are left, and the
answer depends on a birthday that the manager may not see. The question runs with HR's eyes, and only the
answer comes out.

`asSystem` goes around row level security. It is for work that happens before anyone is signed in: signing in,
signing up and preparing a demo. HR also uses it to decide who can sign in, because accounts are out of reach
for the weaker role (`src/server/auth/access.ts`). A lint rule keeps it out of the rest of the code.

`src/server/db/isolation.test.ts` tests all this against the database directly. One of its tests looks at
every table with a `company_id`, so a new table without protection makes it fail.

**What it does not cover.** The policies are a second lock, not a copy of all rules. The database does stop
someone from approving their own leave, and tests try it. It does not know how many days are left, which months
the law allows, or who may cancel after the first day. Only the code knows that.

## Two people at the same moment

- Changes to one person's leave wait for each other. So do changes to what a payroll reads
  (`src/server/db/locks.ts`). These are Postgres advisory locks, and Postgres frees them when the transaction
  ends. `src/server/db/concurrency.test.ts` tests them. It needs a real Postgres, because the built-in one has
  a single connection.
- `leave_days` has one row for each person and day, and that pair is the primary key. So a day cannot be
  booked twice, even if the code is wrong.

## Sessions

There is no library for signing in. The whole of it is in `src/server/auth`.

- A session is a random token of 256 bits. The cookie holds the token. The database holds only its SHA-256, so
  a stolen table is of no use for signing in.
- The cookie cannot be read by JavaScript. In production it has the `__Host-` prefix, so it needs HTTPS and
  works for this one host only.
- The role is read from the database on every request. When HR takes someone's access away, it works at once.
- Passwords are stored with scrypt. An unknown email takes as long as a wrong password, so the time does not
  tell who has an account.
- Attempts are counted in the database (`src/server/auth/limits.ts`), so the limit holds with more than one
  server.

## Languages and direction

- The language is in the address: `/en/payroll`, `/ar/payroll`. `src/app/[locale]/layout.tsx` sets `lang` and
  `dir`.
- Texts are in `messages/en` and `messages/ar`, one file for each part of the app. The Arabic list has the
  type of the English one, so a missing sentence is a type error. The browser gets only the parts that the
  page needs (`src/i18n/messages.tsx`).
- Layouts use "start" and "end" and never "left" and "right". The browser turns the page around by itself.
  Arrows turn with the `turns` class.
- The line of the margin is drawn by hand, so it turns by hand: `findPlace` in `src/ui/margin.tsx` measures
  from the reading side.
- Every number and date goes through `src/i18n/format.ts`. In Arabic the reader chooses the digits. The choice
  is in a cookie.
- `src/i18n/search.ts` finds "أحمد" when someone types "احمد".

## The design system and the margin

`src/app/globals.css` switches off Tailwind's own colours, sizes and breakpoints. Only the names defined there
exist. Almost every colour holds a light and a dark value. `src/ui/theme.test.ts` reads the colours from that
file and measures the contrast of each pair, in both themes.

One colour has one meaning. Faience, a blue-green, says "this number can explain itself". It is kept for these
numbers, their notes and the number in the logo.

**The logo** is in `src/ui/logo.tsx`. Rukn means corner. In square Kufic, the Arabic writing with only right
angles, the letter ر is a corner. Turned half way round, it is a small Latin r. The mark is these two corners
with a number between them. In English the name stands beside it. In Arabic the logo is the word ركن itself.

**The frame** is the dark strip on top and the dark menu at the side, which meet in a corner. It has no colours
of its own except its ground: the class `frame` puts the dark theme on any page, so buttons and fields in it
need no special version. `page-theme` goes back to the theme of the page, for the white payslip on the front
page. The colours are declared again on both classes. The build rewrites `light-dark()` for older browsers, and
without that the frame would keep the light colours.

**Two typefaces.** Kufam, drawn after square Kufic, speaks in titles and totals (`voice`). IBM Plex Sans Arabic
carries everything else, small headings too (`heading`), because Kufam is hard to read when it is small.

**The margin** is the signature of Rukn, in `src/ui/margin.tsx`. Old books explained a word in the margin of
the page. Here a number does the same:

- `<Why title note>` is a button around a number, with a dotted line under it.
- `MarginFrame` (inside `Page`) keeps one open note. It measures where the number is and where the note goes,
  and draws an SVG line between them.
- On a small screen there is no margin, so the same note comes up in a sheet from the bottom.
- With the keyboard: Enter opens, the up and down arrows walk to the next number, Tab goes into the note,
  Escape closes and goes back to the number.

Menus, dialogs, tooltips and messages are built on Base UI. It brings the hard parts, such as keeping the
focus inside a dialog, and no styles.

## Limits you should know

- When a month's pay does not cover the insurance share, the rest has to be settled by hand. [law.md](law.md)
  explains it.
- An open payroll page works out every person each time someone looks. This was not measured with a large
  company.
- There is no email, so there is no "forgot password" by email.
- The built-in database lives in one process. It cannot run on Vercel, and the app says so when `DATABASE_URL`
  is missing.
