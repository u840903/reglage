// Takes the README screenshot: the flow-field example with its panel open, at 2x.
// Run with `pnpm screenshot`; CI runs it after visual changes land on main.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const OUT = 'docs/screenshot.jpg';

const server = await createServer({
  configFile: 'examples/vite.config.ts',
  logLevel: 'error',
  server: { port: 0 },
});
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error('screenshot: the examples server has no URL');

// SwiftShader gives WebGL on machines without a GPU, such as CI runners.
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  });
  await page.goto(new URL('flow-field/', url).href);
  await page.locator('[data-vippa]').waitFor();
  // Only Presets starts open; open two more sections so the picture shows sliders too.
  for (const name of ['General', 'Field']) {
    await page.locator('summary', { hasText: name }).first().click();
  }
  // Let the particles draw trails for a few seconds, so the picture isn't empty.
  await page.waitForTimeout(4000);
  await page.screenshot({ path: OUT, type: 'jpeg', quality: 85 });
  console.log(`screenshot: wrote ${OUT}`);
} finally {
  await browser.close();
  await server.close();
}
