import { expect, test } from '@playwright/test';

const entry = '/toy/sofaraway/index.html';
const bootShell = '#toy-boot';
const message = '#toy-boot-message';
const retry = '#toy-boot-retry';
const start = '[data-act=start]';
const diagnostics = /BOOT-\d{2}|\bSDK\b|Resource load failed|Game module load failed|webglUnavailable|React player failed/;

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

test('the startup view stays visible until a render frame and laid-out menu are available', async ({ page }) => {
  await page.addInitScript(() => {
    const requestFrame = window.requestAnimationFrame.bind(window);
    const cancelFrame = window.cancelAnimationFrame.bind(window);
    const deferred = new Map<number, FrameRequestCallback>();
    let nextHandle = 0;
    window.requestAnimationFrame = callback => {
      if (document.documentElement.dataset.toyBootStage !== 'BOOT-05') return requestFrame(callback);
      const handle = --nextHandle;
      deferred.set(handle, callback);
      return handle;
    };
    window.cancelAnimationFrame = handle => {
      if (!deferred.delete(handle)) cancelFrame(handle);
    };
    window.addEventListener('release-test-frames', () => {
      window.requestAnimationFrame = requestFrame;
      window.cancelAnimationFrame = cancelFrame;
      for (const callback of deferred.values()) requestFrame(callback);
      deferred.clear();
    }, { once: true });
  });

  await page.goto(entry);
  await expect(page.locator(start)).toBeEnabled();
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-05');
  await expect(page.locator(bootShell)).toBeVisible();
  await expect(page.locator(retry)).toBeHidden();

  // Hold the menu immediately before allowing the real animation and layout work to run.
  const layoutHold = await page.addStyleTag({ content: '#menu { display: none !important; }' });
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('release-test-frames'));
    for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
  });
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-05');
  await expect(page.locator(bootShell)).toBeVisible();

  await layoutHold.evaluate(node => node.parentNode?.removeChild(node));
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await expect(page.locator(bootShell)).toHaveCount(0);
});

test.describe('mobile startup geometry', () => {
  test.use({ viewport: { width: 360, height: 676 }, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile BiliApp/9.16.1' });

  for (const native of [false, true]) {
    test(`the release lays out the player without :has or dvh (${native ? 'native container' : 'browser'})`, async ({ page, baseURL }) => {
      const cssAsset = /\/assets\/NativePlayer-[\w-]+\.css$/;
      const hosted = 'https://www.bilibili.com';
      await page.route(native ? `${hosted}/toy/sofaraway/**` : cssAsset, async route => {
        const pathname = new URL(route.request().url()).pathname;
        const response = await route.fetch(native ? { url: new URL(pathname, baseURL).href } : {});
        if (!cssAsset.test(pathname)) return route.fulfill({ response });
        // Recreate the affected WebView's CSS support using the actual release stylesheet.
        const body = (await response.text())
          .replace(/\b100dvh\b/g, '100unknownviewportunit')
          .replace(/[^{};]*:has\([^{}]*\)[^{};]*\{[^{}]*\}/g, '');
        await route.fulfill({ response, body });
      });

      const height = native ? 638 : 676;
      if (native) {
        await page.route('https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js', route => route.fulfill({
          contentType: 'text/javascript',
          body: `window.toy = {
            isSupport: async ability => ability === 'getContainerState',
            getContainerState: async () => ({ deviceType: 'phone', orientation: 'portrait', immersive: false,
              viewport: { width: 360, height: ${height} }, safeArea: { top: 30, bottom: 40 } }),
          };`,
        }));
      }

      await page.goto(native ? hosted + entry : entry);
      await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
      await expect(page.locator(bootShell)).toHaveCount(0);
      await expect(page.locator('[data-container-touch]')).toHaveCount(native ? 1 : 0);
      for (const element of [page.locator('#gl'), page.locator('#menu')]) {
        await expect(element).toBeVisible();
        await expect.poll(() => element.boundingBox()).toEqual({ x: 0, y: 0, width: 360, height });
      }
    });
  }
});

test('a zero-height canvas keeps the startup view despite a laid-out menu', async ({ page }) => {
  await page.route('**' + entry, async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('</head>',
      '<style id="hold-canvas-layout">#gl { height: 0 !important; }</style></head>');
    await route.fulfill({ response, body });
  });

  await page.goto(entry);
  const canvas = page.locator('#gl');
  await expect(canvas).toHaveCSS('height', '0px');
  await expect(page.locator('#menu')).toBeVisible();
  await page.evaluate(async () => {
    for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
  });
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-05');
  await expect(page.locator(bootShell)).toBeVisible();
  await expect(page.locator(retry)).toBeHidden();

  await page.locator('#hold-canvas-layout').evaluate(style => style.remove());
  await expect(canvas).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await expect(page.locator(bootShell)).toHaveCount(0);
  await expect(page.locator(start)).toBeEnabled();
});

test('a React failure after ready restores the branded retry screen', async ({ page }) => {
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await expect(page.locator(bootShell)).toHaveCount(0);

  await page.evaluate(() => {
    const create = document.createElement.bind(document);
    document.createElement = ((tag: string, options?: ElementCreationOptions) => {
      if (tag === 'input') throw new Error('Injected React failure');
      return create(tag, options);
    }) as typeof document.createElement;
  });
  await page.locator('[data-act=settings]').click();

  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-error', 'BOOT-06');
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-detail', 'React player failed');
  await expect(page.locator(message)).toHaveText('暂时无法进入航道。');
  await expect(page.locator(retry)).toBeVisible();
  await expect(page.locator(bootShell)).not.toContainText(diagnostics);
  await page.locator(retry).click();
  await expect(page.locator(start)).toBeEnabled();
  await expect(page.locator('html')).not.toHaveAttribute('data-toy-boot-error');
  await expect(page.locator(bootShell)).toHaveCount(0);
});
