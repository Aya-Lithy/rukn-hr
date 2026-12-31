import { expect, openDemo, test } from './app';

test('a new company, an invited colleague, and the way back in', async ({ page, browser }) => {
  const mark = Date.now();
  await page.goto('/en/sign-up');
  await page.getByRole('button', { name: 'Create the company' }).click();
  await expect(page.getByLabel('Name of the company')).toBeFocused();

  await page.getByLabel('Name of the company').fill('Noor Bakery');
  await page.getByLabel('Your name').fill('Hala Said');
  await page.getByLabel('Your job').fill('Founder');
  await page.getByLabel('Email').fill(`hala${mark}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create the company' }).click();
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('fresh bread at six');
  await page.getByRole('button', { name: 'Create the company' }).click();
  await page.waitForURL('**/en/home');
  await expect(page.getByRole('heading', { name: 'Three steps to the first payroll' })).toBeVisible();

  await page.goto('/en/people/new');
  await page.getByLabel('National ID number').fill('٢٩٨٠٥١٤٠٢٠١٢٣٥');
  await expect(page.getByText('born on 14 May 1998 in Alexandria')).toBeVisible();
  await page.getByLabel('Name in English').fill('Tarek Amin');
  await page.getByLabel('Job in English').fill('Baker');
  await page.getByLabel('Basic salary').fill('9000');
  await page.getByRole('button', { name: 'Add Tarek Amin' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tarek Amin' })).toBeVisible();

  await page.goto('/en/settings?view=access');
  await page.getByRole('button', { name: 'Invite Tarek Amin' }).click();
  await page.getByRole('radio', { name: /Employee/ }).check({ force: true });
  await page.getByRole('button', { name: 'Make the link' }).click();
  const link = await page.getByLabel('Link', { exact: true }).inputValue();
  await expect(page.getByRole('link', { name: 'Send on WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/.*text=/,
  );

  const other = await browser.newContext();
  const colleague = await other.newPage();
  await colleague.goto(link);
  await expect(colleague.getByRole('heading', { name: /^Welcome, Tarek/ })).toBeVisible();
  await colleague.getByLabel('Email').fill(`tarek${mark}@example.com`);
  await colleague.getByLabel('Password', { exact: true }).fill('flour water salt');
  await colleague.getByRole('button', { name: 'Open my account' }).click();
  await colleague.waitForURL('**/en/home');
  await expect(colleague.getByRole('link', { name: 'Settings' })).toHaveCount(0);

  await colleague.goto(link);
  await expect(colleague.getByRole('heading', { name: 'This link does not work any more' })).toBeVisible();

  await other.clearCookies();
  await colleague.goto('/en/payslips');
  await colleague.waitForURL('**/en/sign-in?next=**');
  await colleague.getByLabel('Email').fill(`tarek${mark}@example.com`);
  await colleague.getByLabel('Password', { exact: true }).fill('not the password');
  await colleague.getByRole('button', { name: 'Sign in' }).click();
  await expect(colleague.getByText('The email or the password is not right.')).toBeVisible();
  await colleague.getByLabel('Password', { exact: true }).fill('flour water salt');
  await colleague.getByRole('button', { name: 'Sign in' }).click();
  await colleague.waitForURL('**/en/payslips');
  await other.close();
});

test('sign-in never leads to another site', async ({ page }) => {
  await openDemo(page);
  await page.goto('/en/sign-in?next=//example.com');
  await expect(page.getByText('You are signed in as Mona Hafez')).toBeVisible();
  await page.getByRole('link', { name: 'Go to the app' }).click();
  await page.waitForURL('**/en/home');
});

test('leaving the demo ends the session', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'You are Mona Hafez' }).click();
  await page.getByRole('menuitem', { name: 'Leave the demo' }).click();
  await expect(page.getByRole('heading', { name: 'HR that shows its working' })).toBeVisible();
  await page.goto('/en/payroll');
  await page.waitForURL('**/en/sign-in?next=**');
});
