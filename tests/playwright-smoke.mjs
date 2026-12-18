import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { EXAMPLES } from '../web/src/data/examples.js';

const APP_URL = process.env.APP_URL || 'http://localhost:5173';
const SCREENSHOT_DIR = path.resolve('docs/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const ERR_IDS = new Set(['hello-typo', 'break-undeclared']);

async function assertCleanPage(page, label) {
  const txt = await page.evaluate(() => document.body.innerText || '');
  assert.ok(!/\bundefined\b/.test(txt), `${label}: found "undefined" in visible page text`);
  assert.ok(!/\bNaN\b/.test(txt), `${label}: found "NaN" in visible page text`);
  assert.ok(!txt.includes('[local count'), `${label}: found leaked "[local count" fragment`);
  assert.ok(!/\bgoto\s*;/.test(txt), `${label}: found empty "goto ;" target`);
  return txt;
}

function countOccurrences(haystack, regex) {
  const matches = haystack.match(regex);
  return matches ? matches.length : 0;
}

async function selectExampleFromPopover(page, exTitle) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const trigger = page.locator('section[aria-label="Compiler insight summary"] button[aria-haspopup="dialog"]');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Choose an example program' });
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  await dialog.getByRole('button', { name: new RegExp(`^${exTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i') }).first().click();
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  // 1. Desktop (1280px) initial auto-compile load (Loop sum at -O0)
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await page.locator('#stage-results').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(
    () => {
      const txt = document.getElementById('stage-results')?.innerText || '';
      return txt.includes('bubble_sort:') || txt.includes('main:');
    },
    { timeout: 20000 }
  );
  // Wait briefly for lazy optimization summary bar counts (-O0..-Os)
  await page.waitForFunction(
    () => {
      const o0 = document.querySelector('[aria-label*="Optimization -O0"]');
      return o0 && /\b16\b/.test(o0.getAttribute('aria-label') || '');
    },
    { timeout: 20000 }
  );

  await assertCleanPage(page, 'desktop-home');

  // Step 3 rule: nothing appears more than twice in visible UI text
  const visibleUiText = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, window.NodeFilter.SHOW_TEXT);
    const chunks = [];
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || parent.closest('.sr-only')) continue;
      if (parent.offsetWidth === 0 && parent.offsetHeight === 0) continue;
      const val = node.nodeValue?.trim();
      if (val) chunks.push(val);
    }
    return chunks.join('\n');
  });

  const stageNameCount = countOccurrences(visibleUiText, /CPU words/gi);
  assert.ok(
    stageNameCount >= 1 && stageNameCount <= 2,
    `Expected active stage name "CPU words" <= 2 times, saw ${stageNameCount}`
  );
  const o0InstrCount = countOccurrences(visibleUiText, /\b16(?!\.\d)\b/g);
  assert.ok(
    o0InstrCount >= 1 && o0InstrCount <= 2,
    `Expected -O0 instruction count "16" <= 2 times on Loop sum -O0, saw ${o0InstrCount}`
  );
  console.log(`PASS nothing-more-than-twice (CPU words=${stageNameCount}, 16=${o0InstrCount})`);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-home.png'), fullPage: true });
  console.log('PASS saved docs/screenshots/desktop-home.png');

  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  assert.equal(desktopOverflow, false, 'Desktop 1280px horizontal overflow detected');

  // 2. Test Spotlight Tour + Esc close
  await page.getByRole('button', { name: 'Tour', exact: true }).click();
  await page.getByRole('dialog', { name: 'Guided 60-second spotlight tour' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Next →' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Guided 60-second spotlight tour' }).waitFor({ state: 'hidden' });
  console.log('PASS spotlight tour open, step, and Esc close');

  // 3. Test every example through the real UI popover & GCC compiler
  for (const ex of EXAMPLES) {
    await selectExampleFromPopover(page, ex.title);
    if (ERR_IDS.has(ex.id)) {
      await page.waitForFunction(
        () => /how to fix/i.test(document.getElementById('stage-results')?.innerText || ''),
        undefined,
        { timeout: 20000 }
      );
      const errTile = await page.locator('#stage-results').innerText();
      assert.match(errTile, /how to fix/i, `${ex.id}: missing "How to fix" hint`);
    } else {
      await page.waitForFunction(
        (title) => {
          const insight = document.querySelector('[aria-label="Compiler insight summary"]')?.innerText || '';
          const el = document.getElementById('stage-results')?.innerText || '';
          return insight.includes(title) && el.length > 0 && !el.includes('Compiling...') && !el.includes('Waking');
        },
        ex.title,
        { timeout: 20000 }
      );
    }
    await assertCleanPage(page, `example:${ex.id}`);
    console.log(`PASS compiled UI example: ${ex.id}`);
  }

  // 4. Switch to Bubble sort for Watch it run + Flow map + What changed + Passes screenshots
  await page.getByRole('button', { name: /\(05\)\s+CPU words/i }).click();
  await selectExampleFromPopover(page, 'Bubble sort');
  try {
    await page.waitForFunction(
      () => {
        const insight = document.querySelector('[aria-label="Compiler insight summary"]')?.innerText || '';
        const txt = document.getElementById('stage-results')?.innerText || '';
        return insight.includes('Bubble sort') && (txt.includes('bubble_sort:') || txt.includes('main:'));
      },
      undefined,
      { timeout: 20000 }
    );
  } catch (err) {
    const snapTxt = await page.locator('#stage-results').innerText();
    console.error('DEBUG Bubble sort #stage-results:', snapTxt.slice(0, 600));
    throw err;
  }

  // Watch it run array visualizer + Next change
  await page.getByRole('tab', { name: 'Watch it run' }).click();
  await page.getByRole('button', { name: 'Next change', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('button', { name: 'Next change', exact: true }).click();
  await page.waitForFunction(() => document.body.innerText.includes('Array: nums[]'), undefined, { timeout: 10000 });
  await assertCleanPage(page, 'watch-it-run');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-watch-run.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-watch-run.png');

  // Switch to -O3 via keyboard ']' / click for Flow map & What changed
  await page.getByRole('radio', { name: /Optimization -O3/i }).click();
  await page.waitForFunction(
    () => (document.querySelector('[aria-label="Compiler insight summary"]')?.innerText || '').includes('O3'),
    undefined,
    { timeout: 20000 }
  );

  await page.getByRole('tab', { name: 'Flow map' }).click();
  await page.waitForFunction(
    () => document.body.innerText.includes('At -O0:') && document.body.innerText.includes('At -O3:'),
    undefined,
    { timeout: 20000 }
  );
  const flowTxt = await assertCleanPage(page, 'flow-map');
  assert.ok(flowTxt.includes('At -O0:') && flowTxt.includes('At -O3:'), 'Missing two-level Flow map caption');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-flow-map.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-flow-map.png');

  await page.getByRole('tab', { name: 'What changed' }).click();
  await page.waitForFunction(
    () => /03 · solved in advance\?/i.test(document.body.innerText),
    undefined,
    { timeout: 20000 }
  );
  await assertCleanPage(page, 'what-changed');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-what-changed.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-what-changed.png');

  await page.getByRole('tab', { name: 'Passes' }).click();
  await page.waitForFunction(
    () => /code after/i.test(document.body.innerText),
    undefined,
    { timeout: 10000 }
  );
  await assertCleanPage(page, 'passes');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'desktop-passes.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/desktop-passes.png');

  // 5. Switch to Loop sum at -O0 and verify tablet (768px) and mobile (390px) responsive viewports
  await selectExampleFromPopover(page, 'Loop sum');
  await page.getByRole('radio', { name: /Optimization -O0/i }).click();
  await page.getByRole('tab', { name: 'Watch it run' }).click();
  await page.waitForFunction(
    () => {
      const txt = document.getElementById('stage-results')?.innerText || '';
      return txt.includes('bubble_sort:') || txt.includes('main:');
    },
    undefined,
    { timeout: 20000 }
  );

  // Tablet 768px
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(350);
  const tabletOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  assert.equal(tabletOverflow, false, 'Tablet 768px horizontal page overflow detected');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'tablet-home.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/tablet-home.png');

  // Mobile 390px
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  assert.equal(mobileOverflow, false, 'Mobile 390px horizontal page overflow detected');
  await assertCleanPage(page, 'mobile-home');
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'mobile-home.png'),
    fullPage: true
  });
  console.log('PASS saved docs/screenshots/mobile-home.png');

  assert.equal(pageErrors.length, 0, `Page errors detected: ${pageErrors.join(' | ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors detected: ${consoleErrors.join(' | ')}`);

  await browser.close();
  console.log('ALL PLAYWRIGHT SMOKE TESTS PASSED WITH 0 ERRORS');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
