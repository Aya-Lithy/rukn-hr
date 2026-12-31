import { AxeBuilder } from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

type Role = 'HR' | 'Manager' | 'Employee';

/** Every test also fails when the page logs an error, even if everything looks right. */
export const test = base.extend<{ quiet: void }>({
  quiet: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Opens a new demo company, and looks at it through the eyes of one of its people. */
export async function openDemo(page: Page, role: Role = 'HR'): Promise<void> {
  await page.goto('/en');
  await page.getByRole('button', { name: 'Open a demo company' }).first().click();
  await page.waitForURL('**/en/home');
  if (role === 'HR') return;
  await page.getByRole('button', { name: 'You are Mona Hafez' }).click();
  await page.getByRole('menuitemradio', { name: new RegExp(`, ${role}`) }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^You are .*, ${role}`) })).toBeVisible();
}

/** The accessibility rules that a machine can check. WCAG 2.2, level AA. */
export async function expectAccessible(page: Page): Promise<void> {
  // Half-faded text has no contrast yet.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((one) => one.effect?.getTiming().iterations !== Infinity)
        .map((one) => one.finished.catch(() => {})),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

/** Nothing may stick out at the side. That is the most common way for a page to break on a phone or in Arabic. */
export async function expectNoSideScroll(page: Page): Promise<void> {
  const tooWide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(tooWide).toBeLessThanOrEqual(0);
}
