# 9. Undo instead of "are you sure?"

## Context

A question before every action gets a "yes" without reading. It costs time each time, and it does not stop
mistakes.

## Decision

Actions happen at once and offer a way back. An answered leave request stays in its place, says what happened,
and shows Undo (`src/ui/use-settled.ts`, `src/ui/settled-line.tsx`). Other actions show a message with Undo
for ten seconds (`src/ui/toast.tsx`).

Undo is a real command on the server with its own checks, for example `reopenLeave` in
`src/server/leave/commands.ts`. It writes its own line in the history, and the line of the first action stays.

Three actions with no way back ask first: approving a payroll (`src/features/payroll/approve-button.tsx`),
taking someone's access away (`src/features/settings/access-card.tsx`), and cancelling your own request
(`src/ui/sure-button.tsx`).

## What it costs

- Every undo is one more command to write and test. Three forms do not have one: adding a person, a person's
  details, and a correction of a leave balance. HR puts the last two right by saving again. Someone who was added
  by mistake gets other details or a last day.
- Sometimes an undo is not possible any more. When declined days were booked again, the command says no.
- A second change of pay on the same day replaces the first one, so there is nothing to go back to. The app
  then offers no Undo.

## What would change our mind

An action that sends something out, such as an email or a bank payment. It cannot be called back, so it would
ask first.
