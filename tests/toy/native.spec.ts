import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const entry = 'https://www.bilibili.com/toy/sofaraway/index.html';
const sdk = 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js';
const start = '[data-act=start]';
const mode = '[data-act=fullscreen]';

test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Mobile BiliApp/9.9.0',
  viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

async function serveToy(page: Page, source: string | null, holdMenu = false) {
  const media: Record<string, string> = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  };
  await page.route('https://www.bilibili.com/toy/sofaraway/**', async route => {
    const file = new URL(route.request().url()).pathname.split('/sofaraway/')[1];
    if (file === 'index.html' && holdMenu) {
      const html = await readFile('build/toy/index.html', 'utf8');
      return route.fulfill({ body: html.replace('</head>', '<style id="hold-menu">#menu { display: none !important; }</style></head>'),
        contentType: 'text/html' });
    }
    return route.fulfill({ path: 'build/toy/' + file, contentType: media[extname(file)] });
  });
  await page.route(sdk, route => source === null ? route.abort() :
    route.fulfill({ body: source, contentType: 'text/javascript' }));
}

test('the release loads the official SDK URL and confirms native mode with actual state', async ({ page }) => {
  await serveToy(page, `
    const portrait = { deviceType: 'phone', viewport: { width: 390, height: 760 },
      orientation: 'portrait', immersive: false, safeArea: { top: 38, left: 4, bottom: 48, right: 0 } };
    const landscape = { ...portrait, orientation: 'landscape', immersive: true,
      viewport: { width: 760, height: 390 }, safeArea: { top: 20, left: 40, bottom: 23, right: 40 } };
    let container, close, enableMode, current = portrait, reads = 0;
    const modeSupport = new Promise(resolve => { enableMode = resolve; });
    window.toyFixture = {
      modes: [], removed: [], readDone: false,
      enableMode: () => enableMode(true),
      portrait: () => container?.(current = portrait), landscape: () => container?.(current = landscape),
      resize: () => container?.(current = { ...landscape, viewport: { width: 730, height: 380 } }),
      close: () => close?.(),
    };
    window.toy = {
      isSupport: async ability => ability === 'setContainerMode' ? modeSupport : true,
      getContainerState: () => {
        if (reads++) return Promise.resolve(current);
        return new Promise(resolve => setTimeout(() => {
          window.toyFixture.readDone = true;
          resolve({ ...portrait, safeArea: { ...portrait.safeArea, top: 3 } });
        }, 900));
      },
      onContainerChange: listener => {
        container = listener;
        listener(portrait);
        return () => { window.toyFixture.removed.push('container'); container = undefined; };
      },
      setContainerMode: async request => { window.toyFixture.modes.push(request); },
      onPageClose: listener => {
        close = listener;
        return () => { window.toyFixture.removed.push('close'); close = undefined; };
      },
    };
  `);
  await page.addInitScript(() => {
    localStorage.setItem('sofaraway.bilibili.sofaraway.quality', 'low');
    localStorage.setItem('sofaraway.bilibili.sofaraway.autoBoost', 'true');
    let contexts = 0;
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        document.documentElement.dataset.audioContexts = String(++contexts);
      }
      close() {
        document.documentElement.dataset.audioClosed = 'true';
        return super.close();
      }
    };
  });
  await page.goto(entry);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await page.evaluate(() => Reflect.get(window, 'toyFixture').enableMode());
  await expect(page.locator(start)).toBeEnabled();
  await expect(page.locator(mode)).toHaveAccessibleName('横屏游玩');
  const canvas = await page.locator('#gl').elementHandle();
  await expect(html).toHaveCSS('--safe-area-top', '38px');
  const topControls = page.locator('[data-menu-top]').getByRole('button');
  await expect(topControls).toHaveCount(4);
  const mockCapsuleWidth = 92;
  const capsuleStart = page.viewportSize()!.width - mockCapsuleWidth;
  for (const button of await topControls.all()) {
    const bounds = (await button.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(4);
    expect(bounds.y).toBeGreaterThanOrEqual(38);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(capsuleStart);
  }
  await page.evaluate(() => Reflect.get(window, 'toyFixture').portrait());
  await page.waitForFunction(() => Reflect.get(window, 'toyFixture').readDone);
  await expect(html).toHaveCSS('--safe-area-top', '38px');
  expect(await page.evaluate(() => Reflect.get(window, 'toyFixture').modes)).toEqual([]);
  await page.locator(mode).tap();
  await expect(page.locator('#menu [role=status]')).toContainText('正在切换显示模式');
  await expect(page.locator(start)).toBeDisabled();
  expect(await page.evaluate(() => Reflect.get(window, 'toyFixture').modes)).toEqual([
    { orientation: 'landscape', immersive: true },
  ]);
  expect(await html.getAttribute('data-audio-contexts')).toBeNull();
  await page.setViewportSize({ width: 760, height: 390 });
  await page.evaluate(() => Reflect.get(window, 'toyFixture').landscape());
  await expect(page.locator(mode)).toHaveAccessibleName('退出沉浸模式');
  await expect(html).toHaveCSS('--safe-area-left', '40px');
  await expect(page.locator(start)).toBeEnabled();
  await page.locator(start).tap();
  await expect(page.locator('#hud-boost')).toHaveCSS('opacity', '1');
  await expect(html).toHaveAttribute('data-audio-contexts', '1');
  await expect(page.locator('#hint')).toContainText('拖动以转向');
  const health = await page.locator('#hud-lives').getAttribute('aria-label');

  // A plain viewport update leaves the song and flight running.
  await page.evaluate(() => Reflect.get(window, 'toyFixture').resize());
  await expect(page.locator('#gl')).toHaveCSS('width', '730px');
  await expect(page.locator('#gl')).toHaveCSS('height', '380px');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#hud-boost')).toHaveCSS('opacity', '1');
  const switched = page.getByText('屏幕方向已改变，准备好后可继续。');
  await page.setViewportSize({ width: 390, height: 760 });
  await page.evaluate(() => Reflect.get(window, 'toyFixture').portrait());
  await expect(switched).toBeVisible();
  await expect(page.locator('#hud-lives')).toHaveAttribute('aria-label', health!);
  await page.getByRole('button', { name: '继续', exact: true }).tap();
  await expect(page.locator('#hud-boost')).toHaveCSS('opacity', '1');
  await expect(html).toHaveAttribute('data-audio-contexts', '1');
  expect(await canvas!.evaluate(element => element === document.querySelector('#gl'))).toBe(true);

  await page.evaluate(() => Reflect.get(window, 'toyFixture').close());
  await expect(page.locator('#gl')).toHaveCount(0);
  await expect(html).toHaveAttribute('data-audio-closed', 'true');
  expect((await page.evaluate(() => Reflect.get(window, 'toyFixture').removed)).sort()).toEqual(['close', 'container']);
});

for (const outcome of ['confirm', 'timeout', 'saved portrait'] as const) {
  test(`launch landscape observes the startup preference and confirmed state (${outcome})`, async ({ page }) => {
    // The browser and SDK viewports are independent. Hold the initial layout so the early SDK path is reproducible.
    await page.setViewportSize({ width: 760, height: 390 });
    await serveToy(page, `
      const portrait = { deviceType: 'phone', viewport: { width: 390, height: 760 },
        orientation: 'portrait', immersive: false, safeArea: { top: 38 } };
      const landscape = { ...portrait, orientation: 'landscape', immersive: true,
        viewport: { width: 760, height: 390 }, safeArea: { left: 30, right: 30 } };
      let listener, current = portrait;
      window.toyFixture = { modes: [] };
      window.toy = {
        isSupport: async () => true,
        getContainerState: async () => current,
        onContainerChange: handler => { listener = handler; handler(current); return () => {}; },
        setContainerMode: async request => {
          window.toyFixture.modes.push(request);
          if (${JSON.stringify(outcome)} === 'confirm' || window.toyFixture.modes.length > 1) {
            setTimeout(() => listener(current = landscape), 200);
          }
        },
      };
    `, true);
    await page.addInitScript(preferPortrait => {
      localStorage.setItem('sofaraway.bilibili.sofaraway.quality', 'low');
      if (preferPortrait) localStorage.setItem('sofaraway.bilibili.sofaraway.orientation', 'portrait');
      const Audio = window.AudioContext;
      window.AudioContext = class extends Audio {
        constructor(options?: AudioContextOptions) {
          super(options);
          document.documentElement.dataset.audioCreated = 'true';
        }
      };
    }, outcome === 'saved portrait');
    await page.goto(entry);
    const html = page.locator('html');
    const readModes = () => page.evaluate(() => Reflect.get(window, 'toyFixture')?.modes);
    const request = { orientation: 'landscape', immersive: true };
    if (outcome === 'saved portrait') await expect(html).toHaveCSS('--safe-area-top', '38px');
    else await expect.poll(readModes).toEqual([request]);
    await page.locator('#hold-menu').evaluate(style => style.remove());
    await expect(html).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
    await expect(page.locator('#toy-boot')).toHaveCount(0);
    await expect(page.locator(start)).toBeEnabled();
    expect(await html.getAttribute('data-audio-created')).toBeNull();

    if (outcome === 'saved portrait') {
      await expect(page.locator(mode)).toHaveAccessibleName('进入沉浸模式');
      await expect(page.locator('#gl')).toHaveCSS('width', '390px');
      expect(await readModes()).toEqual([]);
      return;
    }
    if (outcome === 'timeout') {
      await expect(page.locator(mode)).toHaveAccessibleName('横屏游玩');
      expect(await readModes()).toEqual([request]);
      await page.locator(mode).tap();
    }
    await expect(page.locator(mode)).toHaveAccessibleName('退出沉浸模式');
    await expect(page.locator('#gl')).toHaveCSS('width', '760px');
    await expect(html).toHaveCSS('--safe-area-left', '30px');
    await page.locator(start).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(html).toHaveAttribute('data-audio-created', 'true');
    expect(await readModes()).toEqual(outcome === 'timeout' ? [request, request] : [request]);
  });
}

for (const browserHeight of [360, 760]) {
  test(`the native landscape menu fits a 360px container with a ${browserHeight}px browser viewport`, async ({ page }) => {
    const safeArea = { top: 65, left: 34, bottom: 12, right: 34 };
    await page.setViewportSize({ width: 780, height: browserHeight });
    await serveToy(page, `
      const landscape = ${JSON.stringify({ deviceType: 'phone', orientation: 'landscape', immersive: true,
        viewport: { width: 780, height: 360 }, safeArea })};
      window.toy = {
        isSupport: async () => true,
        getContainerState: async () => landscape,
        onContainerChange: listener => { listener(landscape); return () => {}; },
        setContainerMode: async () => {},
      };
    `);
    await page.addInitScript(() => localStorage.setItem('sofaraway.bilibili.sofaraway.quality', 'low'));
    await page.goto(entry);
    const menu = page.locator('#menu');
    const display = menu.locator(mode);
    await expect(display).toHaveAccessibleName('退出沉浸模式');
    await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const menuBounds = (await menu.boundingBox())!;
    expect(menuBounds).toEqual({ x: 0, y: 0, width: 780, height: 360 });
    const modeSelector = menu.getByRole('group', { name: '游戏模式' });
    const difficultySelector = menu.getByRole('group', { name: '难度', exact: true });
    const tools = menu.locator('[data-menu-top] button');
    await expect(tools).toHaveCount(4);
    const controls = [...await tools.all(), menu.locator('#vols'), modeSelector, difficultySelector,
      menu.locator('[data-act=settings]'), menu.locator(start), display];
    // Check geometry before interacting because Playwright can scroll a clipped button into view.
    const scroll = await menu.evaluate(element => ({ top: element.scrollTop, overflow: element.scrollHeight - element.clientHeight }));
    expect(scroll.top).toBe(0);
    expect(scroll.overflow).toBeLessThanOrEqual(1);
    for (const control of controls) {
      await expect(control).toBeVisible();
      const bounds = (await control.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(safeArea.left - 1);
      expect(bounds.y).toBeGreaterThanOrEqual(safeArea.top - 1);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(menuBounds.width - safeArea.right + 1);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(menuBounds.height - safeArea.bottom + 1);
    }

    await modeSelector.getByRole('button', { name: '下一个游戏模式' }).tap();
    await expect(modeSelector.locator('[data-selected=true]')).toHaveText('观光');
    await modeSelector.getByRole('button', { name: '上一个游戏模式' }).tap();
    await difficultySelector.getByRole('button', { name: '下一个难度' }).tap();
    await expect(difficultySelector.locator('[data-selected=true]')).toHaveAttribute('data-choice', 'hard');
    await menu.locator(start).tap();
    await expect(page.locator('#hud')).toBeVisible();
  });
}

test('hosted online setup opens on entry, waits for consent and restores the chosen options quietly', async ({ page }) => {
  await serveToy(page, `
    window.toyCalls = [];
    window.toy = {
      isSupport: async ability => ability === 'getUserProfile' || ability === 'submitScore',
      getUserProfile: async () => { window.toyCalls.push('profile'); return { toyOpenId: 'test-pilot' }; },
      submitScore: async ({ score }) => { window.toyCalls.push('score'); return { score }; },
    };
  `);
  const calls = () => page.evaluate(() => Reflect.get(window, 'toyCalls'));
  await page.goto(entry);
  const dialog = page.getByRole('dialog', { name: '云存档' });
  await expect(dialog).toBeVisible();
  expect(await calls()).toEqual([]);
  await dialog.getByRole('checkbox', { name: '自动同步云存档' }).uncheck();
  await dialog.getByRole('button', { name: '启用所选功能' }).tap();
  await expect(dialog.getByRole('button', { name: '启用所选功能' })).toHaveCount(0);
  expect(await calls()).toEqual(['profile']);

  await page.reload();
  await expect.poll(calls).toEqual(['profile']);
  await expect(dialog).toHaveCount(0);
  await page.locator('[data-act=cloud-save]').tap();
  await expect(dialog.getByRole('checkbox', { name: '自动提交成绩' })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: '自动同步云存档' })).not.toBeChecked();
});

test('native landscape keeps four complete leaderboard rows visible within a short SDK viewport', async ({ page }) => {
  await page.setViewportSize({ width: 780, height: 760 });
  const safeArea = { top: 65, left: 34, bottom: 12, right: 34 };
  const container = { deviceType: 'phone', orientation: 'landscape', immersive: true,
    viewport: { width: 780, height: 360 }, safeArea };
  await serveToy(page, `
    const state = ${JSON.stringify(container)};
    window.toy = {
      isSupport: async ability => ability !== 'onPageClose',
      getContainerState: async () => state,
      onContainerChange: listener => { listener(state); return () => {}; },
      setContainerMode: async () => {},
      getRankList: async () => Array.from({ length: 20 }, (_, index) => ({
        rank: index + 1, score: 20000 - index * 100, nickname: 'Pilot ' + (index + 1), avatar: '',
      })),
      getMyRank: async () => ({ ranked: true, rank: 3, score: 19800 }),
    };
  `);
  await page.addInitScript(() => localStorage.setItem('sofaraway.bilibili.sofaraway.quality', 'low'));
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-toy-boot-stage', 'BOOT-06');
  await expect(page.locator('[data-container-landscape]')).toBeVisible();
  await page.getByRole('button', { name: '排行榜', exact: true }).tap();

  const board = page.getByRole('dialog', { name: '排行榜' });
  const panel = board.locator('.toy-rank-panel');
  const list = board.getByRole('region', { name: '排行榜' });
  const rows = list.locator('tbody tr');
  await expect(rows).toHaveCount(20);
  await expect(board.locator('.toy-rank-summary')).toContainText('19,800');
  for (let index = 0; index < 4; index++) await expect(rows.nth(index)).toBeInViewport({ ratio: .98 });
  const bounds = (await panel.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(safeArea.top - 1);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(container.viewport.height - safeArea.bottom + 1);
  expect(await panel.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);

  await expect(rows.last()).not.toBeInViewport();
  await list.press('End');
  await expect(rows.last()).toBeInViewport({ ratio: .98 });
  await expect(list.getByRole('columnheader').first()).toBeInViewport({ ratio: .98 });
  await expect(board.getByRole('button', { name: '关闭' })).toBeInViewport();
});

for (const source of [null, 'window.toy = { isSupport: async () => false };',
  'window.toy = { isSupport: () => new Promise(() => {}) };']) {
  test(`the player starts independently of the SDK (${source === null ? 'load error' : source.includes('false') ? 'unsupported' : 'probe timeout'})`, async ({ page }) => {
    await serveToy(page, source);
    await page.addInitScript(() => {
      localStorage.setItem('sofaraway.bilibili.sofaraway.quality', 'low');
      Object.defineProperty(document, 'fullscreenEnabled', { value: false });
    });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(entry, { waitUntil: 'domcontentloaded' });
    await expect(page.locator(start)).toBeEnabled();
    await expect(page.getByRole('dialog', { name: '云存档' })).toHaveCount(0);
    await expect(page.locator(mode)).toHaveCount(0);
    await page.locator(start).tap();
    await expect(page.locator('#hud')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
