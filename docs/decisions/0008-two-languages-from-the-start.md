# 8. Arabic and English from the start

## Context

Employees may prefer Arabic, and the accountant or the owner may prefer English. When a second language is
added late, the layout is already full of "left" and "right", and the sentences are glued together in the
code.

## Decision

- Both languages have their own address and all the texts (`messages/en`, `messages/ar`). A missing Arabic
  text is a type error.
- People, jobs, teams and holidays have a name in both languages in the database. One is enough: the other
  then shows the same name.
- Layouts say "start" and "end". The line of the margin measures from the reading side.
- The reader chooses the digits, ٠١٢ or 012 (`src/i18n/format.ts`).
- Arabic sentences do not use a verb or an adjective that has to agree with a named person, because the name
  does not say how. "The approval of the leave of Salma", and not "Salma was approved".

## What it costs

- Every text is written twice, and Arabic has up to six plural forms.
- Every screen has to be looked at twice.
- Forms ask for two names.
- The digits in a finished sentence need an extra step, `format.text`. It is easy to forget.

## What would change our mind

Nothing for Arabic. If English turned out to be unused, one language would make every change cheaper.
