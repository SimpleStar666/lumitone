// LumiTone 端到端回归测试：真实浏览器（Edge / Chrome）驱动 Web 版桌面与移动布局
// 用法：npm run test:e2e   （会复用 apps/web/dist，如不存在则自动构建）
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const webDir = path.join(root, 'apps', 'web');
const distIndex = path.join(webDir, 'dist', 'index.html');
const PORT = Number(process.env.E2E_PORT || 4173);
const BASE_URL = `http://127.0.0.1:${PORT}/`;

function findBrowser() {
  const envPath = process.env.BROWSER_PATH || process.env.E2E_BROWSER_PATH;
  const candidates = [
    envPath,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/microsoft-edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('未找到 Edge / Chrome，请设置环境变量 BROWSER_PATH 指向浏览器可执行文件');
}

function ensureWebBuild() {
  if (fs.existsSync(distIndex)) return;
  console.log('[e2e] 未找到 apps/web/dist，先执行 npm run build ...');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npm, ['run', 'build'], { cwd: root, stdio: 'inherit' });
  if (res.status !== 0) throw new Error('Web 构建失败');
}

function startPreview() {
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) throw new Error('未找到 vite，请先执行 npm install');
  const child = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: webDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d.toString(); });
  child.stderr.on('data', (d) => { output += d.toString(); });
  child.getOutput = () => output;
  return child;
}

async function waitForServer(url, server, timeoutMs = 25000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (server.exitCode !== null) {
      throw new Error(`预览服务器提前退出（code=${server.exitCode}）：\n${server.getOutput()}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch (err) {
      // 继续等待
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`预览服务器启动超时：${url}\n${server.getOutput()}`);
}

function stopPreview(server) {
  if (!server || server.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      server.kill('SIGTERM');
    }
  } catch (err) {
    // 忽略清理错误
  }
}

async function setRange(page, testId, value) {
  await page.locator(`[data-testid=${testId}]`).evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

function attachErrorCollectors(page, label) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[${label}][console] ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[${label}][pageerror] ${err.message}`));
  return errors;
}

async function waitStageReady(page, timeout = 30000) {
  await page.waitForFunction(() => {
    const boot = document.querySelector('.boot-overlay');
    const stage = document.querySelector('.stage-loading');
    return !boot && !stage;
  }, null, { timeout });
}

async function runDesktop(browser, tmpDir) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  const errors = attachErrorCollectors(page, 'desktop');

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  assert.match(await page.title(), /LumiTone/);
  assert.equal(await page.locator('[data-testid=landing-pick]').isVisible(), true, '首页应显示选择照片按钮');
  assert.equal(await page.locator('.hero-card-main').isVisible(), true, '首页应显示调色对比示意');
  console.log('  ✓ 桌面首页加载正常');

  // 打开内置样张（人像 → 奶油人像）
  await page.locator('[data-testid=sample-portrait]').scrollIntoViewIfNeeded();
  await page.locator('[data-testid=sample-portrait]').click();
  await page.waitForSelector('[data-testid=style-grid]', { timeout: 20000 });
  await waitStageReady(page);
  await page.waitForFunction(() => document.querySelector('[data-testid=look-summary]')?.innerText.includes('奶油人像'), null, { timeout: 10000 });
  assert.equal(await page.locator('[data-testid=style-grid] .style-card').count(), 12, '推荐分类应有 12 款风格');
  assert.equal(await page.locator('[data-testid=preset-cream]').getAttribute('aria-pressed'), 'true');
  console.log('  ✓ 样张载入、自动分析并套用「奶油人像」');

  // 全部风格 + 切换青橙电影
  await page.locator('[data-testid=cat-all]').click();
  await page.waitForTimeout(200);
  assert.equal(await page.locator('[data-testid=style-grid] .style-card').count(), 60, '全部分类应有 60 款风格');
  // 新增分类抽查：质感 / 美食 / 梦幻 / 千禧 / 油画
  for (const [cat, minCount] of [['texture', 4], ['food', 4], ['dream', 3], ['y2k', 4], ['oil', 3]]) {
    await page.locator(`[data-testid=cat-${cat}]`).click();
    await page.waitForTimeout(120);
    const n = await page.locator('[data-testid=style-grid] .style-card').count();
    assert.ok(n >= minCount, `分类 ${cat} 至少应有 ${minCount} 款风格，实际 ${n}`);
  }
  await page.locator('[data-testid=cat-all]').click();
  await page.waitForTimeout(150);
  await page.locator('[data-testid=preset-tealorange]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=look-summary]')?.innerText.includes('青橙电影'), null, { timeout: 10000 });
  await page.waitForTimeout(500);
  console.log('  ✓ 60 款风格、13 个分类与风格切换');

  // 分屏对比与拖动
  await page.locator('[data-testid=toggle-compare]').click();
  await page.waitForSelector('.compare-overlay');
  assert.equal(await page.locator('.compare-overlay').getAttribute('aria-valuenow'), '50');
  const fb = await page.locator('.photo-frame').boundingBox();
  assert.ok(fb && fb.width > 100, '照片画布应已完成布局');
  await page.mouse.move(fb.x + fb.width * 0.6, fb.y + fb.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(fb.x + fb.width * 0.3, fb.y + fb.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const pos = Number(await page.locator('.compare-overlay').getAttribute('aria-valuenow'));
  assert.ok(pos > 22 && pos < 38, `分割线应跟随拖动到约 30%，实际 ${pos}%`);
  await page.locator('[data-testid=toggle-compare]').click();
  assert.equal(await page.locator('.compare-overlay').count(), 0);
  console.log('  ✓ 原图/调色后分屏对比与拖动');

  // 参考图取色：示例 + 上传
  await page.locator('[data-testid=tab-reference]').click();
  await page.waitForSelector('[data-testid=ref-example-seaside]');
  await page.locator('[data-testid=ref-example-seaside]').click();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid=look-summary]');
    return el && el.innerText.includes('参考图取色') && el.innerText.includes('海边日落');
  }, null, { timeout: 20000 });
  assert.equal(await page.locator('[data-testid=ref-clear]').isVisible(), true);
  await page.locator('[data-testid=ref-input]').setInputFiles(path.join(webDir, 'public', 'refs', 'forest.jpg'));
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid=look-summary]');
    return el && el.innerText.includes('forest.jpg');
  }, null, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.ref-busy'), null, { timeout: 15000 });
  console.log('  ✓ 参考图取色（示例图 + 上传自定义参考图）');

  // 手动精修 → 切换风格后应归零
  await page.locator('[data-testid=tab-adjust]').click();
  await setRange(page, 'manual-exposure', 35);
  await page.waitForFunction(() => document.querySelector('[data-testid=manual-exposure-value]')?.innerText === '+35', null, { timeout: 5000 });
  await page.locator('[data-testid=cat-featured]').click();
  await page.waitForTimeout(150);
  await page.locator('[data-testid=preset-glacier]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=look-summary]')?.innerText.includes('冰川蓝'), null, { timeout: 10000 });
  assert.equal(await page.locator('[data-testid=manual-exposure-value]').innerText(), '0', '切换风格后手动精修应归零');
  await page.waitForTimeout(500);
  console.log('  ✓ 手动精修叠加与切换风格复位');

  // 导出 JPG
  await page.locator('[data-testid=open-export]').click();
  await page.waitForSelector('[data-testid=export-modal]');
  const dlPromise = page.waitForEvent('download', { timeout: 45000 });
  await page.locator('[data-testid=export-confirm]').click();
  const dl = await dlPromise;
  assert.equal(dl.suggestedFilename(), 'portrait_LumiTone_glacier.jpg');
  const savedPath = path.join(tmpDir, `desktop_${dl.suggestedFilename()}`);
  await dl.saveAs(savedPath);
  const bytes = fs.readFileSync(savedPath);
  assert.ok(bytes.length > 60000, `导出的 JPG 体积过小：${bytes.length}`);
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xd8);
  await page.waitForSelector('[data-testid=export-modal]', { state: 'detached', timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('[data-testid=toast]')?.innerText.includes('已导出'), null, { timeout: 5000 });
  console.log(`  ✓ 原始分辨率调色导出 JPG（${bytes.length} 字节）`);

  // 上传自定义照片 → 智能调色
  await page.locator('[data-testid=photo-input]').setInputFiles(path.join(webDir, 'public', 'samples', 'coffee.jpg'));
  await page.waitForFunction(() => document.querySelector('[data-testid=look-summary]')?.innerText.includes('智能调色'), null, { timeout: 25000 });
  await waitStageReady(page);
  assert.ok((await page.locator('[data-testid=look-summary]').innerText()).includes('Auto Magic'));
  console.log('  ✓ 上传本地照片并自动套用「智能调色」');

  // 快捷键：C 对比、Ctrl+S 导出、Esc 关闭
  await page.keyboard.press('c');
  await page.waitForSelector('.compare-overlay');
  await page.keyboard.press('c');
  await page.waitForFunction(() => !document.querySelector('.compare-overlay'), null, { timeout: 3000 });
  await page.keyboard.press('Control+s');
  await page.waitForSelector('[data-testid=export-modal]', { timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid=export-modal]', { state: 'detached', timeout: 5000 });
  console.log('  ✓ 快捷键 C / Ctrl+S / Esc');

  // 返回首页：顶部「首页」按钮
  await page.locator('[data-testid=go-home]').click();
  await page.waitForSelector('[data-testid=landing-pick]', { timeout: 6000 });
  assert.equal(await page.locator('[data-testid=style-grid]').count(), 0, '返回首页后编辑器应卸载');
  assert.ok(!page.url().includes('#editor'), `返回首页后 URL 不应残留 #editor：${page.url()}`);
  // 再次进入编辑器，模拟浏览器/Android 硬件返回（history.back → popstate）
  await page.locator('[data-testid=sample-night]').scrollIntoViewIfNeeded();
  await page.locator('[data-testid=sample-night]').click();
  await page.waitForSelector('[data-testid=style-grid]', { timeout: 20000 });
  await waitStageReady(page);
  assert.ok(page.url().includes('#editor'), '进入编辑器应写入历史状态 #editor');
  await page.evaluate(() => window.history.back());
  await page.waitForSelector('[data-testid=landing-pick]', { timeout: 6000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid=style-grid]'), null, { timeout: 5000 });
  assert.ok(!page.url().includes('#editor'), '后退返回首页后应清除 #editor');
  console.log('  ✓ 顶部「首页」按钮与历史后退均可返回首页');

  assert.deepEqual(errors, [], `桌面端出现控制台错误：\n${errors.join('\n')}`);
  await context.close();
}

async function runMobile(browser, tmpDir) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    acceptDownloads: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  const errors = attachErrorCollectors(page, 'mobile');

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflowX <= 1, `移动端首页不应出现横向滚动，当前溢出 ${overflowX}px`);
  console.log('  ✓ 移动端首页加载且无横向溢出');

  // 打开样张（高原湖泊 → 冰川蓝）
  await page.locator('[data-testid=sample-mountain]').scrollIntoViewIfNeeded();
  await page.locator('[data-testid=sample-mountain]').tap();
  await page.waitForSelector('[data-testid=mtab-styles]', { timeout: 20000 });
  await waitStageReady(page);
  assert.equal(await page.locator('.editor-mobile').isVisible(), true);
  assert.equal(await page.locator('[data-testid=preset-glacier]').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1);
  console.log('  ✓ 移动端编辑器与底部风格面板');

  // 胶片分类 → 柯达暖阳
  await page.locator('[data-testid=cat-film]').tap();
  await page.waitForTimeout(250);
  await page.locator('[data-testid=preset-kodak]').scrollIntoViewIfNeeded();
  await page.locator('[data-testid=preset-kodak]').tap();
  await page.waitForFunction(() => document.querySelector('.desc-card strong')?.innerText === '柯达暖阳', null, { timeout: 8000 });
  await page.waitForTimeout(400);
  console.log('  ✓ 移动端风格分类与切换');

  // 参考图取色
  await page.locator('[data-testid=mtab-reference]').tap();
  await page.waitForSelector('[data-testid=ref-example-seaside]');
  await page.locator('[data-testid=ref-example-seaside]').tap();
  await page.waitForSelector('.ref-card.is-active', { timeout: 20000 });
  const refTitle = (await page.locator('.ref-title').innerText()).trim();
  assert.ok(refTitle.length > 0, '参考图分析结果应展示风格标题');
  await page.waitForFunction(() => !document.querySelector('.ref-busy'), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  console.log(`  ✓ 移动端参考图取色（识别为「${refTitle}」）`);

  // 精修面板：切换 tab 后应回到顶部并显示标题
  await page.locator('[data-testid=mtab-adjust]').tap();
  await page.waitForSelector('.adjust-panel');
  const headVisible = await page.locator('.inspector-head h3').isVisible();
  assert.equal(headVisible, true, '精修面板标题应可见（滚动位置已复位）');
  await setRange(page, 'manual-shadows', 20);
  await page.waitForFunction(() => document.querySelector('[data-testid=manual-shadows-value]')?.innerText === '+20', null, { timeout: 5000 });
  await page.waitForTimeout(500);
  console.log('  ✓ 移动端精修滑块');

  // 导出 PNG（参考图取色 + 手动精修叠加）
  await page.locator('[data-testid=open-export]').tap();
  await page.waitForSelector('[data-testid=export-modal]');
  await page.locator('[data-testid=export-format-png]').tap();
  const dlPromise = page.waitForEvent('download', { timeout: 45000 });
  await page.locator('[data-testid=export-confirm]').tap();
  const dl = await dlPromise;
  assert.equal(dl.suggestedFilename(), 'mountain_LumiTone_ref.png');
  const savedPath = path.join(tmpDir, `mobile_${dl.suggestedFilename()}`);
  await dl.saveAs(savedPath);
  const bytes = fs.readFileSync(savedPath);
  assert.ok(bytes.length > 100000, `导出的 PNG 体积过小：${bytes.length}`);
  assert.equal(bytes[0], 0x89);
  assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
  await page.waitForSelector('[data-testid=export-modal]', { state: 'detached', timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('[data-testid=toast]')?.innerText.includes('已导出'), null, { timeout: 5000 });
  console.log(`  ✓ 移动端导出 PNG（${bytes.length} 字节）`);

  // 移动端返回首页 + 历史后退（Android 返回键在 WebView 中走 history.back）
  const homeVisible = await page.locator('[data-testid=go-home]').isVisible();
  assert.equal(homeVisible, true, '移动端顶栏应显示「首页」按钮');
  await page.locator('[data-testid=go-home]').tap();
  await page.waitForSelector('[data-testid=landing-pick]', { timeout: 6000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid=style-grid]'), null, { timeout: 5000 });
  assert.ok(!page.url().includes('#editor'), '移动端返回首页后 URL 不应残留 #editor');
  await page.locator('[data-testid=sample-coffee]').scrollIntoViewIfNeeded();
  await page.locator('[data-testid=sample-coffee]').tap();
  await page.waitForSelector('[data-testid=mtab-styles]', { timeout: 20000 });
  await waitStageReady(page);
  await page.evaluate(() => window.history.back());
  await page.waitForSelector('[data-testid=landing-pick]', { timeout: 6000 });
  await page.waitForFunction(() => !document.querySelector('.editor-mobile'), null, { timeout: 5000 });
  const overflowAfter = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflowAfter <= 1, `返回首页后不应出现横向滚动，当前溢出 ${overflowAfter}px`);
  console.log('  ✓ 移动端「首页」按钮与历史后退均回到首页');

  assert.deepEqual(errors, [], `移动端出现控制台错误：\n${errors.join('\n')}`);
  await context.close();
}

async function main() {
  ensureWebBuild();
  const browserPath = findBrowser();
  console.log(`[e2e] 浏览器: ${browserPath}`);
  console.log(`[e2e] 启动预览服务: ${BASE_URL}`);
  const server = startPreview();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumitone-e2e-'));
  let browser;
  try {
    await waitForServer(BASE_URL, server);
    browser = await chromium.launch({
      executablePath: browserPath,
      headless: true,
      args: ['--force-device-scale-factor=1', '--disable-features=msEdgeSidebarV2'],
    });
    console.log('[e2e] 桌面端（1440×900）');
    await runDesktop(browser, tmpDir);
    console.log('[e2e] 移动端（390×844）');
    await runMobile(browser, tmpDir);
    console.log('\n[e2e] 全部通过 ✓');
  } finally {
    if (browser) await browser.close().catch(() => {});
    stopPreview(server);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\n[e2e] 失败：', err && err.stack ? err.stack : err);
  process.exit(1);
});