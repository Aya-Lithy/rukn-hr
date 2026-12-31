'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { Role } from '@/domain/access/can';
import { useFormat, useJobOf, useNameOf } from '@/i18n/client';
import { matches } from '@/i18n/search';
import type { AccessRow } from '@/server/auth/access';
import { Button } from '@/ui/button';
import { Card, CardHead } from '@/ui/card';
import { Dialog, DialogActions, DialogText, useSubject } from '@/ui/dialog';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuChoices, MenuItem, MenuLine } from '@/ui/menu';
import { SearchField } from '@/ui/segmented';
import { Head, rowStyle, Table } from '@/ui/table';
import { Tag } from '@/ui/tag';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { changeAccess } from './actions';
import { InviteDialog, rolesInOrder } from './invite-dialog';

const groups = ['in', 'invited', 'out'] as const;
type Group = (typeof groups)[number];
const groupOf = (row: AccessRow): Group => (row.role ? 'in' : row.invitedUntil ? 'invited' : 'out');

/** Who can open Rukn, and as what. */
export function AccessCard({
  rows,
  company,
}: {
  rows: readonly AccessRow[];
  company: { nameEn: string; nameAr: string };
}) {
  const t = useTranslations('settings.access');
  const tPeople = useTranslations('settings');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const nameOf = useNameOf();
  const jobOf = useJobOf();
  const { run } = useAct();
  const [text, setText] = useState('');
  const inviting = useSubject<AccessRow>();
  const removing = useSubject<AccessRow>();

  const shown = rows.filter(
    ({ person }) => !text.trim() || matches(text, [person.nameEn, person.nameAr, person.jobEn, person.jobAr]),
  );

  const change = (row: AccessRow, role: Role, canUndo = true) => {
    const before = row.role;
    if (role === before) return;
    const name = nameOf(row.person);
    run(
      () => changeAccess({ employeeId: row.person.id, role }),
      () =>
        toast.done(
          canUndo ? t('changed', { name, role: t(`roles.${role}.name`) }) : tCommon('undone'),
          canUndo && before
            ? { label: tCommon('undo'), run: () => change({ ...row, role }, before, false) }
            : undefined,
        ),
    );
  };

  return (
    <Card>
      <CardHead title={t('title')}>
        <SearchField label={tCommon('search')} value={text} onChange={setText} />
      </CardHead>
      <Table className="mt-2">
        <caption className="sr-only">{t('title')}</caption>
        <thead className="sr-only">
          <tr>
            <Head>{t('person')}</Head>
            <Head>{t('role')}</Head>
            <Head end>{t('actions')}</Head>
          </tr>
        </thead>
        {groups.map((group) => {
          const members = shown.filter((row) => groupOf(row) === group);
          if (members.length === 0) return null;
          return (
            <tbody key={group} className="divide-y divide-line border-t border-line">
              <tr className="bg-canvas/50">
                <th scope="rowgroup" colSpan={3} className="py-2 text-start text-small font-semibold">
                  {t(`groups.${group}`)}{' '}
                  <span className="ms-1 font-normal text-muted">{format.number(members.length)}</span>
                </th>
              </tr>
              {members.map((row) => {
                const name = nameOf(row.person);
                return (
                  <tr key={row.person.id} className={rowStyle}>
                    <th scope="row" className="py-2.5 text-start font-normal">
                      <span className="font-medium">{name}</span>
                      <span className="block text-note text-muted">{jobOf(row.person)}</span>
                    </th>
                    <td className="py-2.5 text-small">
                      {row.role && t(`roles.${row.role}.name`)}
                      {row.email && (
                        <bdi className="block text-note break-all text-muted" dir="ltr">
                          {row.email}
                        </bdi>
                      )}
                      {!row.role && row.invitedUntil && (
                        <span className="text-muted">
                          {t('expires', { date: format.moment(row.invitedUntil) })}
                        </span>
                      )}
                    </td>
                    <td className="py-1 text-end align-middle">
                      {row.isSelf ? (
                        <Tag>{t('you')}</Tag>
                      ) : row.role ? (
                        <div className="flex justify-end">
                          <Menu
                            trigger={<IconButton icon="dots" label={t('more', { name })} className="-me-2" />}
                          >
                            <MenuChoices<Role>
                              label={t('may')}
                              value={row.role}
                              onChange={(role) => change(row, role)}
                              options={rolesInOrder.map((role) => ({
                                value: role,
                                label: t(`roles.${role}.name`),
                                about: t(`roles.${role}.about`),
                              }))}
                            />
                            <MenuLine />
                            <MenuItem icon="link" onClick={() => inviting.open(row)}>
                              {t('lost')}
                            </MenuItem>
                            <MenuItem icon="signOut" onClick={() => removing.open(row)}>
                              {t('remove')}
                            </MenuItem>
                          </Menu>
                        </div>
                      ) : (
                        <Button
                          size="small"
                          look="quiet"
                          aria-label={t(row.invitedUntil ? 'againFor' : 'inviteFor', { name })}
                          onClick={() => inviting.open(row)}
                        >
                          {t(row.invitedUntil ? 'again' : 'invite')}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </Table>
      {shown.length === 0 && (
        <p role="status" className="border-t border-line px-5 py-8 text-muted sm:px-6">
          {tPeople('nobody', { text: text.trim() })}
        </p>
      )}
      <InviteDialog
        row={inviting.subject}
        open={inviting.isOpen}
        onClose={inviting.close}
        company={company}
      />
      <RemoveDialog row={removing.subject} open={removing.isOpen} onClose={removing.close} />
    </Card>
  );
}

/** An account cannot be brought back, only made again. That is why this one asks first. */
function RemoveDialog({ row, open, onClose }: { row: AccessRow | null; open: boolean; onClose: () => void }) {
  const t = useTranslations('settings.access');
  const tCommon = useTranslations('common');
  const nameOf = useNameOf();
  const { busy, run } = useAct();
  const name = row ? nameOf(row.person) : '';
  return (
    <Dialog open={open} onClose={onClose} title={t('removing.title', { name })}>
      <DialogText>{t('removing.about')}</DialogText>
      <DialogActions>
        <Button look="quiet" onClick={onClose}>
          {tCommon('cancel')}
        </Button>
        <Button
          look="danger"
          busy={busy}
          onClick={() =>
            row &&
            run(
              () => changeAccess({ employeeId: row.person.id, role: null }),
              () => {
                onClose();
                toast.done(t('removed', { name }));
              },
            )
          }
        >
          {t('removing.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
