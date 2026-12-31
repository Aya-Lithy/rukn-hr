import { expect, test } from './app';

test('a number explains itself, by mouse and by keyboard', async ({ page }) => {
  await page.goto('/en');
  const note = page.getByRole('group', { name: 'The working behind Social insurance' });
  await expect(note).toContainText('× 11%');

  const tax = page.getByRole('button', { name: /714\.80/ });
  await tax.click();
  await expect(page.getByRole('group', { name: 'The working behind Salary tax' })).toBeVisible();
  await expect(note).toBeHidden();

  await page.keyboard.press('ArrowUp');
  await expect(note).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(note).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(note).toBeHidden();
  await expect(page.getByRole('button', { name: /1,122\.00/ })).toBeFocused();
});

test('the pay counter knows both years', async ({ page }) => {
  await page.goto('/en');
  const pay = page.getByLabel('Monthly pay before deductions');
  await pay.fill('٧٥٠٠');
  await expect(page.getByText('The new minimum wage is 8,500')).toBeVisible();
  await pay.fill('5000');
  await expect(page.getByText('The law does not allow less than 7,000.')).toBeVisible();
  await pay.fill('20000');
  await expect(page.getByRole('row', { name: /Social insurance/ })).toContainText('−2,219.50');
  await page.getByRole('slider').fill('850000');
  await expect(pay).toHaveValue('8,500');
});

test('the calendar counts only the days that cost leave', async ({ page }) => {
  await page.goto('/en');
  await expect(page.getByRole('heading', { name: '1 day of leave, 6 days away' })).toBeVisible();
  await page.getByRole('button', { name: /^Sunday 7 March/ }).click();
  await page.getByRole('button', { name: /^Thursday 11 March/ }).click();
  await expect(page.getByRole('heading', { name: '2 days of leave, 9 days away' })).toBeVisible();
  await page.getByRole('button', { name: 'Find the best break' }).click();
  await expect(page.getByRole('heading', { name: '1 day of leave, 6 days away' })).toBeVisible();
});

test('the same page in the other language', async ({ page }) => {
  await page.goto('/en');
  await page.getByRole('link', { name: 'العربية' }).click();
  await page.waitForURL('**/ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('كل رقم، ومعه سببه');
});
