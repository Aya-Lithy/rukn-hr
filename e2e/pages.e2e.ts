import { expect, expectAccessible, expectNoSideScroll, openDemo, test } from './app';

const open = ['', '/sign-in', '/sign-up', '/join/nothing'];
const app = [
  '/home',
  '/people',
  '/people/new',
  '/time-off',
  '/time-off?view=requests',
  '/time-off?view=balances',
  '/time-off/new',
  '/payroll',
  '/payroll/2026-12',
  '/payroll/2027-01',
  '/deadlines',
  '/history',
  '/settings',
  '/settings?view=holidays',
  '/settings?view=access',
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const locale of ['en', 'ar']) {
      test(`pages before the sign-in, ${locale}`, async ({ page }) => {
        for (const path of open) {
          await test.step(path || '/', async () => {
            await page.goto(`/${locale}${path}`);
            await expect(page.locator('h1')).toBeVisible();
            await expectAccessible(page);
            await expectNoSideScroll(page);
          });
        }
      });

      for (const [part, paths] of [app.slice(0, 8), app.slice(8)].entries()) {
        test(`pages of the app, ${locale}, part ${part + 1}`, async ({ page }) => {
          test.slow();
          await openDemo(page);
          for (const path of paths) {
            await test.step(path, async () => {
              await page.goto(`/${locale}${path}`);
              await expect(page.locator('main h1:visible')).toBeVisible();
              await page.waitForLoadState('networkidle');
              await expectAccessible(page);
              await expectNoSideScroll(page);
            });
          }
        });
      }
    }
  });
}

// The browser itself logs a 404 as an error, so this test uses a page of its own, without the check on the console.
test('an address that does not exist gets our own page', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const answer = await page.goto('/ar/nothing');
  expect(answer?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'لا يوجد شيء هنا' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'إلى البداية' }).click();
  await page.waitForURL('**/ar');
  await context.close();
});
