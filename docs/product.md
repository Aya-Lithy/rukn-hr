# The product

## Who it is for

Companies in Egypt with about 10 to 100 people and no HR department. HR is one more job for someone who
already has a job: the founder, the accountant or the office manager.

Three kinds of people use it. They are the three roles in `src/domain/access/can.ts`:

| Role     | In the demo  | What they do                                                           |
| -------- | ------------ | ---------------------------------------------------------------------- |
| HR       | Mona Hafez   | Runs payroll, keeps the files, answers requests, watches the deadlines |
| Manager  | Karim Shawky | Answers the leave requests of their own team                           |
| Employee | Salma Adel   | Asks for leave, reads their own payslips                               |

## The problem

A payslip is a list of results. When someone asks "why is it less this month?", the person who runs payroll
has to work backwards: was it the tax, the insurance, a day of unpaid leave?

The rules also move. On 1 January 2027 three things change at once (the numbers are in
`src/domain/law/rules.ts`):

| Rule                              | 2026       | 2027       |
| --------------------------------- | ---------- | ---------- |
| Insurance taken from the employee | 11%        | 11.5%      |
| Highest pay that insurance counts | EGP 16,700 | EGP 19,300 |
| Minimum wage                      | EGP 7,000  | EGP 8,500  |

So in January most payslips change, although nobody did anything. That is the moment when a number has to
explain itself.

This is reasoning, not research. No user interviews were done for this project, and it has no customers.

## The principles

**1. Every number explains itself.** Press a number and you see how it was worked out, and a link to the law
or to the source that was used. The rule engine returns the explanation together with the number
(`src/domain/working.ts`), so the two cannot disagree.

**2. Answers before tables.** A page starts with a sentence that says how things stand. Under the greeting on
the home page: "4 requests are waiting for you, and December is ready to approve." As the title of the
deadlines page: "5 things are late". The table below only gives the details.

**3. Undo instead of "are you sure?".** Approving a request happens at once. The line stays where it was, says
what happened, and offers Undo. Three steps with no way back ask first. The big one is approving a payroll
(`src/features/payroll/approve-button.tsx`). Cancelling your own request and taking someone's access away ask
too. Three forms have no Undo and do not ask: adding a person, a person's details, and a correction of a leave
balance. HR puts the last two right by saving again. Someone who was added by mistake gets other details or a last
day.

**4. The law sits next to the work.** The leave form checks the rules while someone chooses the days. The
deadlines page lists what the law expects, with the button that settles it.

**5. Private means private.** A salary is between a person and HR. The direct manager does not see it. A
colleague sees that someone is away, and never why. A manager sees how many leave days a person has left, but
not the working, because the working can say that someone is over fifty or has a disability (`getBalance` in
`src/server/leave/queries.ts`).

**6. Arabic is not a translation added later.** Both languages were there from the start: the fonts were
chosen for both, the layout turns around, and each reader chooses ٠١٢ or 012.

**7. Say what is not known.** Holidays that wait for the moon or for the Cabinet are marked as expected. When
the rule book is about to run out, the home page of HR says so (`rulesEnd` in `src/server/home/queries.ts`).

## What is in it

| Page      | What it answers                                              |
| --------- | ------------------------------------------------------------ |
| Home      | What needs me today?                                         |
| People    | Who works here, what do they earn, which papers are missing? |
| Time off  | Who is away, what is waiting, how many days are left?        |
| Payroll   | What do we pay, and why is it not last month's amount?       |
| Payslips  | What did I get, and how was it worked out?                   |
| Deadlines | What does the law expect from us soon?                       |
| History   | Who changed what, and when?                                  |
| Settings  | Rest days, holidays, extra leave days, and who can sign in   |

## What was left out, and why

| Left out                                     | Why                                                                                     |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Clocking in and out                          | It needs devices or a phone app. It is a product of its own                             |
| Hiring and performance reviews               | They do not share the idea: there is no number to explain                               |
| Paying salaries through a bank               | It needs contracts with banks. Rukn gives the accountant a CSV file instead             |
| Sending forms to the tax or insurance office | Not built. A wrong form is worse than no form                                           |
| Final settlement when someone leaves         | Not built. Rukn should not show a number that it cannot explain                         |
| Email                                        | It needs a paid service and a domain. HR copies an invite link, or sends it by WhatsApp |
| Profile pictures                             | They add work for HR and answer no question                                             |
| Other countries                              | The rules are the product. Every country is new reading, not a setting                  |

Leaving out email has a price. If the only HR person of a company loses the password, there is no way back in.
With two HR people it works: one sends the other a new invite link (`acceptInvite` in
`src/server/auth/accounts.ts`).

[law.md](law.md) lists what is simplified inside the rules that are there.
