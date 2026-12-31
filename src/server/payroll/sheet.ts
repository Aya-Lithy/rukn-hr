import type { PayrollRun } from './queries';

type Cell = string | number;

/**
 * A spreadsheet runs a cell that starts with one of these as a formula. A name typed by a user must stay a
 * name, so it gets an apostrophe in front.
 */
const looksLikeFormula = /^[=+\-@\t\r]/;

const write = (cell: Cell): string => {
  if (typeof cell === 'number') return String(cell);
  const text = looksLikeFormula.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Excel only recognises Arabic in a CSV file that starts with this mark. */
const BYTE_ORDER_MARK = '\ufeff';

export const toCsv = (rows: readonly (readonly Cell[])[]): string =>
  BYTE_ORDER_MARK + rows.map((row) => row.map(write).join(',')).join('\r\n') + '\r\n';

const pounds = (amount: number): number => amount / 100;

/** The payroll of one month for the accountant. Plain numbers, so the spreadsheet can add them up. */
export const payrollSheet = (run: PayrollRun, headings: readonly string[]): string =>
  toCsv([
    headings,
    ...run.rows.map(({ code, person, amounts }) => [
      code,
      person.nameEn,
      person.nameAr,
      ...[
        amounts.gross,
        amounts.insurance,
        amounts.tax,
        amounts.martyrs,
        amounts.advance,
        amounts.net,
        amounts.employerInsurance,
        amounts.employerCost,
      ].map(pounds),
    ]),
  ]);
