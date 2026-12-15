import { Page, expect, test } from '@playwright/test';
import { PNG } from './png';
import { PASSWORD, USERS } from './seed';

/**
 * Feature 02 + revision 1: default avatars by gender; take a photo with the (fake) camera or choose one from
 * the gallery, adjust it in the round frame, save; browser checks before upload; remove.
 */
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

  await page.getByTestId('photo-button').click();
  await expect(page.getByTestId('photo-take')).toBeVisible();
  await expect(page.getByTestId('photo-choose')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('photo-input').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG(800, 600) });

  // Adjust photo: zoom in with the keyboard, move, then save.
  const stage = page.getByTestId('photo-stage');
  await expect(stage).toBeVisible();
  await stage.focus();
  await page.keyboard.press('+');
  await page.keyboard.press('ArrowLeft');
  await page.getByTestId('photo-save').click();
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

  // Too small (V3): refused in the browser, the editor never opens.
  await page.getByTestId('photo-input').setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: PNG(300, 300) });
  await expect(page.locator('.mat-mdc-snack-bar-label').first()).toContainText('320');
  await expect(page.getByTestId('photo-stage')).toHaveCount(0);

  // Cancel in the editor uploads nothing.
  await page.getByTestId('photo-input').setInputFiles({ name: 'ok.png', mimeType: 'image/png', buffer: PNG(400, 400) });
  await page.getByTestId('photo-cancel').click();
  await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'default');
});

test('take photo with the camera, adjust it and save', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await signIn(page, USERS.photoM.email);
  await page.goto('/profile');
  await page.getByTestId('photo-button').click();
  await page.getByTestId('photo-take').click();

  await expect(page.getByTestId('camera-capture')).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId('camera-capture').click();
  await expect(page.getByTestId('camera-shot')).toBeVisible();
  await page.getByTestId('camera-retake').click();
  await expect(page.getByTestId('camera-capture')).toBeEnabled();
  await page.getByTestId('camera-capture').click();
  await page.getByTestId('camera-use').click();

  await expect(page.getByTestId('photo-stage')).toBeVisible();
  await page.getByTestId('photo-rotate').click();
  await page.getByTestId('photo-save').click();
  await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'photo');

  // Clean up so other runs start from the default picture.
  await page.getByTestId('photo-button').click();
  await page.getByTestId('photo-remove').click();
  await page.locator('mat-dialog-container button.danger').click();
  await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'default');
});

test('a user without gender keeps the initial', async ({ page }) => {
  await signIn(page, USERS.manager.email);
  await expect(topAvatar(page)).toHaveAttribute('data-avatar', 'initial');
});
