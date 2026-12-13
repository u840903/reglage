import { expect, test } from '@playwright/test';

type Demo = { particles: number; paused: boolean; credit: string; seed: number };
const demo = (page: import('@playwright/test').Page): Promise<Demo> =>
  page.evaluate(() => (window as unknown as { demo: Demo }).demo);

test('demo: slider, key isolation, text and reset all', async ({ page }) => {
  await page.goto('/');

  const particles = page.locator('[data-control=number] input[type=range]').first();
  await particles.focus();
  for (let i = 0; i < 10; i++) await particles.press('ArrowRight');
  await expect.poll(async () => (await demo(page)).particles).toBe(70);

  // Space and R are the demo's own shortcuts; typing them in the panel must not reach the page.
  const seed = (await demo(page)).seed;
  const search = page.locator('.rg-search input');
  await search.click();
  await search.pressSequentially(' r b');
  expect((await demo(page)).paused).toBe(false);
  expect((await demo(page)).seed).toBe(seed);
  await search.fill('');

  await page.getByText('Caption', { exact: true }).click();
  const credit = page.locator('[data-control=text] textarea');
  await credit.click();
  await credit.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1e9, 1e9));
  await credit.pressSequentially('!');
  await expect
    .poll(async () => (await demo(page)).credit)
    .toBe("Creator: Jan K. Griffioen-Järfalk\nAfter Tyler Hobbs's Flow Fields!");

  await page.getByRole('button', { name: 'Reset all' }).click();
  await expect.poll(async () => (await demo(page)).particles).toBe(60);
  await expect
    .poll(async () => (await demo(page)).credit)
    .toBe("Creator: Jan K. Griffioen-Järfalk\nAfter Tyler Hobbs's Flow Fields");

  // Outside the panel, Space pauses.
  await page.locator('#stage').click();
  await page.keyboard.press(' ');
  expect((await demo(page)).paused).toBe(true);
});
