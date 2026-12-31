# The law behind the numbers

This page says where each rule in Rukn comes from, how it was checked, and what is simplified.

**It is not legal advice.** An AI agent read the sources in December 2026. No lawyer and no accountant has
checked the result. Do not run a real payroll on it before someone has.

The rules are in `src/domain/law/rules.ts`. The links that the app shows are in `src/domain/law/sources.ts`.
The rules are marked as checked until December 2027 (`REVIEWED_THROUGH`).

## How sure is each rule?

| Mark          | Meaning                                                          |
| ------------- | ---------------------------------------------------------------- |
| **Gazette**   | The article was read in the Official Gazette                     |
| **Official**  | It was read on the page or in the guide of the office itself     |
| **Secondary** | It was read in a newspaper, or on the site of an accounting firm |

## Labour Law 14 of 2025

Source: [Official Gazette, PDF](https://faolex.fao.org/docs/pdf/egy238132.pdf). Summaries on the internet
disagree with each other, so the Gazette was used.

| Article | What it says                                                                                                                                                                                                                                                          | Where Rukn uses it                                  | Checked |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------- |
| 2       | A month is 30 days and a year is 365 days                                                                                                                                                                                                                             | Part of a month, unpaid days: `payroll/payslip.ts`  | Gazette |
| 12      | A raise of at least 3% of the insurance wage, one year after hiring or after the last raise                                                                                                                                                                           | `minimumRaise` in `deadlines/find.ts`               | Gazette |
| 54      | Maternity leave: 4 months, at least 45 days of them after the birth, 3 times at most                                                                                                                                                                                  | `leave/request.ts`                                  | Gazette |
| 62      | Nobody under 15 may be employed (training is possible from 14)                                                                                                                                                                                                        | `people/employment.ts`                              | Gazette |
| 88      | A contract is open-ended when it is not written, has no end, or when the work goes on after the end                                                                                                                                                                   | `deadlines/find.ts`                                 | Gazette |
| 90      | Probation is 3 months at most, and only once                                                                                                                                                                                                                          | `people/employment.ts`, `deadlines/find.ts`         | Gazette |
| 92      | The papers in the file of an employee                                                                                                                                                                                                                                 | `deadlines/find.ts`                                 | Gazette |
| 113     | An employer may take back at most 10% of the wage for an advance                                                                                                                                                                                                      | `payroll/payslip.ts`                                | Gazette |
| 120     | A week has at least one paid day of rest, after six working days at most                                                                                                                                                                                              | `updateCompany` in `src/server/company/commands.ts` | Gazette |
| 121     | Overtime: 35% more by day, 70% more by night                                                                                                                                                                                                                          | `payroll/payslip.ts`                                | Gazette |
| 124     | Annual leave: 15 days in the first year, then 21, then 30 after ten years with one employer or more, or from the age of 50, and 45 with a disability. 7 more for hazardous work. A share of it in the first year, after 6 months. Rest days and holidays do not count | `leave/entitlement.ts`, `leave/request.ts`          | Gazette |
| 125     | At least 15 days of leave a year, 6 of them in a row. The balance is settled every 3 years at the latest                                                                                                                                                              | `leave/balance.ts`, `deadlines/find.ts`             | Gazette |
| 126     | Leave for exams, with 10 days of notice                                                                                                                                                                                                                               | `leave/request.ts`                                  | Gazette |
| 128     | Casual leave: 7 days a year and 2 at a time, out of the annual leave. One day for the birth of a child, 3 times at most                                                                                                                                               | `leave/request.ts`                                  | Gazette |
| 130     | One month for Hajj, once, after 5 years                                                                                                                                                                                                                               | `leave/request.ts`                                  | Gazette |
| 131     | Sick leave follows the insurance law                                                                                                                                                                                                                                  | `leave/request.ts`                                  | Gazette |

Unless it says otherwise, the files in this table are in `src/domain`. Four more articles were read in the Gazette, and nothing is
worked out from them: article 61 (a child is anyone under 18), article 89 (a contract is in Arabic, in 4
copies), article 117 (8 hours a day and 48 a week at most) and article 129 (work on a holiday is paid with the
day and double pay).

## Social insurance

| Rule                         | 2026       | 2027       | Checked                                                                                   |
| ---------------------------- | ---------- | ---------- | ----------------------------------------------------------------------------------------- |
| Lowest wage that is counted  | EGP 2,700  | EGP 3,200  | Official: [NOSI, 22 December 2026](https://www.nosi.gov.eg/ar/News/Pages/2026-12-22.aspx) |
| Highest wage that is counted | EGP 16,700 | EGP 19,300 | Official: the same page                                                                   |
| Share of the employee        | 11%        | 11.5%      | Secondary: [Al Mal](https://almaal.org/egypt-social-insurance-rates-2027), PwC            |
| Share of the company         | 18.75%     | 19.25%     | Secondary: the same                                                                       |

The parts of each share, as the code has them:

| Part           | Employee 2026 | Employee 2027 | Company 2026 | Company 2027 |
| -------------- | ------------- | ------------- | ------------ | ------------ |
| Pension        | 9%            | 9.5%          | 12%          | 12.5%        |
| End of service | 1%            | 1%            | 1%           | 1%           |
| Health         | 1%            | 1%            | 3.25%        | 3.25%        |
| Work injuries  |               |               | 1.5%         | 1.5%         |
| Unemployment   |               |               | 1%           | 1%           |

The app shows one link for insurance, the NOSI page. That page gives the limits and the two pension parts of
2027, 9.5% and 12.5%. The other parts and the totals were checked in the secondary sources above.

## Salary tax

Bands of Law 7 of 2024. Checked: secondary
([Deloitte](https://www.deloitte.com/middle-east/en/services/tax/perspectives/amendment-to-tax-brackets-and-annual-personal-exemption.html),
Andersen, PwC). They have been the same since March 2024.

| Yearly income, after the exemption | Rate  |
| ---------------------------------- | ----- |
| Up to 40,000                       | 0%    |
| 40,000 to 55,000                   | 10%   |
| 55,000 to 70,000                   | 15%   |
| 70,000 to 200,000                  | 20%   |
| 200,000 to 400,000                 | 22.5% |
| 400,000 to 1,200,000               | 25%   |
| Above 1,200,000                    | 27.5% |

High incomes lose the cheap bands. The first band that is left then starts at zero:

| Yearly income above | The first band is   |
| ------------------- | ------------------- |
| 600,000             | 10% up to 55,000    |
| 700,000             | 15% up to 70,000    |
| 800,000             | 20% up to 200,000   |
| 900,000             | 22.5% up to 400,000 |
| 1,200,000           | 25% up to 1,200,000 |

- **Exemption:** EGP 20,000 a year. Half as much again (10,000) for a person with a disability.
- **Method:** add up the taxable pay of the year so far, stretch it to 360 days, take the tax for a year, and
  take the share for the days so far. Then subtract what was already paid. Checked: official,
  [Tax Authority questions and answers, version 4, March 2026](https://www.eta.gov.eg/sites/default/files/2026-05/faqs-payroll-system-v4.pdf),
  questions 15, 29, 30, 40 and 110.
- **A published example:** 300,000 a year gives 52,250 of tax
  ([Al Mal](https://almaal.org/payroll-tax-calculation-egypt-2026)). A test in
  `src/domain/payroll/payroll.test.ts` checks this one.

## The other rules

| Rule              | Value                              | Checked                                                                                                                    |
| ----------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Martyrs' Fund     | 5 in every 10,000 of the gross pay | Official: the Tax Authority guide above. The app links to [PwC](https://taxsummaries.pwc.com/egypt/individual/other-taxes) |
| Minimum wage 2027 | EGP 8,500                          | Secondary: [Youm7](https://youm7.com/7619636), about Decision 104 of 2026                                                  |
| Minimum wage 2026 | EGP 7,000                          | No source was written down for this one                                                                                    |
| Lowest raise 2027 | 3%, and at least EGP 350           | Secondary: the same                                                                                                        |
| Lowest raise 2026 | 3%, and at least EGP 250           | Secondary, and only one source for the 250                                                                                 |

## National holidays

The list is in `src/domain/law/holidays.ts`. The Cabinet moves many holidays to a Thursday, so the 2026 list
has the days as they were announced.

| 2026                    | Day off        | Read in                                                                                                    |
| ----------------------- | -------------- | ---------------------------------------------------------------------------------------------------------- |
| Coptic Christmas        | 7 January      | [Dostor](https://dostor.org/5517974)                                                                       |
| 25 January Revolution   | 29 January     | the same                                                                                                   |
| Eid al-Fitr             | 19 to 23 March | sis.gov.eg, [El Fagr](https://elfagr.org/5287726)                                                          |
| Sham El-Nessim          | 13 April       | Dostor                                                                                                     |
| Sinai Liberation Day    | 25 April       | Dostor. No decision that moves it was found                                                                |
| Labour Day              | 7 May          | [Ahram](https://business.ahram.org.eg/News/65286.aspx), [Dostor](https://dostor.org/5533676)               |
| Arafat and Eid al-Adha  | 26 to 31 May   | sis.gov.eg, [El Watan](https://elwatannews.com/news/details/8287341) (Decision 1516 of 2026)               |
| Islamic New Year        | 18 June        | [El Balad](https://elbalad.news/7006000) (Decision 1865 of 2026)                                           |
| 30 June Revolution      | 2 July         | Dostor                                                                                                     |
| 23 July Revolution      | 23 July        | Dostor                                                                                                     |
| Birthday of the Prophet | 27 August      | platinumlist.net                                                                                           |
| Armed Forces Day        | 8 October      | [Egypt Telegraph](https://egypttelegraph.com/article/282795), [Mubasher](https://cairomubasher.com/236554) |

**2027 is expected, not announced.** The days are what the calendar says (read in El Watan). The app marks
them as expected until HR confirms or moves them. For a year that the list does not know, only the holidays
with a fixed date appear. In January, when HR opens Rukn for the first time, it adds the days of the year after
(`addComingHolidays` in `src/server/company/commands.ts`).

The decisions of the Cabinet are about public offices. The Labour Ministry extends them to private companies.
In the sources that were read, this was confirmed only for Labour Day and the Islamic New Year.

## Choices that Rukn made

The law leaves room here, or the source was not clear. Someone else could choose differently.

- **Leave is rounded up** to a whole day, in favour of the employee.
- **An hour of pay** is the monthly pay divided by 240 (30 days of 8 hours). Overtime is worked out on basic
  pay plus allowances.
- **The insurance wage** is the whole monthly pay, basic and allowances, unless another one is stored.
- **The minimum wage** is compared with basic pay plus allowances.
- **In a part of a month**, insurance counts the pay that was earned, and still not less than the lowest wage.
- **A raise counts for the whole month.** Rukn uses the pay that is in force on the last day of the month. The
  dialog lets HR choose a month and not a day.
- **Leave before six months** gives a warning and not a refusal, because a company may agree to it.
- **The list of missing papers** has three: contract, insurance form, medical check. Article 92 asks
  for more than that, for example a record of leave and of penalties.

## Simplified, or not there

**Tax**

- The yearly income is not rounded down to a multiple of 10 pounds.
- Tax starts with the first month that a company runs in Rukn. Pay from earlier in the year, or from another
  employer, is not known.
- There is no settlement at the end of the year or when someone leaves.

**Insurance**

- Days of unpaid leave lower the pay, but not the wage that insurance counts.
- **When the pay does not cover the share.** Insurance is never less than its floor, EGP 368 in 2027. Someone
  who worked one day of a month, or was on unpaid leave for all of it, earns less than that. Rukn then takes no
  more than the pay, and the payslip names the rest, to be settled with the insurance office. What the law wants
  in such a month was not found out, so an accountant should look at it.

**Pay**

- Unpaid leave counts every day of the calendar, rest days included, and each day costs a thirtieth of the
  pay. A whole month away costs the whole month, also in February.
- Work on a holiday (article 129) is not worked out. HR can add a bonus by hand.
- Hours of overtime are typed in. The legal limits on overtime are not checked.
- An advance is limited to a tenth of the pay each month. The rest is not moved to the next month.

**Leave**

- Sick and maternity leave do not change the payslip. What the insurance office pays, and the percentages of
  sick pay, are not worked out.
- The balance is not paid out when someone leaves, and it is not settled every three years. HR brings days
  over by hand.
- That 45 days of maternity leave come after the birth is a reminder. Rukn does not ask for the date of the
  birth.

**National ID**

- The last digit is not checked. The birth date, the governorate and the gender are read from the number.

## Not checked at a source

- The names of two laws that the app shows as labels: Income Tax Law 91 of 2005, with article 8, and Martyrs'
  Fund Law 16 of 2018. The amounts were checked, the names were not.

## When a rule changes

1. Read the source. A summary is not enough for the labour law.
2. Add a **new entry** to `ruleBook` in `src/domain/law/rules.ts`. Never edit an old one: last year's payslips
   still explain themselves with it.
3. Move `REVIEWED_THROUGH` forward.
4. Put the source on this page, and its link in `src/domain/law/sources.ts`.
5. Add the new values to the tests in `src/domain/payroll/payroll.test.ts`.
