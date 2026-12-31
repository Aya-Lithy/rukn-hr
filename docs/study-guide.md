# Study guide

This page is for the owner of this repo: how to learn the code, and how to talk about it honestly in an
interview.

The goal is not to remember sentences. It is to open a file and explain it. If you cannot explain a part yet,
say so, or read it first.

## A reading order

Read each file next to the running app. After each step, close the file and say in your own words what it
does.

**1. The idea, without a screen**

1. `src/domain/money.ts`: why money is a whole number.
2. `src/domain/working.ts`: the shape of an explanation.
3. `src/domain/payroll/payslip.ts`: start at `calculatePayslip` at the bottom, then read the function
   `insurance`.
4. `src/domain/payroll/payroll.test.ts`: the test "works out a full example" has the sum in a comment. Do it
   on paper.

**2. From the idea to the screen**

5. `src/i18n/say.ts`: how `insurance.overCeiling` becomes a sentence.
6. `src/features/why/working-note.tsx`: how a working is drawn.
7. `src/ui/margin.tsx`: `Why`, then `MarginFrame`, then `findPlace`.

**3. A page**

8. `src/app/[locale]/(app)/payroll/[month]/page.tsx`: the frame, the Suspense, the view.
9. `src/server/auth/session.ts`: who is asking.
10. `src/server/payroll/queries.ts`: read `getPayslip`.

**4. A change**

11. `src/features/time-off/waiting-card.tsx`, then `src/features/use-act.ts`, then
    `src/features/time-off/actions.ts`.
12. `src/server/act.ts` and `src/server/refusal.ts`.
13. `answerLeave` in `src/server/leave/commands.ts`.

**5. The database**

14. `src/server/db/schema.ts`: the comments first.
15. `src/server/db/scope.ts`: `inCompany`.
16. `src/server/db/migrations/0001_security.sql`, together with `src/server/db/isolation.test.ts`.

**6. The harder parts**

17. `src/domain/payroll/change.ts`: how a difference is explained.
18. `src/domain/leave/entitlement.ts`: a year that is cut into parts.
19. `src/server/auth/accounts.ts`: signing up, signing in, invites.

## Try it with your own hands

Changing code teaches more than reading it. Do these on a branch, and undo them after.

- Change the employee's pension rate for 2027 in `src/domain/law/rules.ts`. Run the tests of the rules. Which
  ones fail, and why is that good?
- Remove the line `insist(can(scope, 'leave.decide', subject), 'notAllowed')` in `answerLeave`. Which test
  sees it?
- In `src/server/db/scope.ts`, change the role `'rukn_app'` to `'none'`, so nobody steps down any more. Run
  `src/server/db/isolation.test.ts`. Which walls are gone?
- Open a payslip, press a number, and change the width of the window slowly. Find the code that turns the note
  into a sheet.
- Add a new code to `src/server/refusal.ts`. TypeScript complains until both languages have a sentence for it.
  Find out why.

## Look for what is wrong

Take a rule out and see who notices. For example, remove `lockLeave` from `askForLeave`, or a policy from a
migration, and run the tests. Then put it back. This is the best exercise in the repo: it shows which test
guards what.

The tests for locks need a real Postgres. Without `TEST_DATABASE_URL` (see `.env.example`) they are skipped, and
nothing fails.

## 15 questions, with short answers

**1. What is this, in one minute?**

HR for small companies in Egypt: payroll, leave and legal deadlines. The one idea is that every number
explains itself, in Arabic and English, with the law behind it. It is a portfolio project. It has no
customers.

Open: `src/domain/working.ts`

**2. How does a number explain itself?**

The function that works it out returns the steps too, as data and not as text. The interface turns the steps
into sentences. So the number and its explanation come from the same code and cannot disagree.

Open: `src/domain/payroll/payslip.ts`

**3. How do you explain why this month is different from last month?**

We start with last month and change one thing at a time. After each change we work out the whole payslip
again. The difference is the effect of that one thing, so the steps add up. The order is fixed. With another
order, some amounts would move between reasons.

Open: `src/domain/payroll/change.ts`

**4. Why is money a whole number?**

`0.1 + 0.2` is not exactly `0.3` in JavaScript. We count piasters, and one function divides and rounds. The weak
point: TypeScript does not stop you from mixing money and a rate, because both are `number`.

Open: `src/domain/money.ts`

**5. How do you keep companies apart?**

Twice. The code asks `can()`. Under it, Postgres row level security hides rows of other companies, and private
rows inside a company. The tests ask the database directly, without the app.

Open: `src/server/db/scope.ts`, `src/server/db/migrations/0001_security.sql`

**6. Can someone get around that?**

`asSystem` goes around it, for signing in, for the demo, and when HR decides who can sign in. A lint rule
limits where it may be used. And the policies do not repeat every rule. Example: the database stops people from
approving their own leave, but it does not know how many days they have left. That is checked in the code.

Open: `src/server/auth/access.ts`

**7. What is static here, and what is dynamic?**

The frame of each page is built ahead of time. Everything that reads the session is inside a Suspense and
streams in. The session is read next to the data and not in a layout, because a layout does not run again when
you move between pages.

Open: `src/app/[locale]/(app)/payroll/[month]/page.tsx`, `src/features/shell/shell.tsx`

**8. Why Server Actions, and no API?**

There is one client, and an action sends back the answer and the fresh page together. The price: a phone app
would need a real API. An action is still a public door, so each one checks its input and the session.

Open: `src/server/act.ts`

**9. What happens when two managers answer at the same moment?**

Both take a lock on that person's leave, so one waits. The update only touches a request that still waits. The
second one changes no row and gets "someone has already answered". There is a test for it, and it needs a real
Postgres.

Open: `answerLeave` in `src/server/leave/commands.ts`

**10. Why does the same check run in the browser and on the server?**

In the browser it answers while the person chooses. On the server it decides, because anyone can send
anything. It is one function, so there is no second copy to keep equal.

Open: `src/domain/leave/request.ts`

**11. What is hard about Arabic?**

Direction is the easy part, if you write "start" and "end". Harder: the line of the margin is an SVG and must
be turned by hand. Six plural forms. Two kinds of digits. Verbs that agree with a person whose gender you do
not know. Spellings that differ in a search.

Open: `src/i18n/format.ts`, `src/i18n/search.ts`, `src/ui/margin.tsx`

**12. Is it usable with a keyboard and a screen reader?**

It is built for it: real buttons, tables and headings, the arrows walk between numbers, focus goes back to the
number, and less motion is respected. The keyboard is tested in `src/ui/margin.test.tsx`, and the browser tests check
the pages with axe (`e2e/app.ts`). A machine finds only some of the mistakes. No test with a real screen
reader is written down in this repo, so do not claim one.

Open: `src/ui/margin.tsx`, `src/app/globals.css`

**13. Why no library for signing in?**

The need is small: a password, an invite, a demo. A session is a row, so access ends at once. The price is
that we carry the risk. For a real product with company sign-in, I would use a known library or service.

Open: `src/server/auth/accounts.ts`

**14. How do you know that the law is right?**

Not completely. The labour law was read in the Official Gazette, some numbers come from newspapers and
accounting firms, and no lawyer checked it. The list of what is simplified is in the docs.

Open: `docs/law.md`

**15. What would break first with real customers? What would you do next?**

There is no "forgot password" by email, no final settlement for someone who leaves, and no sick-pay
percentages. It has never had real traffic. I would start with email, and with an accountant who checks the
rules.

Open: `docs/law.md`

## What to say about AI

Say it early, and before they ask. The README says it too. Change this example until every word is true for
you:

> "The code was written by an AI agent, Claude Code, and that includes the backend. I gave it the goal and
> directed it. I am a frontend developer. I have studied the code since then, and I can show you the parts I
> know well."

What helps:

- **Say what you did.** Only things that really happened: the goal you gave, what you asked to change, what
  you checked by eye, what you changed yourself.
- **Say what you did not do.** The agent read the law and designed the row level security. If you have not
  checked a part yourself, say so.
- **Do not say "I decided" for a choice the agent made.** Say "the project uses this, and this is what it
  costs". The records in `docs/decisions` are for that.
- **Show that you can judge the code.** Name a weak point and how you would fix it. This page has several.
- **Make some of it yours.** Pick one real improvement, build it yourself, and be ready to talk about every
  line. That is a stronger answer than any sentence on this page.

If a question goes deeper than you know: "I have not studied that part yet. Let me open the file and think
aloud." That is a good answer. A guess is not.
