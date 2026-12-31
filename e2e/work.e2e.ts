import { readFile } from 'node:fs/promises';
import { expect, openDemo, test } from './app';

test('a request is approved, taken back and declined', async ({ page }) => {
  await openDemo(page);
  await page.goto('/en/time-off');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('4 requests are waiting');
  await page.getByRole('link', { name: 'Requests', exact: true }).click();
  const approve = page.getByRole('button', { name: 'Approve the request of Salma Adel' });
  await approve.click();
  await expect(page.getByText('Approved: Salma Adel, 2 days.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('3 requests are waiting');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(approve).toBeVisible();

  await page.getByRole('button', { name: 'Decline the request of Salma Adel' }).click();
  await page.getByLabel(/A few words for Salma/).fill('We open the new branch that week.');
  await page.getByRole('button', { name: 'Decline', exact: true }).last().click();
  await expect(page.getByText('Declined: Salma Adel, 2 days.')).toBeVisible();
});

test('a balance changes, with a reason', async ({ page }) => {
  await openDemo(page);
  await page.goto('/en/time-off?view=balances');
  await page.getByRole('button', { name: 'Change the balance of Salma Adel' }).click();
  await page.getByLabel('Days to add').fill('2');
  await page.getByLabel(/^Why/).fill('Worked on a holiday');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Salma Adel now has .* left\.$/)).toBeVisible();
  await page.getByRole('button', { name: 'Change the balance of Salma Adel' }).click();
  await expect(page.getByLabel('Days to add')).toHaveValue('');
});

test('December: overtime, the sheet, and the approval that is final', async ({ page }) => {
  await openDemo(page);
  await page.goto('/en/payroll/2026-12');
  await page.getByRole('link', { name: 'Salma Adel' }).click();
  await page.getByRole('button', { name: 'Add to this month' }).click();
  await page.getByLabel('Overtime hours by night').fill('6');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Salma Adel now gets .* for December\.$/)).toBeVisible();
  await expect(page.getByText('Overtime by night').first()).toBeVisible();

  await page.goto('/en/payroll/2026-12');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download sheet' }).click(),
  ]);
  const sheet = await readFile(await download.path(), 'utf8');
  expect(sheet.trim().split('\n').length).toBeGreaterThan(28);
  expect(sheet).toContain('Salma Adel');

  await page.getByRole('button', { name: 'Approve December' }).click();
  await page.getByRole('button', { name: 'Approve and close December' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'December 2026 is approved' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve December' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Salma Adel' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Salma Adel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to this month' })).toHaveCount(0);
});

test('a holiday is added, removed and brought back', async ({ page }) => {
  await openDemo(page);
  await page.goto('/en/settings?view=holidays');
  await page.getByRole('button', { name: 'Add a day off' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name in English').fill('Company picnic');
  await dialog.getByLabel('Day', { exact: true }).fill('14');
  await dialog.getByLabel('Month').selectOption({ label: 'January' });
  await dialog.getByLabel('Year').fill('2027');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(/^Company picnic is a day off now/)).toBeVisible();
  await page.getByRole('button', { name: 'More about Company picnic' }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(page.getByText(/^Company picnic is a normal day now/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(page.getByRole('button', { name: 'More about Company picnic' })).toBeVisible();
});

test('access changes, and ends', async ({ page }) => {
  await openDemo(page);
  await page.goto('/en/settings?view=access');
  await page.getByRole('button', { name: 'Access of Salma Adel' }).click();
  await page.getByRole('menuitemradio', { name: /^Manager/ }).click();
  await expect(page.getByText('Salma Adel now has this access: Manager.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Access of Salma Adel' }).click();
  await page.getByRole('menuitem', { name: 'Take the access away' }).click();
  await page.getByRole('button', { name: 'Take it away' }).click();
  await expect(page.getByText('Salma Adel can no longer sign in.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 people can sign in');
});

test('an employee asks for leave and sees only what is theirs', async ({ page }) => {
  await openDemo(page, 'Employee');
  await expect(page.getByRole('link', { name: 'Payroll', exact: true })).toHaveCount(0);
  await page.goto('/en/time-off/new');
  await page.getByRole('button', { name: /^Sunday 17 January/ }).click();
  await page.getByRole('button', { name: 'Ask for 1 day' }).click();
  await expect(page.getByText('Asked for 1 day. You will see the answer here.')).toBeVisible();

  const answer = await page.request.get('/api/payroll/en/2026-12');
  expect(answer.status()).toBe(404);
  await page.goto('/en/people');
  await expect(page.getByRole('columnheader', { name: 'Monthly pay' })).toHaveCount(0);
});

test('search, language, colours and digits', async ({ page }) => {
  await openDemo(page);
  await page.keyboard.press('Control+k');
  await expect(page.getByPlaceholder('A name, a job or a page')).toBeFocused();
  await page.keyboard.type('nour');
  await expect(page.getByRole('option', { name: /^Nour Samir/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Nour Samir' })).toBeVisible();

  await page.getByRole('button', { name: /^Your account/ }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Escape');
  await page.goto('/ar/payroll/2026-12');
  await expect(page.getByRole('row', { name: /سلمى عادل/ })).toContainText('٨٬٤٤٤٫٨٠');
  await page.getByRole('button', { name: /^حسابك/ }).click();
  await page.getByRole('menuitemradio', { name: '123', exact: true }).click();
  await expect(page.getByRole('row', { name: /سلمى عادل/ })).toContainText('8,444.80');
});
