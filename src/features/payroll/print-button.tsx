'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/ui/button';

export function PrintButton() {
  const t = useTranslations('common');
  return (
    <Button look="quiet" icon="print" onClick={() => print()}>
      {t('print')}
    </Button>
  );
}
