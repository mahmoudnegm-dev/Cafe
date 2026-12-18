'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.ADMIN_USER = 'admin';
process.env.ADMIN_PASSWORD = 'test-password';

const { createApp } = require('../server/app');

let server;
let baseUrl;
let tmpDir;
let cookie = '';

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fresh-coffee-'));
  const app = createApp({ dataDir: tmpDir, dbPath: path.join(tmpDir, 'test.db') });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

after(() => {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function request(pathname, options = {}) {
  return fetch(baseUrl + pathname, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(options.headers || {})
    }
  });
}

async function menuItems() {
  const response = await request('/api/menu');
  const body = await response.json();
  return body.categories.flatMap((category) => category.items);
}

test('health endpoint answers', async () => {
  const response = await request('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
});

test('menu is seeded with priced categories', async () => {
  const response = await request('/api/menu');
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.ok(body.categories.length >= 5, 'expected at least five sections');
  for (const category of body.categories) {
    assert.ok(category.items.length > 0, category.name + ' should not be empty');
    for (const item of category.items) {
      assert.ok(Number.isInteger(item.price) && item.price > 0, item.name + ' needs a price');
    }
  }
});

test('an order is priced on the server and stored', async () => {
  const items = await menuItems();
  const coffee = items.find((item) => item.name === 'Espresso');
  const pastry = items.find((item) => item.name === 'Butter Croissant');

  const response = await request('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      customerName: 'Test Guest',
      phone: '01000000000',
      fulfilment: 'pickup',
      items: [
        { id: coffee.id, qty: 2 },
        { id: pastry.id, qty: 1 }
      ]
    })
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.match(body.code, /^FC-/);
  assert.equal(body.total, coffee.price * 2 + pastry.price);
  assert.equal(body.items.length, 2);
});

test('orders are validated', async () => {
  const empty = await request('/api/orders', {
    method: 'POST',
    body: JSON.stringify({ customerName: 'Test Guest', phone: '01000000000', fulfilment: 'pickup', items: [] })
  });
  assert.equal(empty.status, 400);

  const items = await menuItems();
  const badPhone = await request('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      customerName: 'Test Guest',
      phone: 'abc',
      fulfilment: 'pickup',
      items: [{ id: items[0].id, qty: 1 }]
    })
  });
  assert.equal(badPhone.status, 400);

  const dineInWithoutTable = await request('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      customerName: 'Test Guest',
      phone: '01000000000',
      fulfilment: 'dine-in',
      items: [{ id: items[0].id, qty: 1 }]
    })
  });
  assert.equal(dineInWithoutTable.status, 400);
});

test('a reservation is stored, and bad dates are refused', async () => {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const good = await request('/api/reservations', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Guest', phone: '01000000000', date: tomorrow, time: '19:30', partySize: 3 })
  });
  const body = await good.json();
  assert.equal(good.status, 201);
  assert.match(body.reference, /^R\d{4}$/);

  const past = await request('/api/reservations', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Guest', phone: '01000000000', date: '2020-01-01', time: '19:30', partySize: 2 })
  });
  assert.equal(past.status, 400);

  const tooMany = await request('/api/reservations', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Guest', phone: '01000000000', date: tomorrow, time: '19:30', partySize: 40 })
  });
  assert.equal(tooMany.status, 400);
});

test('contact messages are stored and validated', async () => {
  const good = await request('/api/messages', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Guest', email: 'guest@example.com', body: 'Do you roast decaf?' })
  });
  assert.equal(good.status, 201);

  const bad = await request('/api/messages', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Guest', email: 'not-an-email', body: 'Hello there' })
  });
  assert.equal(bad.status, 400);
});

test('admin routes are closed without a session', async () => {
  const response = await request('/api/admin/items');
  assert.equal(response.status, 401);
});

test('admin login rejects a wrong password', async () => {
  const response = await request('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'nope' })
  });
  assert.equal(response.status, 401);
});

test('admin can sign in and manage the menu', async () => {
  const login = await request('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'test-password' })
  });
  assert.equal(login.status, 200);
  const cookies = login.headers.getSetCookie();
  assert.ok(cookies.length > 0, 'expected a session cookie');
  cookie = cookies[0].split(';')[0];

  const created = await request('/api/admin/items', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Test Flat White',
      description: 'Added by the test suite',
      price: 95,
      categoryId: 1,
      available: true
    })
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();

  const list = await request('/api/menu');
  const body = await list.json();
  const names = body.categories.flatMap((category) => category.items.map((item) => item.name));
  assert.ok(names.includes('Test Flat White'), 'new item should appear on the public menu');

  const patched = await request('/api/admin/items/' + id, {
    method: 'PATCH',
    body: JSON.stringify({ price: 105, available: false })
  });
  assert.equal(patched.status, 200);

  const afterPatch = await (await request('/api/menu')).json();
  const stillThere = afterPatch.categories
    .flatMap((category) => category.items)
    .some((item) => item.id === id);
  assert.equal(stillThere, false, 'hidden items should leave the public menu');

  const removed = await request('/api/admin/items/' + id, { method: 'DELETE' });
  assert.equal(removed.status, 200);
});

test('admin sees orders, reservations and messages, and can move them forward', async () => {
  const orders = await (await request('/api/admin/orders')).json();
  assert.ok(orders.orders.length >= 1);
  const order = orders.orders[0];

  const moved = await request('/api/admin/orders/' + order.id, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'preparing' })
  });
  assert.equal(moved.status, 200);

  const badStatus = await request('/api/admin/orders/' + order.id, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'teleported' })
  });
  assert.equal(badStatus.status, 400);

  const reservations = await (await request('/api/admin/reservations')).json();
  assert.ok(reservations.reservations.length >= 1);
  const confirmed = await request('/api/admin/reservations/' + reservations.reservations[0].id, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'confirmed' })
  });
  assert.equal(confirmed.status, 200);

  const messages = await (await request('/api/admin/messages')).json();
  assert.ok(messages.messages.length >= 1);

  const overview = await (await request('/api/admin/overview')).json();
  assert.ok(overview.stats.menuItems > 0);
  assert.ok(overview.stats.ordersToday >= 1);
});

test('pages are served', async () => {
  for (const page of ['/', '/menu', '/about', '/gallery', '/reservations', '/contact', '/admin']) {
    const response = await request(page);
    assert.equal(response.status, 200, page + ' should render');
    const html = await response.text();
    assert.ok(html.includes('Fresh Coffee'), page + ' should be a Fresh Coffee page');
  }

  const missing = await request('/no-such-page');
  assert.equal(missing.status, 404);
});
