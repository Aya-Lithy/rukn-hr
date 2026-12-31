# 1. The working is data, and it comes with the number

## Context

Every number must explain itself, in two languages. The explanation could be a text that is written somewhere
else, next to the number. Then someone changes the formula, forgets the text, and the page tells a lie.

## Decision

The function that works out a number also returns how it did it: a `Working` with lines, a total and sources
(`src/domain/working.ts`). It holds no sentences, only the name of a sentence and its values.
`src/i18n/say.ts` writes the sentence in the language of the reader.

The explanation of a change works the same way. `explainChange` (`src/domain/payroll/change.ts`) runs the real
payslip again after each step, so the steps add up to the whole difference.

## What it costs

- The rule functions are longer than plain formulas.
- The names of sentences come from the engine as text, so TypeScript cannot check them.
  `src/i18n/phrases.test.ts` does it.
- Explaining a change works out several payslips for each person.

## What would change our mind

If only a few numbers needed an explanation, a hand-written text for each would be cheaper.
