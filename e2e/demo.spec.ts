import { expect, test } from '@playwright/test';

test('demo: slider, key isolation, text and reset all', async ({ page }) => {
  await page.goto('/');
  const readout = page.locator('#readout');
  const lastKey = page.locator('#lastkey');

  const speed = page.locator('[data-control=number] input[type=range]').first();
  await speed.focus();
  for (let i = 0; i < 10; i++) await speed.press('ArrowRight');
  await expect(readout).toContainText('"speed":1.5');

  await expect(lastKey).toHaveText('none');

  const label = page.locator('[data-control=text] input');
  await label.click();
  await label.press('End');
  await label.pressSequentially('wasd');
  await expect(lastKey).toHaveText('none');
  await expect(readout).toContainText('"label":"vippawasd"');

  await page.getByRole('button', { name: 'Reset all' }).click();
  await expect(readout).toContainText('"speed":1,');
  await expect(readout).toContainText('"label":"vippa"');
});
