# 4. The database guards the rows

## Context

Many companies share the same tables. One forgotten `where company_id = …` would show the salaries of one
company to another. That is the worst mistake this product can make.

## Decision

Postgres row level security. For every piece of company work, `inCompany` (`src/server/db/scope.ts`) steps
down to a weaker role and tells the database who is asking. The policies are in
`src/server/db/migrations`. They cover the company, private rows inside a company, and who may approve leave.

The app still checks with `can()` (`src/domain/access/can.ts`), because a person should read a clear "no" and
not a database error.

`src/server/db/isolation.test.ts` asks the database directly, without the app in between.

## What it costs

- All company work runs in a transaction, also a simple read.
- Some rules exist twice, in TypeScript and in SQL.
- The policies do not repeat every rule. For example, only the code knows how many days of leave are left.
- The code in `src/server/auth` and `src/server/demo` goes around the policies with `asSystem`. It has to be
  read with more care. A lint rule (`eslint/rules.mjs`) keeps `asSystem` out of all other places, except the
  health check.
- The database user of the app must be allowed to create a role when the tables are first made.

## What would change our mind

A customer who must have a database of their own. Then each company would get one, and the policies would stay
for the private rows.
