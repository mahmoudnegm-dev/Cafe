/**
 * End-to-end check in a real browser: place an order, book a table, send a
 * message, add a menu item from the admin, and make sure nothing overflows on
 * a phone-sized screen.
 *
 *   npm start            # in one terminal
 *   npm run ui-check     # in another
 */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'freshcoffee2026';
const MOBILE = { width: 390, height: 844, isMobile: true, hasTouch: true };

const candidates = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);

const executablePath = candidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) {
  console.error('Chrome not found. Set CHROME_PATH to your Chrome binary.');
  process.exit(1);
}

const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
};

const browser = await puppeteer.launch({
  executablePath,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars']
});

const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
page.on('pageerror', (error) => check('no page errors: ' + error.message, false));

// ------------------------------------------------------------------- order
await page.goto(BASE + '/menu', { waitUntil: 'networkidle2' });
await page.waitForSelector('[data-add]');
const addButtons = await page.$$('[data-add]');
await addButtons[0].click();
await addButtons[0].click();
await addButtons[3].click();
await page.waitForSelector('[data-cart-count]:not([hidden])');

const badge = await page.$eval('[data-cart-count]', (node) => node.textContent.trim());
check('cart badge counts the items', badge === '3', 'badge = ' + badge);

await page.click('[data-cart-open]');
await page.waitForSelector('[data-checkout]');
const total = await page.$eval('.totals strong', (node) => node.textContent.trim());
check('drawer shows a total', /EGP$/.test(total), total);

await page.type('#co-name', 'UI Check Guest');
await page.type('#co-phone', '01000000001');
await page.type('#co-note', 'Placed by the automated browser check');
await page.click('[data-checkout] button[type="submit"]');
await page.waitForFunction(() => document.body.innerText.includes('We have it.'), { timeout: 15000 });
const orderText = await page.evaluate(() => document.querySelector('[data-cart-lines]').innerText);
check('order confirmation with a code', /FC-[A-Z0-9]{6}/.test(orderText), orderText.split('\n')[0]);

// -------------------------------------------------------------- reservation
await page.goto(BASE + '/reservations', { waitUntil: 'networkidle2' });
await page.type('#res-name', 'UI Check Guest');
await page.type('#res-phone', '01000000001');
await page.select('#res-party', '4');
await page.select('#res-time', '20:00');
await page.click('[data-reserve-form] button[type="submit"]');
await page.waitForFunction(() => document.body.innerText.includes('Table requested.'), { timeout: 15000 });
const reservationText = await page.evaluate(() => document.querySelector('[data-reserve-form]').innerText);
check('reservation confirmed on screen', /R\d{4}/.test(reservationText));

// ------------------------------------------------------------------ message
await page.goto(BASE + '/contact', { waitUntil: 'networkidle2' });
await page.type('#msg-name', 'UI Check Guest');
await page.type('#msg-email', 'ui-check@example.com');
await page.type('#msg-body', 'Sent by the automated browser check.');
await page.click('[data-contact-form] button[type="submit"]');
await page.waitForFunction(() => document.body.innerText.includes('Message sent'), { timeout: 15000 });
check('contact message sent', true);

// -------------------------------------------------------------------- admin
await page.goto(BASE + '/admin', { waitUntil: 'networkidle2' });
await page.type('#admin-user', ADMIN_USER);
await page.type('#admin-pass', ADMIN_PASSWORD);
await page.click('[data-login-form] button[type="submit"]');
await page.waitForSelector('[data-panels] .stats', { timeout: 15000 });
const stats = await page.evaluate(() => document.querySelector('[data-panels] .stats').innerText);
check('dashboard shows today\'s activity', /ORDERS TODAY/.test(stats));

await page.click('[data-view="menu"]');
await page.waitForSelector('[data-new-item]');
await page.click('[data-new-item]');
await page.waitForSelector('[data-item-modal].is-open');
await page.type('#item-name', 'UI Check Lemonade');
await page.type('#item-desc', 'Added by the browser check, removed right after.');
await page.type('#item-price', '70');
await page.click('[data-item-form] button[type="submit"]');
await page.waitForFunction(() => document.body.innerText.includes('UI Check Lemonade'), { timeout: 15000 });
check('new item appears in the admin list', true);

const publicMenu = await (await fetch(BASE + '/api/menu')).json();
const onMenu = publicMenu.categories
  .flatMap((category) => category.items)
  .some((item) => item.name === 'UI Check Lemonade');
check('new item appears on the public menu', onMenu);

page.on('dialog', (dialog) => dialog.accept());
const deleted = await page.evaluate(async () => {
  const response = await fetch('/api/admin/items');
  const data = await response.json();
  const item = data.items.find((entry) => entry.name === 'UI Check Lemonade');
  if (!item) return 'not-found';
  const removal = await fetch('/api/admin/items/' + item.id, { method: 'DELETE', credentials: 'same-origin' });
  return removal.ok ? 'deleted' : 'failed';
});
check('test item cleaned up', deleted === 'deleted', deleted);

// ---------------------------------------------------------------- mobile fit
for (const width of [360, 390, 430]) {
  await page.setViewport({ width, height: 844, isMobile: true, hasTouch: true });
  for (const path of ['/', '/menu', '/about', '/gallery', '/reservations', '/contact', '/admin']) {
    await page.goto(BASE + path, { waitUntil: 'networkidle2' });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const size = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      view: window.innerWidth
    }));
    check(`${path} fits at ${width}px`, size.scroll <= size.view + 1, `${size.scroll} vs ${size.view}`);
  }
}

await browser.close();

const failures = results.filter((entry) => !entry.ok);
console.log('\n' + (results.length - failures.length) + '/' + results.length + ' checks passed');
if (failures.length) process.exitCode = 1;
