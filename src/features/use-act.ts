'use client';

import { useTranslations } from 'next-intl';
import { unstable_rethrow } from 'next/navigation';
import { useCallback, useTransition } from 'react';
import type { Answer, AnswerCode } from '@/server/act';
import { toast } from '@/ui/toast';

/** The sentence for a refusal. */
export function useRefusal(): (code: AnswerCode) => string {
  const t = useTranslations('refusal');
  return useCallback((code) => t(code), [t]);
}

/** Calls a Server Action. When no answer comes back at all, the connection is the problem, and not Rukn. */
export const reach = <Value>(work: () => Promise<Answer<Value>>): Promise<Answer<Value>> =>
  work().catch((error: unknown) => {
    // An action that leads to another page ends like this too, and Next.js has to get it.
    unstable_rethrow(error);
    return { ok: false, code: 'offline' };
  });

/**
 * Runs a Server Action and keeps the page usable while it works. A refusal is shown as a message, so no
 * failure is ever silent. A lost connection counts as a failure too.
 */
export function useAct(): {
  busy: boolean;
  run: <Value>(
    work: () => Promise<Answer<Value>>,
    then?: (value: Value) => void,
    otherwise?: (code: AnswerCode) => void,
  ) => void;
} {
  const [busy, startTransition] = useTransition();
  const say = useRefusal();
  const run = useCallback(
    <Value>(
      work: () => Promise<Answer<Value>>,
      then?: (value: Value) => void,
      otherwise?: (code: AnswerCode) => void,
    ) => {
      startTransition(async () => {
        const answer = await reach(work);
        if (answer.ok) then?.(answer.value);
        else if (otherwise) otherwise(answer.code);
        else toast.failed(say(answer.code));
      });
    },
    [say],
  );
  return { busy, run };
}
