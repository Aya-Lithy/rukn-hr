# 7. A static frame, and private data that streams in

## Context

Almost every page of the app is private and different for each person. A page that is drawn fully on the
server shows nothing until the slowest query is done. A page that loads its data in the browser first shows an
empty page, and needs an API.

## Decision

Next.js with `cacheComponents` (`next.config.ts`). The frame of a page is built ahead of time. Everything that
reads the session or the database stands inside a `<Suspense>` and streams into the frame.

Changes go through Server Actions. `act` (`src/server/act.ts`) sends the answer and the fresh page back in one
response. So the browser needs no API, only an address that downloads a payroll as a CSV file. And it keeps no
copy of the server's data that could get old.

## What it costs

- It is a young part of Next.js. There are fewer examples, and an update may change it.
- The rules are strict. Reading a cookie or the clock in the wrong place breaks the build. `getSession`
  (`src/server/auth/session.ts`) calls `io()` for this reason.
- Next.js keeps pages that someone has visited. A page that comes back can still have an old note open, so
  `src/ui/margin.tsx` has to close it.
- A phone app would need a real API. There is none.

## What would change our mind

A second client, such as a phone app. The commands in `src/server` would stay, and an API would stand in front
of them.
