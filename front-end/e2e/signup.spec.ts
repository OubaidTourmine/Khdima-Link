import { expect, test } from '@playwright/test';

for (const role of ['CANDIDATE', 'RECRUITER']) {
  for (const status of [201, 409, 500]) {
    test(`${role} signup with HTTP ${status}`, async ({ page }) => {
      await page.route('**/auth/refresh', route => route.fulfill({ status: 401 }));
      await page.route('**/auth/register', route => route.fulfill({ status, json: {} }));
      await page.goto('/sign-up?role=' + role);
      await page.locator('[name="firstName"]').fill('Test');
      await page.locator('[name="lastName"]').fill('User');
      await page.locator('[name="email"]').fill('signup@example.test');
      await page.locator('[name="password"]').fill('ExamplePass123!');
      await page.locator('[name="confirmPassword"]').fill('ExamplePass123!');
      await page.locator('[name="terms"]').check();

      const request = page.waitForRequest('**/auth/register');
      await page.getByRole('button', { name: /Create account/i }).click();
      expect((await request).postDataJSON().role).toBe(role);

      if (status === 201) {
        await expect(page).toHaveURL('/sign-in');
      } else {
        await expect(page.getByRole('alert')).toContainText(
          status === 409 ? 'already has an account' : 'Could not create your account',
        );
        await expect(page).toHaveURL('/sign-up?role=' + role);
      }
    });
  }
}
