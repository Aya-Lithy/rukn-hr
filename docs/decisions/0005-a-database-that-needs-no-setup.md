# 5. A database that needs no setup

## Context

A person who looks at this project has a few minutes. Every step before the first screen loses some of them.
The tests need a database too, and a fake one would not test row level security.

## Decision

Without `DATABASE_URL`, Rukn runs PGlite: Postgres compiled to WebAssembly, inside the Node process
(`src/server/db/client.ts`). It makes its own tables when it starts. With `DATABASE_URL`, the same code uses
the `pg` driver.

Tests open a new database in memory (`tests/demo.ts`). The same tests can also run on a real server, with
`TEST_DATABASE_URL`.

## What it costs

- There are two drivers. They wrap errors differently, and `src/server/db/errors.ts` has to know that.
- PGlite has one connection. An `inCompany` inside another `inCompany` would wait for ever. Two people at the
  same moment cannot be tested with it, so those tests need a real server.
- It lives in one process, so it does not fit a platform with many small servers. The app refuses to start it
  on Vercel.
- `pnpm install` is larger.

## What would change our mind

If the two drivers behaved differently in a way that hides a mistake, all tests would run on a real server
only.
