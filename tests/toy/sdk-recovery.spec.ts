import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { extname } from 'node:path';

const officialWrapper = 'https://www.bilibili.com/toy/sofaraway/index.html';
const untrustedWrapper = 'https://example.test/toy/sofaraway/index.html';
const gameOrigin = 'https://www.bilibilitoy.com';
const gamePath = '/toy/sofaraway/';
const sdkUrl = 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js';
const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
};

async function serveFrame(page: Page, wrapper: string) {
  await page.route(wrapper, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <iframe src="${gameOrigin}${gamePath}index.html" style="width:100%;height:90vh;border:0"
      sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"></iframe>` }));
  await page.route(`${gameOrigin}${gamePath}**`, route => {
    const file = new URL(route.request().url()).pathname.slice(gamePath.length);
    return route.fulfill({ path: 'build/toy/' + file, contentType: types[extname(file)] });
  });
  await page.addInitScript(() => localStorage.setItem('sofaraway.bilibili.sofaraway.quality', 'low'));
  await page.goto(wrapper, { waitUntil: 'domcontentloaded' });
  return page.frameLocator('iframe');
}

test('the published iframe retries the SDK without blocking gameplay or calling App methods on PC', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('sofaraway.bilibili.sofaraway.onlinePrompt.v1', 'seen'));
  let requests = 0;
  let rejectInitial: () => void;
  const firstRequest = new Promise<void>(resolve => { rejectInitial = resolve; });
  await page.route(sdkUrl, async route => {
    if (++requests === 1) {
      await firstRequest;
      return route.abort();
    }
    // The official bundle can arrive after the former 2500ms deadline on a slow connection.
    await new Promise(resolve => setTimeout(resolve, 2800));
    await route.fulfill({ contentType: 'text/javascript', body: `
      const probes = [];
      let profileReads = 0;
      window.toyProbes = probes;
      window.toy = {
        isSupport: async method => { probes.push(method); return true; },
        getRankList: async request => {
          if (request.period === 'week') throw { type: 'http_error', code: 307061 };
          return [{ rank: 1, score: 12345, nickname: 'Hosted pilot', avatar: '' }];
        },
        getMyRank: async () => { throw { type: 'not_logged_in', code: -101 }; },
        getUserProfile: async () => {
          if (++profileReads === 1) throw { type: 'http_error', message: '[ToySDK] getUserProfile is unauthorized' };
          return { toyOpenId: 'fixture-account' };
        },
        getCloudStorage: async () => { throw { type: 'no_permission', code: 307059 }; },
      };
    ` });
  });
  const frame = await serveFrame(page, officialWrapper);
  await expect(frame.locator('[data-act=start]')).toBeEnabled();
  expect(await page.evaluate(() => typeof Reflect.get(window, 'toy'))).toBe('undefined');
  expect(await frame.locator('html').evaluate(() => document.referrer)).toBe('');

  const board = frame.getByRole('dialog', { name: '排行榜' });
  try {
    await frame.locator('[data-act=leaderboard]').click();
    await expect(board.getByRole('status')).toContainText('正在加载排行榜');
  } finally { rejectInitial!(); }
  await expect(frame.locator('html')).toHaveAttribute('data-toy-sdk', 'failed');
  await expect(board.getByRole('status')).toContainText('哔哩哔哩 SDK 未能加载');
  // Public and personal reads each have a randomized backoff. Let both expire before the shared refresh.
  await page.clock.fastForward(1700);
  await board.getByRole('button', { name: '刷新' }).click();
  await expect(board.getByRole('cell', { name: 'Hosted pilot' })).toBeVisible();
  await expect(board.getByRole('status')).toContainText('登录哔哩哔哩后可使用个人排行榜功能');
  await expect(frame.locator('html')).toHaveAttribute('data-toy-sdk', 'ready');
  expect(requests).toBe(2);

  await board.getByRole('radio', { name: '总榜', exact: true }).press('ArrowRight');
  await expect(board.getByRole('status')).toContainText('哔哩哔哩拒绝了排行榜请求');
  await board.getByRole('button', { name: '关闭' }).click();
  await frame.locator('[data-act=cloud-save]').click();
  const cloud = frame.getByRole('dialog', { name: '云存档' });
  await cloud.getByRole('button', { name: '授权并同步' }).click();
  await expect(cloud.getByRole('status')).toContainText('请登录哔哩哔哩后同步');
  expect(await frame.locator('html').evaluate(() => Reflect.get(window, 'toyProbes'))).toEqual([
    'getRankList', 'getMyRank', 'getUserProfile',
  ]);
  await cloud.getByRole('button', { name: '授权并同步' }).click();
  await expect(cloud.getByRole('status')).toContainText('哔哩哔哩未授权云存档同步');
  expect(await frame.locator('html').evaluate(() => Reflect.get(window, 'toyProbes'))).toEqual([
    'getRankList', 'getMyRank', 'getUserProfile', 'getCloudStorage',
  ]);
});

test('an unrelated parent may embed the game without enabling its Toy SDK', async ({ page }) => {
  let requests = 0;
  await page.route(sdkUrl, route => { requests++; return route.abort(); });
  const frame = await serveFrame(page, untrustedWrapper);
  await expect(frame.locator('[data-act=start]')).toBeEnabled();
  await expect(frame.locator('html')).toHaveAttribute('data-toy-sdk', 'outside-host');
  await frame.locator('[data-act=leaderboard]').click();
  await expect(frame.getByRole('dialog', { name: '排行榜' }).getByRole('status')).toContainText('当前环境无法使用排行榜');
  expect(requests).toBe(0);
});
