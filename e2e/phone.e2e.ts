import { expect, expectAccessible, expectNoSideScroll, openDemo, test } from './app';

test('every page fits a phone, in Arabic too', async ({ page }) => {
  test.slow();
  await openDemo(page);
  for (const path of [
    '',
    '/sign-up',
    '/home',
    '/people',
    '/people/new',
    '/time-off',
    '/time-off/new',
    '/payroll/2027-01',
    '/deadlines',
    '/history',
    '/settings?view=access',
  ]) {
    for (const locale of ['en', 'ar']) {
      await test.step(`${locale}${path}`, async () => {
        await page.goto(`/${locale}${path}`);
        await expect(page.locator('main h1:visible')).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectNoSideScroll(page);
      });
    }
  }
});

test('the working comes up in a sheet', async ({ page }) => {
  await page.goto('/en');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /1,122\.00/ }).tap();
  await expect(page.getByRole('dialog', { name: 'Social insurance' })).toContainText('× 11%');
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the pages that do not fit in the bar are under More', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'More', exact: true }).tap();
  await expectAccessible(page);
  await page.getByRole('dialog').getByRole('link', { name: 'Deadlines' }).tap();
  await page.waitForURL('**/en/deadlines');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
