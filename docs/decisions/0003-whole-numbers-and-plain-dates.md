# 3. Money in whole piasters, dates as text, rules by month

## Context

`0.1 + 0.2` is not `0.3` in JavaScript. A `Date` is a moment, and the same moment is another day in another
time zone. Both cause small mistakes that are hard to find in a payroll.

## Decision

- **Money** is a whole number of piasters, and a rate is a whole number of basis points: 11.5% is `1150`
  (`src/domain/money.ts`). One function divides and rounds, `divideRounded`.
- **A day** is a text such as `2027-01-01` (`src/domain/date.ts`). Texts in this form sort in the right order.
- **"Today"** comes from one place on the server, `src/server/clock.ts`, in the time zone of Cairo. The rules
  get it as an input.
- **The law** is a list of rules with a first month (`ruleBook` in `src/domain/law/rules.ts`). A change is a
  new entry.

## What it costs

- Money and rates are both of the type `number`. TypeScript does not stop someone from adding one to the
  other.
- Amounts must be turned into pounds for the screen and back in every form field.
- A rule that starts in the middle of a month cannot be written down. None was needed so far.

## What would change our mind

A currency or a product with parts smaller than a piaster, or a law that starts in the middle of a month.
