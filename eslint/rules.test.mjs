import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import plugin from './rules.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const at = (filename, code) => ({ filename, code });
const wrong = (filename, code, messageId) => ({ filename, code, errors: [{ messageId }] });

tester.run('layers', plugin.rules.layers, {
  valid: [
    at('src/domain/leave/balance.ts', `import { addDays } from '../date';`),
    at('src/domain/date.test.ts', `import { it } from 'vitest';`),
    at('src/i18n/request.ts', `const text = import('@messages/ar');`),
    at(
      'src/ui/field.tsx',
      `import { readMoney } from '@/domain/money'; import { useFormat } from '@/i18n/client';`,
    ),
    at(
      'src/server/act.ts',
      `import { can } from '@/domain/access/can'; import { redirect } from '@/i18n/navigation';`,
    ),
    at('src/features/home/card.tsx', `'use client'; import type { Home } from '@/server/home/queries';`),
    at(
      'src/features/home/hr-home.tsx',
      `import 'server-only'; import { getHome } from '@/server/home/queries';`,
    ),
    at('src/features/home/actions.ts', `'use server'; import { act } from '@/server/act';`),
    at('src/app/[locale]/page.tsx', `import { getHome } from '@/server/home/queries';`),
    at('src/proxy.ts', `import { SESSION_COOKIE } from './server/auth/cookie';`),
    // A package whose name starts like a framework.
    at('src/domain/x.ts', `import x from 'nextafter';`),
  ],
  invalid: [
    wrong('src/domain/x.ts', `import { useState } from 'react';`, 'framework'),
    wrong('src/domain/x.ts', `import { redirect } from 'next/navigation';`, 'framework'),
    wrong('src/domain/x.ts', `import { readFileSync } from 'node:fs';`, 'framework'),
    wrong('src/domain/x.ts', `import { useFormat } from '@/i18n/client';`, 'layer'),
    wrong('src/domain/x.ts', `import { proxy } from '../proxy';`, 'layer'),
    wrong('src/domain/x.ts', `import type { Db } from '../server/db/client';`, 'layer'),
    wrong('src/domain/x.ts', `export * from '@/features/use-act';`, 'layer'),
    wrong('src/domain/x.ts', `type Db = import('@/server/db/client').Database;`, 'layer'),
    wrong('src/ui/x.tsx', `import type { Answer } from '@/server/act';`, 'layer'),
    wrong('src/ui/x.tsx', `import { useAct } from '../features/use-act';`, 'layer'),
    wrong('src/i18n/x.ts', `import { cx } from '@/ui/cx';`, 'layer'),
    wrong('src/server/x.ts', `import { Button } from '@/ui/button';`, 'layer'),
    wrong('src/features/home/x.tsx', `import Page from '@/app/[locale]/page';`, 'layer'),
    wrong('src/features/home/x.tsx', `import { getHome } from '@/server/home/queries';`, 'serverValue'),
    wrong(
      'src/features/home/x.tsx',
      `'use client'; import { getHome } from '../../server/home/queries';`,
      'serverValue',
    ),
    // TypeScript keeps this import, so the browser would load the file.
    wrong('src/features/home/x.tsx', `import { type Home } from '@/server/home/queries';`, 'serverValue'),
    wrong('src/features/home/x.tsx', `const home = import('@/server/home/queries');`, 'serverValue'),
    wrong(
      'src/app/[locale]/error.tsx',
      `'use client'; import { today } from '@/server/clock';`,
      'serverValue',
    ),
  ],
});

const system = `import { asSystem } from '@/server/db/scope';`;
tester.run('system-access', plugin.rules['system-access'], {
  valid: [
    at('src/server/auth/access.ts', `import { asSystem, type Scope } from '../db/scope';`),
    at('src/server/demo/start.ts', system),
    at('src/app/api/health/route.ts', system),
    at('src/server/leave/queries.ts', `import { inCompany, type Scope } from '../db/scope';`),
    at('src/features/home/x.tsx', `import type { Scope } from '@/server/db/scope';`),
    at('src/server/leave/x.ts', `import type * as scope from '../db/scope';`),
  ],
  invalid: [
    wrong('src/server/leave/queries.ts', `import { asSystem } from '../db/scope';`, 'system'),
    wrong('src/server/db/other.ts', `import { asSystem as all } from './scope';`, 'system'),
    wrong('src/server/leave/queries.ts', `import * as scope from '../db/scope';`, 'system'),
    wrong('src/server/leave/queries.ts', `export { asSystem } from '../db/scope';`, 'system'),
    wrong('src/server/leave/queries.ts', `export * from '../db/scope';`, 'system'),
    wrong('src/server/leave/queries.ts', `const scope = import('../db/scope');`, 'system'),
    wrong('src/app/api/other/route.ts', system, 'system'),
  ],
});

const options = [{ breakpoints: ['sm', 'rail', 'margin', 'wide'] }];
const classes = (text) => ({ code: `const a = <p className="${text}" />;`, options });
const badClasses = (text, messageId) => ({ ...classes(text), errors: [{ messageId }] });
tester.run('class-names', plugin.rules['class-names'], {
  valid: [
    classes(
      'ms-2 me-auto ps-4 pe-[3px] start-0 end-3 text-start border-s border-e-2 rounded-s-card inset-x-0 mx-2',
    ),
    classes('sm:p-2 max-rail:hidden min-margin:flex print:hidden min-[40rem]:p-1 [&:hover]:p-1 @md:p-1'),
    // The same side for both languages, said twice.
    classes('ltr:left-0 rtl:right-0 rail:ltr:translate-x-2'),
    classes('max-w-md max-w-xl translate-x-0 border-line rounded-card'),
    // Words that only look like classes.
    { code: `t('left'); const text = 'read from right-to-left: a left-handed mr. Right';`, options },
    { code: 'const b = `${side}-left-1`;', options },
  ],
  invalid: [
    ...[
      'ml-2',
      '-mr-px',
      'pl-[3px]',
      'pr-(--gap)',
      'left-0',
      'right-1/2',
      'scroll-ml-4',
      'text-left',
      'text-right',
    ],
    ...[
      'border-l',
      'border-r-2',
      'border-l-line',
      'rounded-l',
      'rounded-r-card',
      'rounded-tl-card',
      'float-right',
    ],
    ...['!ml-2', 'ml-2!', 'text-left!', 'rail:hover:ml-auto', '[&:hover]:ml-2', 'group-data-[a=b]:left-3'],
  ]
    .map((one) => badClasses(one, 'physical'))
    .concat(
      [
        '-translate-x-1/2',
        'origin-left',
        'origin-top-right',
        'bg-linear-to-r',
        'bg-gradient-to-bl',
        'object-left',
      ].map((one) => badClasses(one, 'oneWay')),
      [
        'md:p-2',
        'lg:hover:flex',
        'xl:p-1',
        '2xl:p-1',
        'max-md:hidden',
        'min-lg:flex',
        'max-tablet:hidden',
      ].map((one) => badClasses(one, 'breakpoint')),
      [
        { code: "const looks = { quiet: 'p-2 ml-2' };", options, errors: [{ messageId: 'physical' }] },
        { code: 'const c = `p-2 ml-${n} flex`;', options, errors: [{ messageId: 'physical' }] },
        { code: 'const c = `translate-x-${n}`;', options, errors: [{ messageId: 'oneWay' }] },
        { code: 'const c = `${a} text-left ${b}`;', options, errors: [{ messageId: 'physical' }] },
        { code: "cx('p-2', on && 'md:flex');", options, errors: [{ messageId: 'breakpoint' }] },
      ],
    ),
});
