'use client';

import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type SubmitEvent } from 'react';
import { addMonths, maxDate, monthOf, partsOf, yearsCompleted, type IsoDate } from '@/domain/date';
import { rulesFor } from '@/domain/law/rules';
import { leaveEntitlement, type LeaveFacts } from '@/domain/leave/entitlement';
import type { Money } from '@/domain/money';
import { ordinaryMonth } from '@/domain/payroll/offer';
import { isOldEnough, PROBATION_MONTHS, probationEnd } from '@/domain/people/employment';
import { cleanDigits, readNationalId } from '@/domain/people/national-id';
import { useFormat, useNameOf } from '@/i18n/client';
import { useRouter } from '@/i18n/navigation';
import type { PersonFormData } from '@/server/people/queries';
import { Button } from '@/ui/button';
import { ButtonLink } from '@/ui/button-link';
import { Card } from '@/ui/card';
import {
  Checkbox,
  Choices,
  DateField,
  focusFirstMistake,
  MoneyField,
  noDate,
  NumberField,
  partsFrom,
  readDate,
  SelectField,
  TextField,
  type DateParts,
} from '@/ui/field';
import { Icon } from '@/ui/icon';
import { Why } from '@/ui/margin';
import { PageHead } from '@/ui/page';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { LawLinks, WorkingNote } from '../why/working-note';
import { add, edit, type DetailsInput } from './actions';
import { CompanyCostNote, TakeHomeNote } from './pay-notes';

/** What stands in the form, as it was typed. */
interface Draft {
  hasId: 'yes' | 'no';
  nationalId: string;
  birthday: DateParts;
  gender: 'female' | 'male' | null;
  nameEn: string;
  nameAr: string;
  phone: string;
  jobEn: string;
  jobAr: string;
  /** Empty for no team, and "new" for one that does not exist yet. */
  team: string;
  newTeam: string;
  manager: string;
  firstDay: DateParts;
  contract: 'open' | 'fixed';
  contractEnd: DateParts;
  probation: string;
  basic: Money | null;
  allowances: Money | null;
  earlierYears: number | null;
  earlierMonths: number | null;
  hasDisability: boolean;
  hazardousWork: boolean;
}

const NEW_TEAM = 'new';

function draftFrom({ person, today }: PersonFormData): Draft {
  const known = person?.known;
  const months = known?.priorServiceMonths ?? 0;
  return {
    hasId: known?.birthDate && !known.nationalId ? 'no' : 'yes',
    nationalId: known?.nationalId ?? '',
    birthday: partsFrom(known?.birthDate ?? null),
    gender: known?.gender ?? null,
    nameEn: known?.nameEn ?? '',
    nameAr: known?.nameAr ?? '',
    phone: known?.phone ?? '',
    jobEn: known?.jobEn ?? '',
    jobAr: known?.jobAr ?? '',
    team: known?.departmentId ?? '',
    newTeam: '',
    manager: known?.managerId ?? '',
    firstDay: partsFrom(known?.hireDate ?? today),
    contract: known?.contractEnd ? 'fixed' : 'open',
    contractEnd: known?.contractEnd ? partsFrom(known.contractEnd) : noDate,
    probation: String(PROBATION_MONTHS),
    basic: null,
    allowances: null,
    earlierYears: Math.floor(months / 12) || null,
    earlierMonths: months % 12 || null,
    hasDisability: known?.hasDisability ?? false,
    hazardousWork: known?.hazardousWork ?? false,
  };
}

const isNumber = (value: number | null): value is number => value !== null && !Number.isNaN(value);

/**
 * Someone new, or the details of someone who is here.
 *
 * The national ID comes first because it fills in three other fields, and the pay shows what it means while
 * it is typed: what arrives, what the company pays, and how much leave comes with it.
 */
export function PersonForm({ data }: { data: PersonFormData }) {
  const { today, departments, managers, extraDays, person } = data;
  const isNew = person === null;
  const t = useTranslations('people.form');
  const tCommon = useTranslations('common');
  const tPeople = useTranslations('people');
  const format = useFormat();
  const nameOf = useNameOf();
  const router = useRouter();
  const { busy, run } = useAct();
  const [draft, setDraft] = useState(() => draftFrom(data));
  const [tried, setTried] = useState(false);
  const set =
    <Key extends keyof Draft>(key: Key) =>
    (value: Draft[Key]) =>
      setDraft((now) => ({ ...now, [key]: value }));

  /* What the form says so far. */
  const read = draft.hasId === 'yes' ? readNationalId(draft.nationalId) : null;
  const birthDate = read ? (read.ok ? read.id.birthDate : null) : readDate(draft.birthday);
  const gender = read ? (read.ok ? read.id.gender : null) : draft.gender;
  const firstDay = readDate(draft.firstDay);
  const contractEnd = draft.contract === 'fixed' ? readDate(draft.contractEnd) : null;
  const onProbation = isNew && firstDay !== null && addMonths(firstDay, PROBATION_MONTHS) > today;
  const probation = onProbation ? Number(draft.probation) : 0;
  const payDay = maxDate(firstDay ?? today, today);
  const minimum = rulesFor(monthOf(payDay)).minimumWage;
  const pay =
    isNumber(draft.basic) && !Number.isNaN(draft.allowances)
      ? { basic: draft.basic, allowances: draft.allowances ?? 0 }
      : null;
  const tooYoung = birthDate && firstDay && !isOldEnough(birthDate, firstDay);
  const name = (format.locale === 'ar' ? draft.nameAr || draft.nameEn : draft.nameEn || draft.nameAr).trim();

  /* What is wrong with it. */
  const missing = tCommon('required');
  const age = tooYoung
    ? format.text(t('tooYoung', { age: tCommon('years', format.count(yearsCompleted(birthDate, firstDay))) }))
    : null;
  const typedDigits = cleanDigits(draft.nationalId).length;
  const errors = {
    nationalId: !read
      ? null
      : read.ok
        ? age
        : typedDigits === 0
          ? missing
          : format.text(t(`idProblems.${read.problem}`, { n: format.number(typedDigits) })),
    birthday: read ? null : birthDate ? age : t('badDate'),
    gender: read || gender ? null : missing,
    name: draft.nameEn.trim() || draft.nameAr.trim() ? null : t('oneNeeded'),
    job: draft.jobEn.trim() || draft.jobAr.trim() ? null : t('oneNeeded'),
    newTeam: draft.team !== NEW_TEAM || draft.newTeam.trim() ? null : missing,
    firstDay: !firstDay
      ? t('badDate')
      : person?.lastDay && firstDay > person.lastDay
        ? t('firstDayBad', { date: format.date(person.lastDay) })
        : null,
    contractEnd:
      draft.contract === 'open'
        ? null
        : !contractEnd
          ? t('badDate')
          : firstDay && contractEnd <= firstDay
            ? t('contractEndBad')
            : null,
    basic: !isNew
      ? null
      : draft.basic === null || Number.isNaN(draft.basic)
        ? tCommon('notNumber')
        : pay && pay.basic + pay.allowances < minimum
          ? tPeople('pay.dialog.minimum', {
              minimum: format.pounds(minimum),
              month: format.month(monthOf(payDay)),
              missing: format.pounds(minimum - pay.basic - pay.allowances),
            })
          : null,
    allowances: Number.isNaN(draft.allowances) ? tCommon('notNumber') : null,
    earlierYears: Number.isNaN(draft.earlierYears) ? tCommon('notNumber') : null,
    earlierMonths: Number.isNaN(draft.earlierMonths) ? tCommon('notNumber') : null,
  };
  const problems = Object.values(errors).filter(Boolean).length;
  const shown = (key: keyof typeof errors) => (tried ? errors[key] : null);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (problems > 0 || !birthDate || !gender || !firstDay) {
      setTried(true);
      return focusFirstMistake(event.currentTarget);
    }
    const details: DetailsInput = {
      nameEn: draft.nameEn,
      nameAr: draft.nameAr,
      jobEn: draft.jobEn,
      jobAr: draft.jobAr,
      departmentId: draft.team && draft.team !== NEW_TEAM ? draft.team : null,
      newDepartment: draft.team === NEW_TEAM ? draft.newTeam : null,
      managerId: draft.manager || null,
      hireDate: firstDay,
      contractEnd,
      nationalId: read?.ok ? read.id.value : null,
      birthDate,
      gender,
      governorate: read?.ok ? read.id.governorate : null,
      phone: draft.phone || null,
      priorServiceMonths: (draft.earlierYears ?? 0) * 12 + (draft.earlierMonths ?? 0),
      hasDisability: draft.hasDisability,
      hazardousWork: draft.hazardousWork,
    };
    const leaveFor = (id: string, message: string) => {
      toast.done(message);
      // Next.js keeps this page. The next person must not start with the details of this one.
      if (isNew) {
        setDraft(draftFrom(data));
        setTried(false);
      }
      router.push(`/people/${id}`);
    };
    if (person) run(() => edit({ id: person.id, details }), () => leaveFor(person.id, t('saved', { name }))); // prettier-ignore
    else if (pay) run(() => add({ details, probation, pay }), ({ id }) => leaveFor(id, t('added', { name }))); // prettier-ignore
  };

  // The language someone reads stands first, and says what is wrong for both.
  const inBoth = (about: 'name' | 'job') => {
    const error = shown(about);
    const languages = format.locale === 'ar' ? (['Ar', 'En'] as const) : (['En', 'Ar'] as const);
    return languages.map((language, index) => (
      <TextField
        key={language}
        label={t(`${about}${language}`)}
        lang={language === 'Ar' ? 'ar' : 'en'}
        dir={language === 'Ar' ? 'rtl' : 'ltr'}
        maxLength={120}
        value={draft[`${about}${language}`]}
        onChange={set(`${about}${language}`)}
        error={error && (index === 0 ? error : true)}
      />
    ));
  };

  return (
    <>
      <PageHead
        back={
          person
            ? { href: `/people/${person.id}`, label: nameOf(person.known) }
            : { href: '/people', label: tPeople('title') }
        }
        title={person ? t('edit', { name: nameOf(person.known) }) : t('new')}
      >
        {isNew && t('newAbout')}
      </PageHead>
      <form onSubmit={submit} noValidate className="grid gap-5">
        <Part title={t('who')}>
          <Choices<Draft['hasId']>
            label={t('idKind')}
            value={draft.hasId}
            onChange={set('hasId')}
            className="sm:col-span-2"
            options={[
              { value: 'yes', label: t('egyptian') },
              { value: 'no', label: t('other') },
            ]}
          />
          {read ? (
            <div className="sm:col-span-2">
              <TextField
                label={t('nationalId')}
                hint={read.ok ? undefined : format.text(t('idHint'))}
                inputMode="numeric"
                dir="ltr"
                autoComplete="off"
                maxLength={22}
                className="max-w-80 [&_input]:text-lead [&_input]:tracking-wide [&_input]:tabular-nums"
                value={draft.nationalId}
                onChange={set('nationalId')}
                // Once all the digits are there, a mistake is worth saying at once.
                error={typedDigits >= 14 ? errors.nationalId : shown('nationalId')}
              />
              <p role="status" className="empty:hidden">
                {read.ok && (
                  <span className="mt-2 flex animate-arrive items-start gap-2 text-small">
                    <Icon name="check" className="size-4.5 text-good" />
                    {t(read.id.governorate === 'abroad' ? 'idReadAbroad' : 'idRead', {
                      gender: read.id.gender,
                      date: format.date(read.id.birthDate),
                      place: tPeople(`places.${read.id.governorate}`),
                    })}
                  </span>
                )}
              </p>
              {tooYoung && <LawLinks ids={['labour.62']} className="mt-1.5" />}
            </div>
          ) : (
            <>
              <DateField
                label={t('birthday')}
                value={draft.birthday}
                onChange={set('birthday')}
                error={shown('birthday')}
              />
              <div>
                <Choices<'female' | 'male'>
                  label={t('gender')}
                  value={draft.gender}
                  onChange={set('gender')}
                  columns="grid-cols-2"
                  error={shown('gender')}
                  options={[
                    { value: 'female', label: t('female') },
                    { value: 'male', label: t('male') },
                  ]}
                />
                <p className="mt-1.5 text-small text-muted">{t('genderHint')}</p>
              </div>
            </>
          )}
          {inBoth('name')}
          {!shown('name') && <p className="-mt-3 text-small text-muted sm:col-span-2">{t('oneName')}</p>}
          <TextField
            label={t('phone')}
            optional
            type="tel"
            dir="ltr"
            maxLength={30}
            value={draft.phone}
            onChange={set('phone')}
          />
        </Part>

        <Part title={t('job')}>
          {inBoth('job')}
          <div className="grid gap-3">
            <SelectField
              label={t('team')}
              value={draft.team}
              onChange={set('team')}
              options={[
                { value: '', label: t('teamNone') },
                ...departments.map((department) => ({ value: department.id, label: nameOf(department) })),
                { value: NEW_TEAM, label: t('teamNew') },
              ]}
            />
            {draft.team === NEW_TEAM && (
              <TextField
                label={t('teamName')}
                autoFocus
                maxLength={120}
                value={draft.newTeam}
                onChange={set('newTeam')}
                error={shown('newTeam')}
              />
            )}
          </div>
          <SelectField
            label={t('manager')}
            hint={t('managerHint')}
            value={draft.manager}
            onChange={set('manager')}
            options={[
              { value: '', label: t('managerNone') },
              ...managers.map((manager) => ({ value: manager.id, label: nameOf(manager) })),
            ]}
          />
          <DateField
            label={t('firstDay')}
            value={draft.firstDay}
            onChange={set('firstDay')}
            error={shown('firstDay')}
          />
          {onProbation && (
            <SelectField
              label={t('probation')}
              hint={
                <>
                  {probation > 0 &&
                    firstDay &&
                    `${t('probationUntil', { date: format.date(probationEnd(firstDay, probation)!) })} `}
                  {t('probationHint')}
                </>
              }
              value={draft.probation}
              onChange={set('probation')}
              options={Array.from({ length: PROBATION_MONTHS + 1 }, (_, months) => ({
                value: String(months),
                label: months === 0 ? t('probationNone') : tCommon('months', format.count(months)),
              }))}
            />
          )}
          <Choices<Draft['contract']>
            label={t('contract')}
            value={draft.contract}
            onChange={set('contract')}
            className="sm:col-span-2"
            options={[
              { value: 'open', label: t('contractOpen'), about: t('contractOpenAbout') },
              { value: 'fixed', label: t('contractFixed'), about: t('contractFixedAbout') },
            ]}
          />
          {draft.contract === 'fixed' && (
            <DateField
              label={t('contractEnd')}
              value={draft.contractEnd}
              onChange={set('contractEnd')}
              error={shown('contractEnd')}
            />
          )}
        </Part>

        <Part title={t('rules')} about={t('rulesAbout')}>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 font-medium">{t('earlier')}</legend>
            <div className="flex max-w-80 gap-2">
              <NumberField
                label={t('years')}
                hideLabel
                suffix={t('years')}
                className="flex-1"
                value={draft.earlierYears}
                onChange={set('earlierYears')}
                error={shown('earlierYears')}
              />
              <NumberField
                label={t('months')}
                hideLabel
                suffix={t('months')}
                className="flex-1"
                value={draft.earlierMonths}
                onChange={set('earlierMonths')}
                error={shown('earlierMonths')}
              />
            </div>
            <p className="mt-1.5 text-small text-muted">{format.text(t('earlierHint'))}</p>
          </fieldset>
          <Checkbox
            label={t('disability')}
            hint={format.text(t('disabilityHint'))}
            checked={draft.hasDisability}
            onChange={set('hasDisability')}
          />
          <Checkbox
            label={t('hazard')}
            hint={format.text(t('hazardHint'))}
            checked={draft.hazardousWork}
            onChange={set('hazardousWork')}
          />
        </Part>

        {isNew && (
          <Part title={t('pay')} about={t('payAbout')}>
            <MoneyField
              label={tPeople('pay.dialog.basic')}
              value={draft.basic}
              onChange={set('basic')}
              error={isNumber(draft.basic) && draft.basic >= minimum / 10 ? errors.basic : shown('basic')}
            />
            <MoneyField
              label={tPeople('pay.dialog.allowances')}
              optional
              value={draft.allowances}
              onChange={set('allowances')}
              error={errors.allowances}
            />
            <Meaning
              pay={pay}
              payDay={payDay}
              leave={
                birthDate &&
                firstDay && {
                  hireDate: firstDay,
                  endDate: contractEnd,
                  birthDate,
                  priorServiceMonths: (draft.earlierYears || 0) * 12 + (draft.earlierMonths || 0),
                  hasDisability: draft.hasDisability,
                  hazardousWork: draft.hazardousWork,
                  companyExtraDays: extraDays,
                }
              }
            />
          </Part>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" busy={busy}>
            {!isNew ? t('saveEdit') : name ? t('save', { name }) : t('saveNobody')}
          </Button>
          <ButtonLink look="plain" href={person ? `/people/${person.id}` : '/people'}>
            {tCommon('cancel')}
          </ButtonLink>
          <p role="status" className="text-small font-medium text-late-ink">
            {tried && problems > 0 && tCommon('checkForm', format.count(problems))}
          </p>
        </div>
      </form>
    </>
  );
}

function Part({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <Card className="px-5 pt-4 pb-6 sm:px-6">
      <h2 className="voice text-heading">{title}</h2>
      {about && <p className="text-small text-muted">{about}</p>}
      <div className="mt-4 grid items-start gap-x-5 gap-y-5 sm:grid-cols-2">{children}</div>
    </Card>
  );
}

/** What the numbers in the form come to, worked out while they are typed. */
function Meaning({
  pay,
  payDay,
  leave,
}: {
  pay: { basic: Money; allowances: Money } | null;
  payDay: IsoDate;
  leave: LeaveFacts | null;
}) {
  const t = useTranslations('people.form');
  const tPay = useTranslations('people.pay');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const month = monthOf(payDay);
  const slip = pay && ordinaryMonth(pay, month, leave?.hasDisability);
  const { year } = partsOf(payDay);
  const entitlement = leave && leaveEntitlement(leave, year);
  const leaveTitle = t('leave', { year: format.text(String(year)) });

  const results: { label: string; value: ReactNode }[] = [
    {
      label: t('takeHome'),
      value: slip && (
        <Why title={tPay('netTitle')} note={<TakeHomeNote slip={slip} month={month} />}>
          {format.money(slip.net)}
        </Why>
      ),
    },
    {
      label: t('cost'),
      value: slip && (
        <Why title={tPay('costTitle')} note={<CompanyCostNote slip={slip} />}>
          {format.money(slip.employerCost)}
        </Why>
      ),
    },
    {
      label: leaveTitle,
      value: entitlement && (
        <Why title={leaveTitle} note={<WorkingNote title={leaveTitle} working={entitlement.working} />}>
          {tCommon('days', format.count(entitlement.days))}
        </Why>
      ),
    },
  ];
  return (
    <section aria-label={t('means')} className="rounded-control bg-canvas px-4 py-3 sm:col-span-2 sm:px-5">
      <h3 className="mb-1 text-small font-medium text-muted">{t('means')}</h3>
      {slip || entitlement ? (
        <dl data-wire="under" className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
          {results.map(({ label, value }) => (
            <div key={label} className="max-sm:flex max-sm:items-baseline max-sm:justify-between">
              <dt className="text-small">{label}</dt>
              <dd className="voice text-heading tabular-nums">
                {value ?? <span className="text-muted">–</span>}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>{t('fillPay')}</p>
      )}
    </section>
  );
}
