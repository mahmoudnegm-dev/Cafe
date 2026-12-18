/**
 * Captures the screenshots used in the README, and checks that no page
 * overflows horizontally on a phone-sized screen.
 *
 *   npm start            # in one terminal
 *   npm run shots        # in another
 *
 * Set CHROME_PATH if Chrome is not in a standard place, and BASE_URL if the
 * site is not on http://localhost:3000.
 */
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.join(process.cwd(), 'docs', 'screenshots');
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'freshcoffee2026';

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

const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1.5 };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const settle = async (page) => {
  await page.evaluate(async () => {
    document.querySelectorAll('[data-reveal]').forEach((node) => node.classList.add('is-visible'));
    // Full-page captures do not scroll, so lazy images never load on their own.
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
      img.loading = 'eager';
    });
    await Promise.all(
      [...document.images].map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            })
      )
    );
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
};

const overflowCheck = (page) =>
  page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));

fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1.5', '--hide-scrollbars']
});

const problems = [];

async function shoot(name, url, viewport, options = {}) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.goto(BASE + url, { waitUntil: 'networkidle2' });
  await settle(page);
  if (options.before) await options.before(page);

  const size = await overflowCheck(page);
  if (size.scrollWidth > size.innerWidth + 1) {
    problems.push(`${url} at ${viewport.width}px scrolls sideways (${size.scrollWidth} > ${size.innerWidth})`);
  }

  await page.screenshot({
    path: path.join(OUT, name + '.jpg'),
    type: 'jpeg',
    quality: 86,
    fullPage: Boolean(options.fullPage)
  });
  console.log('captured', name, size.scrollWidth > size.innerWidth + 1 ? '(overflow!)' : '');
  await page.close();
}

await shoot('home-hero', '/', DESKTOP);
await shoot('home-desktop', '/', DESKTOP, { fullPage: true });
await shoot('menu-desktop', '/menu', DESKTOP, { fullPage: true });
await shoot('about-desktop', '/about', DESKTOP, { fullPage: true });
await shoot('gallery-desktop', '/gallery', DESKTOP, { fullPage: true });
await shoot('reservations-desktop', '/reservations', DESKTOP, { fullPage: true });
await shoot('contact-desktop', '/contact', DESKTOP, { fullPage: true });
await shoot('mobile-home', '/', MOBILE, { fullPage: true });
await shoot('mobile-menu', '/menu', MOBILE, { fullPage: false });

// The order drawer with two items in the cart.
await shoot('mobile-cart', '/menu', MOBILE, {
  before: async (page) => {
    await page.evaluate(() => {
      localStorage.setItem(
        'fc_cart',
        JSON.stringify([
          { id: 1, name: 'Espresso', price: 45, qty: 2 },
          { id: 3, name: 'Butter Croissant', price: 65, qty: 1 }
        ])
      );
    });
    await page.reload({ waitUntil: 'networkidle2' });
    await settle(page);
    await page.click('[data-cart-open]');
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
});

// Admin dashboard: sign in, then capture the overview and the orders board.
const admin = await browser.newPage();
await admin.setViewport(DESKTOP);
await admin.goto(BASE + '/admin', { waitUntil: 'networkidle2' });
await admin.type('#admin-user', ADMIN_USER);
await admin.type('#admin-pass', ADMIN_PASSWORD);
await admin.click('[data-login-form] button[type="submit"]');
await admin.waitForSelector('[data-panels] .stats', { timeout: 15000 });
await new Promise((resolve) => setTimeout(resolve, 600));
await admin.screenshot({ path: path.join(OUT, 'admin-overview.jpg'), type: 'jpeg', quality: 86 });
console.log('captured admin-overview');

await admin.click('[data-view="orders"]');
await new Promise((resolve) => setTimeout(resolve, 800));
await admin.screenshot({ path: path.join(OUT, 'admin-orders.jpg'), type: 'jpeg', quality: 86 });
console.log('captured admin-orders');

await admin.click('[data-view="menu"]');
await new Promise((resolve) => setTimeout(resolve, 800));
await admin.screenshot({ path: path.join(OUT, 'admin-menu.jpg'), type: 'jpeg', quality: 86, fullPage: true });
console.log('captured admin-menu');

const mobileAdmin = await browser.newPage();
await mobileAdmin.setViewport(MOBILE);
await mobileAdmin.goto(BASE + '/admin', { waitUntil: 'networkidle2' });
await mobileAdmin.type('#admin-user', ADMIN_USER);
await mobileAdmin.type('#admin-pass', ADMIN_PASSWORD);
await mobileAdmin.evaluate(() => document.querySelector('[data-login-form]').requestSubmit());
await mobileAdmin.waitForSelector('[data-panels] .stats', { timeout: 15000 });
const adminSize = await overflowCheck(mobileAdmin);
if (adminSize.scrollWidth > adminSize.innerWidth + 1) {
  problems.push(`/admin at 390px scrolls sideways (${adminSize.scrollWidth} > ${adminSize.innerWidth})`);
}
await mobileAdmin.screenshot({ path: path.join(OUT, 'mobile-admin.jpg'), type: 'jpeg', quality: 86 });
console.log('captured mobile-admin');
await mobileAdmin.close();
await admin.close();

await browser.close();

if (problems.length) {
  console.error('\nLayout problems:');
  problems.forEach((problem) => console.error(' - ' + problem));
  process.exitCode = 1;
} else {
  console.log('\nNo horizontal overflow on any page.');
}
