'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import type { Role } from '@/domain/access/can';
import { whatsAppNumber } from '@/domain/people/phone';
import { useFormat, useNameOf } from '@/i18n/client';
import type { AccessRow } from '@/server/auth/access';
import { Button } from '@/ui/button';
import { buttonStyle } from '@/ui/button-style';
import { cx } from '@/ui/cx';
import { Dialog, DialogActions, DialogText } from '@/ui/dialog';
import { Choices, controlStyle } from '@/ui/field';
import { Icon } from '@/ui/icon';
import { useAct } from '../use-act';
import { invitePerson } from './actions';

export const rolesInOrder: readonly Role[] = ['employee', 'manager', 'admin'];

interface Made {
  /** Whose link it is. The dialog can open for the next person before it has forgotten the last one. */
  employeeId: string;
  link: string;
  until: string;
}

/**
 * Lets someone in. Rukn sends no email: HR gets a link, and sends it where the two already talk. The link is
 * shown once, because the database keeps only a fingerprint of it.
 */
export function InviteDialog({
  row,
  open,
  onClose,
  company,
}: {
  row: AccessRow | null;
  open: boolean;
  onClose: () => void;
  company: { nameEn: string; nameAr: string };
}) {
  const t = useTranslations('settings.access.dialog');
  const nameOf = useNameOf();
  const [made, setMade] = useState<Made | null>(null);
  const mine = made && made.employeeId === row?.person.id ? made : null;
  const name = row ? nameOf(row.person) : '';
  return (
    <Dialog open={open} onClose={onClose} title={t(mine ? 'ready' : 'title', { name })}>
      {row && <Steps row={row} company={nameOf(company)} made={mine} onMade={setMade} onClose={onClose} />}
    </Dialog>
  );
}

function Steps({
  row,
  company,
  made,
  onMade,
  onClose,
}: {
  row: AccessRow;
  company: string;
  made: Made | null;
  onMade: (made: Made | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations('settings.access.dialog');
  const tRoles = useTranslations('settings.access.roles');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const name = useNameOf()(row.person);
  const form = useId();
  const { busy, run } = useAct();
  const [role, setRole] = useState<Role>(row.role ?? row.suggested);

  // The next person starts with the question again, not with the link of the last one.
  useEffect(() => () => onMade(null), [onMade]);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    run(
      () => invitePerson({ employeeId: row.person.id, role }),
      ({ token, until }) =>
        onMade({
          employeeId: row.person.id,
          link: `${location.origin}/${format.locale}/join/${token}`,
          until,
        }),
    );
  };

  if (made)
    return (
      <Ready
        link={made.link}
        until={made.until}
        phone={row.phone}
        message={t('message', { name, company, link: made.link })}
        onClose={onClose}
      />
    );
  return (
    <>
      <DialogText className="text-muted">{t('about')}</DialogText>
      <form id={form} onSubmit={submit} className="mt-5">
        <Choices<Role>
          label={t('what', { name })}
          value={role}
          onChange={setRole}
          columns=""
          options={rolesInOrder.map((one) => ({
            value: one,
            label: tRoles(`${one}.name`),
            about: tRoles(`${one}.about`),
          }))}
        />
      </form>
      <DialogActions>
        <Button look="quiet" onClick={onClose}>
          {tCommon('cancel')}
        </Button>
        <Button type="submit" form={form} busy={busy} icon="link">
          {t('make')}
        </Button>
      </DialogActions>
    </>
  );
}

function Ready({
  link,
  until,
  phone,
  message,
  onClose,
}: Omit<Made, 'employeeId'> & { phone: string | null; message: string; onClose: () => void }) {
  const t = useTranslations('settings.access.dialog');
  const format = useFormat();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  // The button that made the link is gone, so the focus moves to the link.
  useEffect(() => field.current?.focus(), []);

  /** Selecting a long link scrolls to its end. People should see how it starts. */
  const showLink = () => {
    field.current?.select();
    field.current?.scrollTo({ left: 0 });
  };
  const copy = async () => {
    showLink();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Not every browser allows it. The link is selected now, so Ctrl+C does the rest.
    }
  };
  const number = phone && whatsAppNumber(phone);

  return (
    <>
      <DialogText className="text-muted">{t('once', { date: format.moment(until) })}</DialogText>
      <label htmlFor={id} className="mt-5 mb-1.5 block font-medium">
        {t('link')}
      </label>
      <input
        ref={field}
        id={id}
        readOnly
        dir="ltr"
        value={link}
        onFocus={showLink}
        className={cx(controlStyle, 'text-small')}
      />
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button icon={copied ? 'check' : 'copy'} onClick={copy}>
          <span aria-live="polite">{t(copied ? 'copied' : 'copy')}</span>
        </Button>
        <a
          href={`https://wa.me/${number ?? ''}?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noreferrer"
          className={buttonStyle('quiet')}
        >
          <Icon name="chat" />
          {t('whatsapp')}
        </a>
      </div>
      <DialogActions>
        <Button look="plain" onClick={onClose}>
          {t('done')}
        </Button>
      </DialogActions>
    </>
  );
}
