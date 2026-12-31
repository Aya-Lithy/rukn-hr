import { describe, expect, it } from 'vitest';
import { isAppPath, looksLikeEmail } from './rules';

describe('where sign-in may lead', () => {
  it.each([
    '/home',
    '/payroll/2027-01',
    '/time-off?view=requests',
    '/people/7d9f3c1e-0000-4000-8000-000000000000',
  ])('is %s', (path) => {
    expect(isAppPath(path)).toBe(true);
  });

  it.each([
    'https://example.com',
    '//example.com',
    '/\\example.com',
    '/homes',
    '/home/../../example.com:80@x',
    '/home\n//example.com',
    '/sign-in',
    '',
    null,
    ['/home'],
  ])('is never %j', (path) => {
    expect(isAppPath(path)).toBe(false);
  });
});

describe('an email address', () => {
  it.each(['mona@example.com', ' mona.h+work@mail.example.co '])('can be %j', (text) => {
    expect(looksLikeEmail(text)).toBe(true);
  });
  it.each(['', 'mona', 'mona@', 'mona@example', 'mona hafez@example.com', '@example.com'])(
    'is not %j',
    (text) => {
      expect(looksLikeEmail(text)).toBe(false);
    },
  );
});
