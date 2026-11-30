import { expect, test } from '@playwright/test';

const entry = '/toy/sofaraway/index.html';
const preference = 'sofaraway.bilibili.sofaraway.touchSensitivity';

test('phone touch sensitivity scales the next drag and persists a change made while paused', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL, viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  try {
    await page.addInitScript(() => {
      localStorage.setItem('sofaraway.bilibili.sofaraway.quality', 'low');
    });
    await page.goto(entry);
    const start = page.locator('[data-act=start]');
    const closeSettings = page.locator('[data-act=closesettings]');
    const sensitivity = page.getByRole('slider', { name: '触屏灵敏度' });
    const canvas = page.locator('#gl');
    const pause = page.getByRole('button', { name: '暂停' });
    await expect(start).toBeEnabled();
    await page.locator('[data-act=settings]').tap();
    await expect(sensitivity).toHaveAttribute('min', '75');
    await expect(sensitivity).toHaveAttribute('max', '200');
    await expect(sensitivity).toHaveAttribute('step', '5');
    await expect(sensitivity).toHaveValue('160');
    await expect(sensitivity).toHaveAttribute('aria-valuetext', '160%');
    expect(await page.evaluate(key => localStorage.getItem(key), preference)).toBeNull();
    await closeSettings.tap();
    await page.getByRole('button', { name: '下一个游戏模式' }).tap();
    await expect(page.locator('[data-choice=sightseeing]')).toHaveAttribute('data-selected', 'true');
    await canvas.evaluate(node => node.setAttribute('data-test-touch-canvas', 'original'));
    await start.tap();
    await expect(page.locator('#hud')).toBeVisible();

    const cdp = await page.context().newCDPSession(page);
    const pointerX = () => page.locator('#cursor').evaluate(node => new DOMMatrixReadOnly(node.style.transform).m41);
    const dragDistance = 60;
    const drag = async (direction: number) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 420, y: 200 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 420 + direction * dragDistance, y: 200 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };

    const initialX = await pointerX();
    await drag(1);
    await expect.poll(pointerX).toBeCloseTo(initialX + dragDistance * 1.6, 0);
    await page.keyboard.press('p');
    const pauseDialog = page.getByRole('dialog', { name: '已暂停' });
    await expect(pauseDialog).toBeVisible();
    await pauseDialog.getByRole('button', { name: '设置' }).tap();
    await sensitivity.fill('100');
    await expect(sensitivity).toHaveAttribute('aria-valuetext', '100%');
    expect(await page.evaluate(key => localStorage.getItem(key), preference)).toBe('100');
    await closeSettings.tap();
    await page.getByRole('button', { name: '继续', exact: true }).tap();
    await expect(pause).toBeVisible();
    await expect(canvas).toHaveAttribute('data-test-touch-canvas', 'original');

    const resumedX = await pointerX();
    await drag(-1);
    await expect.poll(pointerX).toBeCloseTo(resumedX - dragDistance, 0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('#toy-boot')).toHaveCount(0);
    await expect(start).toBeEnabled();
    await page.locator('[data-act=settings]').click();
    await expect(sensitivity).toHaveValue('100');
  } finally {
    await page.close();
  }
});

test('desktop settings omit the touch sensitivity slider', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, '175'), preference);
  await page.goto(entry);
  await expect(page.locator('[data-act=start]')).toBeEnabled();
  await page.locator('[data-act=settings]').click();
  await expect(page.locator('#set-volume')).toBeVisible();
  await expect(page.locator('#set-touch-sensitivity')).toHaveCount(0);
});

test('settings show a custom position indicator when controls overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 340 });
  await page.goto(entry);
  await expect(page.locator('#toy-boot')).toHaveCount(0);
  await page.locator('[data-act=settings]').click();
  const viewport = page.getByRole('region', { name: '设置' });
  const track = page.locator('[data-settings-scrollbar]');
  const thumb = track.locator('span');
  await expect(track).toBeVisible();
  await expect(viewport).toHaveCSS('scrollbar-width', 'none');
  const position = await thumb.evaluate(node => node.style.transform);
  await viewport.focus();
  await page.keyboard.press('End');
  await expect.poll(() => viewport.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await expect.poll(() => thumb.evaluate(node => node.style.transform)).not.toBe(position);
});
