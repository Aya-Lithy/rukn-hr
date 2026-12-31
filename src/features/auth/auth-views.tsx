import 'server-only';
import { getTranslations } from 'next-intl/server';
import { Suspense, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { getNameOf, getStaticFormat } from '@/i18n/server';
import { readInvite } from '@/server/auth/accounts';
import { getSession } from '@/server/auth/session';
import { ButtonLink } from '@/ui/button-link';
import { Card } from '@/ui/card';
import { Kufic } from '@/ui/logo';
import { Message } from '@/ui/message';
import { Bone, BoneRows } from '@/ui/skeleton';
import { PublicHeader } from '../landing/public-frame';
import { JoinForm, SignInForm, SignUpForm } from './auth-forms';

/** The form, and beside it what someone wants to know before they fill it in. */
function AuthFrame({
  path,
  title,
  about,
  aside,
  children,
}: {
  path: string;
  title: ReactNode;
  about: ReactNode;
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <PublicHeader path={path} />
      <main className="grid rail:min-h-[calc(100dvh-5.25rem)] rail:grid-cols-[minmax(0,3fr)_minmax(22rem,2fr)]">
        <div className="mx-auto w-full max-w-lg px-4 pt-10 pb-16 sm:px-6 rail:py-16">
          <h1 className="voice text-title">{title}</h1>
          <p className="mt-2 mb-8 text-lead text-muted">{about}</p>
          <Card className="p-5 sm:p-6">{children}</Card>
        </div>
        <aside className="flex flex-col justify-between gap-16 frame px-4 py-12 sm:px-6 rail:px-12 rail:py-16">
          <div className="max-w-md">{aside}</div>
          <Kufic className="h-20 self-start rail:h-28" />
        </aside>
      </main>
    </>
  );
}

function Steps({ title, steps }: { title: string; steps: readonly string[] }) {
  return (
    <div>
      <h2 className="mb-4 heading">{title}</h2>
      <ul className="grid gap-4">
        {steps.map((step) => (
          <li key={step} className="flex gap-3.5 border-t border-line pt-4">
            <span aria-hidden="true" className="mt-[0.5lh] size-1.5 shrink-0 -translate-y-1/2 bg-spark" />
            <span className="max-w-prose">{step}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export async function SignInView() {
  const [t, format] = [await getTranslations('auth'), await getStaticFormat()];
  return (
    <AuthFrame
      path="/sign-in"
      title={t('signIn.title')}
      about={t('signIn.about')}
      aside={
        <dl className="grid gap-5">
          {(
            [
              [t('signIn.lostTitle'), t('signIn.lost')],
              [t('signIn.firstTitle'), format.text(t('signIn.first'))],
            ] as const
          ).map(([question, reply]) => (
            <div key={question} className="border-t border-line pt-4">
              <dt className="heading">{question}</dt>
              <dd className="mt-1 max-w-prose text-muted">{reply}</dd>
            </div>
          ))}
        </dl>
      }
    >
      <Suspense>
        <AlreadyIn />
      </Suspense>
      <SignInForm />
      <p className="mt-5 text-small text-muted">
        {t('signIn.new')}{' '}
        <Link href="/sign-up" className="link font-medium text-ink">
          {t('signIn.create')}
        </Link>
      </p>
    </AuthFrame>
  );
}

/** Someone who is signed in already usually only wants to get back. */
async function AlreadyIn() {
  const session = await getSession();
  if (!session) return null;
  const [t, nameOf] = [await getTranslations('auth'), await getNameOf()];
  return (
    <p className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5 text-small">
      <span className="font-medium">{t('already', { name: nameOf(session.person) })}</span>
      <ButtonLink href="/home" look="quiet" size="small">
        {t('alreadyGo')}
      </ButtonLink>
    </p>
  );
}

export async function SignUpView() {
  const t = await getTranslations('auth');
  return (
    <AuthFrame
      path="/sign-up"
      title={t('signUp.title')}
      about={t('signUp.about')}
      aside={
        <Steps
          title={t('next')}
          steps={[t('signUp.steps.days'), t('signUp.steps.people'), t('signUp.steps.invite')]}
        />
      }
    >
      <SignUpForm />
      <p className="mt-5 text-small text-muted">
        {t('signUp.have')}{' '}
        <Link href="/sign-in" className="link font-medium text-ink">
          {t('signUp.signIn')}
        </Link>
      </p>
    </AuthFrame>
  );
}

export async function JoinView({ token: asked }: { token: Promise<string> }) {
  const [token, session] = [await asked, await getSession()];
  const [invite, t, format, nameOf] = [
    await readInvite(token),
    await getTranslations('auth'),
    await getStaticFormat(),
    await getNameOf(),
  ];
  if (!invite) {
    return (
      <>
        <PublicHeader path="/sign-in" />
        <main className="mx-auto max-w-[94rem] px-4 pb-24 sm:px-6 rail:px-10">
          <Message
            title={t('join.over')}
            action={
              <ButtonLink href={session ? '/home' : '/sign-in'}>
                {t(session ? 'alreadyGo' : 'join.signIn')}
              </ButtonLink>
            }
          >
            {format.text(t('join.overAbout'))}
          </Message>
        </main>
      </>
    );
  }
  return (
    <AuthFrame
      path={`/join/${token}`}
      title={t('join.title', { name: nameOf(invite.person) })}
      about={t('join.about', { company: nameOf(invite.company) })}
      aside={
        <Steps
          title={t('next')}
          steps={[t('join.steps.pay'), t('join.steps.leave'), t('join.steps.private')]}
        />
      }
    >
      <JoinForm token={token} />
    </AuthFrame>
  );
}

export function AuthBones() {
  return (
    <div className="mx-auto max-w-lg px-4 pt-28 sm:px-6">
      <Bone className="mb-3 h-10 w-64" />
      <Bone className="mb-8 h-5 w-80" />
      <Card className="max-w-[27rem]">
        <BoneRows rows={4} />
      </Card>
    </div>
  );
}
