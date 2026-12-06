import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  await page.route('https://**/*', (r) => r.abort());
});
for (const width of [1440, 390])
  test(`My Parking at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1060 });
    await page.goto('/green-valley/parking');
    await expect(page.getByRole('heading', { name: 'My Parking', level: 1 })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(3);
    await expect(page.getByRole('img', { name: 'Top view car', exact: true })).toBeVisible();
    await expect(
      page.getByRole('img', { name: 'Top view two wheeler', exact: true }),
    ).toBeVisible();
    const slot = page.getByRole('article', { name: 'Parking slot C-015' });
    await expect(slot.getByText('Assigned', { exact: true })).toBeVisible();
    await expect(slot.getByText('Not associated')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: `/private/tmp/p4c-my-parking-${width}.png`,
      fullPage: width === 1440,
    });
    if (width === 390) {
      await page.getByRole('article', { name: 'Parking slot C-012' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: '/private/tmp/p4c-my-parking-mobile-card.png' });
    }
    await page.getByRole('link', { name: 'Manage My Vehicles' }).click();
    await expect(page).toHaveURL('/green-valley/vehicles');
    await expect(page.getByRole('heading', { name: 'Vehicles', level: 1 })).toBeVisible();
  });
test('empty, error and loading states stay in the resident shell', async ({ page }) => {
  for (const state of ['empty', 'error', 'loading']) {
    await page.goto('/green-valley/parking?state=' + state);
    await expect(page.getByTestId('app-shell')).toBeVisible();
    if (state === 'empty')
      await expect(
        page.getByText(
          'No parking slots assigned to your flat yet. Please contact your Community Admin for assistance.',
        ),
      ).toBeVisible();
    if (state === 'error')
      await expect(page.getByRole('button', { name: 'Retry parking' })).toBeVisible();
    if (state === 'loading')
      await expect(page.getByRole('status', { name: 'Loading information' })).toBeVisible();
  }
});
