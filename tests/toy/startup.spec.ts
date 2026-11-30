import { expect, test } from '@playwright/test';

const entry = '/toy/sofaraway/index.html';
const bootShell = '#toy-boot';
const message = '#toy-boot-message';
const retry = '#toy-boot-retry';
const start = '[data-act=start]';
const diagnostics = /BOOT-\d{2}|\bSDK\b|Resource load failed|Game module load failed|webglUnavailable/;

test('the HTML offers player-friendly recovery with JavaScript disabled', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto(entry);
    await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-01');
    await expect(page.getByText('当前环境无法启动航道。', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '重新加载' })).toBeVisible();
    await expect(page.locator(bootShell)).not.toContainText(diagnostics);
    await expect(page.locator('canvas')).toHaveCount(0);
  } finally {
    await page.close();
  }
});

test('a blocked module entry keeps BOOT-02 private and honors saved English before reload', async ({ page }) => {
  const main = /\/assets\/index-[\w-]+\.js$/;
  await page.addInitScript(() => localStorage.setItem('sofaraway.bilibili.sofaraway.locale', 'en'));
  await page.route(main, route => route.abort());
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-error', 'BOOT-02');
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-detail', /Resource load failed/);
  await expect(page.locator(message)).toHaveText('Unable to start the game.');
  await expect(page.locator(bootShell)).toHaveAttribute('lang', 'en');
  await expect(page.locator(bootShell)).not.toContainText(diagnostics);
  await page.unroute(main);
  await page.getByRole('link', { name: 'Reload game' }).click();
  await expect(page.locator(start)).toBeEnabled();
  await expect(page.locator(bootShell)).toHaveCount(0);
});

test('a pending game chunk shows branded loading and a failure records BOOT-03 privately', async ({ page }) => {
  let releaseChunk!: () => void;
  const pendingChunk = new Promise<void>(resolve => { releaseChunk = resolve; });
  await page.route(/\/assets\/GameRuntime\.client-[\w-]+\.js$/, async route => {
    await pendingChunk;
    await route.abort();
  });
  await page.goto(entry, { waitUntil: 'commit' });
  try {
    await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-02');
    await expect(page.locator(bootShell)).toBeVisible();
    await expect(page.locator(bootShell)).toContainText(/SoFarAway/i);
    await expect(page.locator(message)).toHaveText('正在进入航道…');
    await expect(page.locator('.toy-boot-gate i').last()).toHaveCSS('animation-name', 'none');
    await expect(page.locator(retry)).toBeHidden();
    await expect(page.locator(bootShell)).not.toContainText(diagnostics);
  } finally {
    releaseChunk();
  }
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-error', 'BOOT-03');
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-detail', /Game module load failed|Resource load failed/);
  await expect(page.locator(message)).toHaveText('暂时无法进入航道。');
  await expect(page.locator(retry)).toBeVisible();
  await expect(page.locator(bootShell)).not.toContainText(diagnostics);
});

test('WebGL initialization failure records BOOT-05 privately after React mounts', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      if (type === 'webgl2') return null;
      return original.call(this, type, options);
    } as typeof original;
  });
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-04');
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-error', 'BOOT-05');
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-detail', 'webglUnavailable');
  await expect(page.locator(retry)).toBeVisible();
  await expect(page.locator(bootShell)).not.toContainText(diagnostics);
});

test('the nested release records all boot stages in order and removes the boot UI', async ({ page }) => {
  await page.goto(entry);
  await expect(page.locator(start)).toBeEnabled();
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await expect(page.locator('html')).not.toHaveAttribute('data-toy-boot-error');
  await expect(page.locator('html')).not.toHaveAttribute('data-toy-boot-detail');
  await expect(page.locator(bootShell)).toHaveCount(0);
  const stages = await page.evaluate(() => performance.getEntriesByType('mark')
    .filter(item => item.name.startsWith('sofaraway:BOOT-'))
    .map(item => item.name.slice('sofaraway:'.length)));
  expect(stages).toEqual(['BOOT-01', 'BOOT-02', 'BOOT-03', 'BOOT-04', 'BOOT-05', 'BOOT-06']);
});
