import { expect, test } from '@playwright/test';

const entry = '/toy/sofaraway/index.html';
const stage = '#toy-boot-code';
const message = '#toy-boot-detail';
const bootShell = '#toy-boot';
const start = '[data-act=start]';

test('the HTML reports BOOT-01 and offers a reload with JavaScript disabled', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto(entry);
    await expect(page.locator(stage)).toHaveText('BOOT-01');
    await expect(page.getByRole('link', { name: '重新加载' })).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
  } finally {
    await page.close();
  }
});

test('a blocked module entry reports BOOT-02 and the reload action can recover', async ({ page }) => {
  const main = /\/assets\/index-[\w-]+\.js$/;
  await page.route(main, route => route.abort());
  await page.goto(entry);
  await expect(page.locator(stage)).toHaveText('BOOT-02');
  await expect(page.locator(message)).toContainText('Resource load failed');
  await page.unroute(main);
  await page.getByRole('link', { name: '重新加载' }).click();
  await expect(page.locator(start)).toBeEnabled();
  await expect(page.locator(bootShell)).toHaveCount(0);
});

test('a blocked game chunk reports BOOT-03 after the entry runs', async ({ page }) => {
  await page.route(/\/assets\/GameRuntime\.client-[\w-]+\.js$/, route => route.abort());
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-02');
  await expect(page.locator(stage)).toHaveText('BOOT-03');
  await expect(page.locator(message)).toContainText(/Game module load failed|Resource load failed/);
});

test('WebGL initialization failure reports BOOT-05 after React mounts', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      if (type === 'webgl2') return null;
      return original.call(this, type, options);
    } as typeof original;
  });
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-04');
  await expect(page.locator(stage)).toHaveText('BOOT-05');
  await expect(page.locator(message)).toContainText('webglUnavailable');
});

test('the nested release records all boot stages in order and removes the boot UI', async ({ page }) => {
  await page.goto(entry);
  await expect(page.locator(start)).toBeEnabled();
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await expect(page.locator(bootShell)).toHaveCount(0);
  const stages = await page.evaluate(() => performance.getEntriesByType('mark')
    .filter(item => item.name.startsWith('sofaraway:BOOT-'))
    .map(item => item.name.slice('sofaraway:'.length)));
  expect(stages).toEqual(['BOOT-01', 'BOOT-02', 'BOOT-03', 'BOOT-04', 'BOOT-05', 'BOOT-06']);
});
