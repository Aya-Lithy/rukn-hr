import { beforeAll, describe, expect, it } from 'vitest';
import { hashPassword, isRightPassword } from './password';

describe('a password', () => {
  let stored: string;
  beforeAll(async () => {
    stored = await hashPassword('correct horse');
  });

  it('is never kept, and never looks the same twice', async () => {
    expect(stored).not.toContain('correct');
    expect(stored).not.toBe(await hashPassword('correct horse'));
  });

  it('matches only itself', async () => {
    expect(await isRightPassword('correct horse', stored)).toBe(true);
    expect(await isRightPassword('correct horsf', stored)).toBe(false);
  });

  it('never matches an account that does not exist', async () => {
    expect(await isRightPassword('correct horse', null)).toBe(false);
  });

  it('can be typed on another keyboard', async () => {
    // "é" as one character, and as "e" with a mark on top.
    expect(await isRightPassword('cafe\u0301', await hashPassword('caf\u00e9'))).toBe(true);
  });
});
