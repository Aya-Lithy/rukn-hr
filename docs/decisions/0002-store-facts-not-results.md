# 2. Store the facts, not the results, until a payroll is approved

## Context

Many HR systems add leave days with a job at night, and store the balance. When someone corrects a hire date,
the stored balance is wrong, and nobody knows why.

## Decision

Rukn stores facts: dates, salaries, requests. Balances, deadlines and open payroll months are worked out from
them each time (`src/domain/leave/entitlement.ts`, `src/domain/payroll/run.ts`).

The one exception is an approved month. It is history. For each payslip Rukn writes down the amounts,
everything they were worked out from (`input`), and which rules were used (`rulesFrom`). The table is
append-only: the app's database role cannot change or delete a row.

A locked payslip shows its stored amounts. Its explanation is worked out again from the stored input. A test
checks that both agree for every payslip in the demo (`src/server/payroll/payroll.test.ts`).

## What it costs

- Every look at an open month works it out again.
- Months must be approved in order, because tax builds up through the year.
- A mistake in an approved month cannot be edited. HR can add a bonus in a later month. There is no way yet to
  take money back, except as an advance.
- `calculatePayslip` can never change its result for old input. A change to the method needs a way to keep the
  old one.

## What would change our mind

A company so large that the page becomes slow. The first step would then be to keep results for a short time,
and not to store balances.
