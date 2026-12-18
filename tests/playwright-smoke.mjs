import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { EXAMPLES } from '../web/src/data/examples.js';

const APP_URL = process.env.APP_URL || 'http://localhost:5173/';
const SCREENSHOT_DIR = path.resolve('docs/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const ERROR_EXAMPLES = new Set(['hello-typo', 'break-undeclared']);

async function assertCleanPage(page, label) {
  const txt = await page.locator('body').innerText();
  assert.ok(!/\bundefined\b/.test(txt), `${label}: found "undefined" in visible page text`);
  assert.ok(!/\bNaN\b/.test(txt), `${label}: found "NaN" in visible page text`);
  assert.ok(!txt.includes('[local count'), `${label}: found leaked "[local count" fragment`);
}

const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  // 1. Boot & check initial Loop sum compile + sticky stats + SpeedBars
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('header');
  await page.waitForFunction(
    () =>
      /\b\d+\s+B\b/.test(document.body.innerText) &&
      /\b\d+\s+instr\b/.test(document.body.innerText),
    { timeout: 20000 }
  );
  await assertCleanPage(page, 'desktop-home');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-home.png'), fullPage: true });
  console.log('PASS saved docs/screenshots/desktop-home.png');

  // Check Desktop horizontal overflow = false
  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  assert.equal(desktopOverflow, false, 'Desktop 1280px horizontal overflow detected');

  // 2. Compile EVERY example via the UI dropdown and inspect tabs / error tiles
  for (const ex of EXAMPLES) {
    await page.selectOption('select[aria-label="Choose example program"]', ex.id);
    if (ERROR_EXAMPLES.has(ex.id)) {
      await page.waitForSelector('[role="alert"]', { timeout: 15000 });
      const errTile = await page.locator('[role="alert"]').innerText();
      assert.ok(errTile.includes('How to fix'), `${ex.id}: missing "How to fix" hint`);
    } else {
      await page.waitForFunction(
        () =>
          !document.body.innerText.includes('Compiling...') &&
          /\b\d+\s+instructions\b/.test(document.body.innerText),
        { timeout: 20000 }
      );
    }
    await assertCleanPage(page, `example:${ex.id}`);
    console.log(`PASS compiled UI example: ${ex.id}`);
  }

  // 3. Switch back to Bubble sort for Watch it run + Flow map + What changed? + Passes screenshots
  await page.selectOption('select[aria-label="Choose example program"]', 'bubble-sort');
  await page.waitForFunction(
    () => document.body.innerText.includes('Array: nums[]'),
    { timeout: 15000 }
  );
  // Step forward so comparisons counter updates
  await page.getByRole('button', { name: 'Next change', exact: true }).click();
  await page.waitForTimeout(300);
  await assertCleanPage(page, 'watch-it-run');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-watch-run.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-watch-run.png');

  // Flow map on Loop sum at -O3 (compare -O0 vs -O3)
  await page.selectOption('select[aria-label="Choose example program"]', 'loop-sum');
  await page.getByRole('radio', { name: '-O3' }).click();
  await page.waitForFunction(
    () => document.body.innerText.includes('at -O3'),
    { timeout: 15000 }
  );
  await page.getByRole('tab', { name: 'Flow map' }).click();
  await page.waitForSelector('svg', { timeout: 15000 });
  await page.waitForTimeout(500);
  await assertCleanPage(page, 'flow-map');
  const flowTxt = await page.locator('main').innerText();
  assert.ok(flowTxt.includes('At -O0:') && flowTxt.includes('At -O3:'), 'Missing two-level Flow map caption');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-flow-map.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-flow-map.png');

  // What changed? tab
  await page.getByRole('tab', { name: 'What changed?' }).click();
  await page.waitForFunction(
    () => document.body.innerText.includes('Yes (55)'),
    { timeout: 15000 }
  );
  await assertCleanPage(page, 'what-changed');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-what-changed.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-what-changed.png');

  // Optimizer step by step tab
  await page.getByRole('tab', { name: 'Optimizer step by step' }).click();
  await page.waitForFunction(
    () => document.body.innerText.includes('Step 1 /'),
    { timeout: 15000 }
  );
  await assertCleanPage(page, 'passes');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-passes.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-passes.png');

  // Debug panel check via ?debug=1
  await page.goto(`${APP_URL}?debug=1`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[aria-label="Compiler debug panel"]', { timeout: 15000 });
  const dbgText = await page.locator('[aria-label="Compiler debug panel"]').innerText();
  assert.ok(dbgText.includes('DEBUG PANEL (?debug=1)'), 'Missing debug panel on ?debug=1');
  console.log('PASS ?debug=1 panel');

  // 4. Mobile 390px viewport check + screenshots
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(
    () => /\b\d+\s+instructions\b/.test(document.body.innerText),
    { timeout: 20000 }
  );
  await assertCleanPage(page, 'mobile-home');
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  assert.equal(mobileOverflow, false, 'Mobile 390px horizontal overflow detected');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'mobile-home.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/mobile-home.png');

  await page.getByRole('tab', { name: 'Flow map' }).click();
  await page.waitForSelector('svg', { timeout: 15000 });
  await page.waitForTimeout(400);
  const mobileFlowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  assert.equal(mobileFlowOverflow, false, 'Mobile 390px Flow map horizontal overflow detected');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'mobile-flow-map.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/mobile-flow-map.png');

  assert.equal(consoleErrors.length, 0, `Console errors encountered: ${consoleErrors.join(' | ')}`);
  assert.equal(pageErrors.length, 0, `Uncaught page errors encountered: ${pageErrors.join(' | ')}`);
  console.log('ALL PLAYWRIGHT SMOKE TESTS PASSED');
} finally {
  await browser.close();
}
