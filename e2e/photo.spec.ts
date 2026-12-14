import { Page, expect, test } from '@playwright/test';
import { PNG } from './png';
import { PASSWORD, USERS } from './seed';

/** Feature 02: default avatars by gender, upload and remove a profile picture in My account. */
async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
}

const topAvatar = (page: Page) => page.getByTestId('user-menu').locator('lawms-avatar');

test('default avatar follows gender, and my picture replaces it everywhere until removed', async ({ page }) => {
  await signIn(page, USERS.photoF.email);
  await expect(topAvatar(page)).toHaveAttribute('data-avatar', 'default');
  await expect(topAvatar(page).locator('img')).toHaveAttribute('src', 'avatars/female.svg');

  await page.goto('/profile');
  const avatar = page.getByTestId('profile-avatar');
  await expect(avatar).toHaveAttribute('data-avatar', 'default');

  await page.getByTestId('photo-input').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG(320, 240) });
  await expect(avatar).toHaveAttribute('data-avatar', 'photo');
  await expect(avatar.locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(topAvatar(page)).toHaveAttribute('data-avatar', 'photo');

  // A reload gets the version from the API and loads the picture again.
  await page.reload();
  await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'photo');

  await page.getByTestId('photo-button').click();
  await page.getByTestId('photo-remove').click();
  await page.locator('mat-dialog-container button.danger').click();
  await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'default');
  await expect(topAvatar(page)).toHaveAttribute('data-avatar', 'default');
});

test('a GIF is refused before upload', async ({ page }) => {
  await signIn(page, USERS.photoM.email);
  await page.goto('/profile');
  await expect(page.getByTestId('profile-avatar').locator('img')).toHaveAttribute('src', 'avatars/male.svg');
  await page.getByTestId('photo-input').setInputFiles({ name: 'x.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await expect(page.locator('.mat-mdc-snack-bar-label').first()).toContainText('JPG');
  await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'default');
});

test('a user without gender keeps the initial', async ({ page }) => {
  await signIn(page, USERS.manager.email);
  await expect(topAvatar(page)).toHaveAttribute('data-avatar', 'initial');
});
