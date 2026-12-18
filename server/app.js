'use strict';

const path = require('node:path');
const express = require('express');
const bcrypt = require('bcryptjs');

const { openDb, seed } = require('./db');
const { createAuth, parseCookies, COOKIE_NAME } = require('./auth');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ORDER_STATUSES = ['new', 'preparing', 'ready', 'completed', 'cancelled'];
const RESERVATION_STATUSES = ['pending', 'confirmed', 'seated', 'cancelled'];
const OPENING_HOUR = 8;
const CLOSING_HOUR = 24;

function createApp(options = {}) {
  const dataDir = options.dataDir || process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(dataDir, 'cafe.db');
  const db = openDb(dbPath);
  const created = seed(db);
  const auth = createAuth(dataDir);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // ---------------------------------------------------------------- helpers

  const clean = (value, max = 500) => {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, max);
  };

  const isPhone = (value) => /^[+]?[\d][\d\s-]{6,19}$/.test(value);

  const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

  const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

  const todayIso = () => {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  };

  const newOrderCode = () =>
    'FC-' + Date.now().toString(36).slice(-4).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();

  const fail = (res, status, message) => res.status(status).json({ error: message });

  const publicItem = (row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    price: row.price,
    image: row.image,
    category: row.category_slug,
    categoryName: row.category_name,
    available: Boolean(row.is_available),
    signature: Boolean(row.is_signature)
  });

  // Simple in-memory guard so the login form cannot be brute forced.
  const loginAttempts = new Map();
  const loginLimiter = (req, res, next) => {
    const key = req.ip || 'unknown';
    const entry = loginAttempts.get(key) || { count: 0, reset: Date.now() + 10 * 60 * 1000 };
    if (Date.now() > entry.reset) {
      entry.count = 0;
      entry.reset = Date.now() + 10 * 60 * 1000;
    }
    if (entry.count >= 10) {
      return fail(res, 429, 'Too many attempts. Try again in a few minutes.');
    }
    loginAttempts.set(key, entry);
    req.loginEntry = entry;
    next();
  };

  const requireAdmin = (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const payload = auth.verify(cookies[COOKIE_NAME] || bearer);
    if (!payload) return fail(res, 401, 'Please sign in to continue.');
    req.admin = payload;
    next();
  };

  // ------------------------------------------------------------ public api

  app.get('/api/health', (req, res) => res.json({ ok: true, uptime: Math.round(process.uptime()) }));

  app.get('/api/menu', (req, res) => {
    const rows = db
      .prepare(
        `SELECT i.*, c.slug AS category_slug, c.name AS category_name, c.blurb AS category_blurb
           FROM items i
           JOIN categories c ON c.id = i.category_id
          ORDER BY c.position, i.position, i.name`
      )
      .all();

    const categories = [];
    for (const row of rows) {
      let category = categories.find((entry) => entry.slug === row.category_slug);
      if (!category) {
        category = { slug: row.category_slug, name: row.category_name, blurb: row.category_blurb, items: [] };
        categories.push(category);
      }
      if (row.is_available) category.items.push(publicItem(row));
    }
    res.json({ currency: 'EGP', categories });
  });

  app.post('/api/orders', (req, res) => {
    const body = req.body || {};
    const customerName = clean(body.customerName, 60);
    const phone = clean(body.phone, 20);
    const fulfilment = body.fulfilment === 'dine-in' ? 'dine-in' : body.fulfilment === 'pickup' ? 'pickup' : '';
    const tableNo = clean(body.tableNo, 10);
    const note = clean(body.note, 240);
    const lines = Array.isArray(body.items) ? body.items : [];

    if (customerName.length < 2) return fail(res, 400, 'Please enter your name.');
    if (!isPhone(phone)) return fail(res, 400, 'Please enter a phone number we can reach you on.');
    if (!fulfilment) return fail(res, 400, 'Choose pickup or dine-in.');
    if (fulfilment === 'dine-in' && !tableNo) return fail(res, 400, 'Add your table number for dine-in orders.');
    if (!lines.length) return fail(res, 400, 'Your cart is empty.');
    if (lines.length > 40) return fail(res, 400, 'That is more than one order can hold.');

    const getItem = db.prepare('SELECT id, name, price, is_available FROM items WHERE id = ?');
    const prepared = [];

    for (const line of lines) {
      const id = Number(line && line.id);
      const qty = Number(line && line.qty);
      if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 20) {
        return fail(res, 400, 'One of the items in your cart is not valid.');
      }
      const item = getItem.get(id);
      if (!item) return fail(res, 400, 'One of the items is no longer on the menu.');
      if (!item.is_available) return fail(res, 400, item.name + ' is sold out today.');
      prepared.push({ item, qty });
    }

    const subtotal = prepared.reduce((sum, line) => sum + line.item.price * line.qty, 0);
    const code = newOrderCode();

    const insertOrder = db.prepare(`
      INSERT INTO orders (code, customer_name, phone, fulfilment, table_no, note, subtotal, total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertLine = db.prepare(`
      INSERT INTO order_items (order_id, item_id, name, unit_price, qty, line_total)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const orderId = db.transaction(() => {
      const info = insertOrder.run(
        code,
        customerName,
        phone,
        fulfilment,
        fulfilment === 'dine-in' ? tableNo : null,
        note || null,
        subtotal,
        subtotal
      );
      for (const line of prepared) {
        insertLine.run(
          info.lastInsertRowid,
          line.item.id,
          line.item.name,
          line.item.price,
          line.qty,
          line.item.price * line.qty
        );
      }
      return info.lastInsertRowid;
    })();

    res.status(201).json({
      code,
      id: orderId,
      total: subtotal,
      currency: 'EGP',
      fulfilment,
      items: prepared.map((line) => ({
        name: line.item.name,
        qty: line.qty,
        price: line.item.price
      })),
      message: 'Order received. We start it as soon as you confirm at the bar.'
    });
  });

  app.post('/api/reservations', (req, res) => {
    const body = req.body || {};
    const name = clean(body.name, 60);
    const phone = clean(body.phone, 20);
    const date = clean(body.date, 10);
    const time = clean(body.time, 5);
    const partySize = Number(body.partySize);
    const note = clean(body.note, 240);

    if (name.length < 2) return fail(res, 400, 'Please enter your name.');
    if (!isPhone(phone)) return fail(res, 400, 'Please enter a phone number we can reach you on.');
    if (!isDate(date)) return fail(res, 400, 'Pick a date for your visit.');
    if (date < todayIso()) return fail(res, 400, 'That date has already passed.');
    if (!isTime(time)) return fail(res, 400, 'Pick a time for your visit.');
    const hour = Number(time.slice(0, 2));
    if (hour < OPENING_HOUR || hour >= CLOSING_HOUR) {
      return fail(res, 400, 'We take bookings between 08:00 and 23:30.');
    }
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 12) {
      return fail(res, 400, 'Tables seat between 1 and 12 guests. For a bigger group, message us.');
    }

    const taken = db
      .prepare(
        `SELECT COUNT(*) AS n FROM reservations
          WHERE date = ? AND time = ? AND status IN ('pending', 'confirmed')`
      )
      .get(date, time).n;
    if (taken >= 6) {
      return fail(res, 409, 'That sitting is fully booked. Try a different time.');
    }

    const info = db
      .prepare('INSERT INTO reservations (name, phone, date, time, party_size, note) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name, phone, date, time, partySize, note || null);

    res.status(201).json({
      id: Number(info.lastInsertRowid),
      reference: 'R' + String(info.lastInsertRowid).padStart(4, '0'),
      date,
      time,
      partySize,
      message: 'Table request received. We confirm every booking by phone.'
    });
  });

  app.post('/api/messages', (req, res) => {
    const body = req.body || {};
    const name = clean(body.name, 60);
    const email = clean(body.email, 120);
    const text = clean(body.body, 900);

    if (name.length < 2) return fail(res, 400, 'Please enter your name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return fail(res, 400, 'That email does not look right.');
    if (text.length < 5) return fail(res, 400, 'Tell us a little more.');

    db.prepare('INSERT INTO messages (name, email, body) VALUES (?, ?, ?)').run(name, email, text);
    res.status(201).json({ message: 'Message sent. We answer within a day.' });
  });

  // ------------------------------------------------------------- admin api

  app.post('/api/admin/login', loginLimiter, (req, res) => {
    const username = clean((req.body || {}).username, 40);
    const password = typeof (req.body || {}).password === 'string' ? req.body.password : '';
    const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);

    if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
      req.loginEntry.count += 1;
      return fail(res, 401, 'Wrong username or password.');
    }

    loginAttempts.delete(req.ip || 'unknown');
    res.cookie(COOKIE_NAME, auth.sign(admin), {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: auth.maxAgeMs,
      path: '/'
    });
    res.json({ username: admin.username });
  });

  app.post('/api/admin/logout', (req, res) => {
    res.clearCookie(COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/admin/session', requireAdmin, (req, res) => {
    res.json({ username: req.admin.username });
  });

  app.get('/api/admin/overview', requireAdmin, (req, res) => {
    const day = todayIso();
    const stats = {
      ordersToday: db.prepare("SELECT COUNT(*) AS n FROM orders WHERE date(created_at) = date('now')").get().n,
      revenueToday: db.prepare("SELECT COALESCE(SUM(total), 0) AS n FROM orders WHERE date(created_at) = date('now') AND status != 'cancelled'").get().n,
      openOrders: db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status IN ('new', 'preparing', 'ready')").get().n,
      reservationsToday: db.prepare("SELECT COUNT(*) AS n FROM reservations WHERE date = ? AND status IN ('pending', 'confirmed')").get(day).n,
      unreadMessages: db.prepare('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0').get().n,
      menuItems: db.prepare('SELECT COUNT(*) AS n FROM items').get().n
    };

    const recentOrders = db
      .prepare('SELECT id, code, customer_name, fulfilment, total, status, created_at FROM orders ORDER BY id DESC LIMIT 6')
      .all();
    const nextReservations = db
      .prepare(
        `SELECT id, name, phone, date, time, party_size, status FROM reservations
          WHERE date >= ? AND status IN ('pending', 'confirmed')
          ORDER BY date, time LIMIT 6`
      )
      .all(day);

    res.json({ stats, recentOrders, nextReservations });
  });

  app.get('/api/admin/items', requireAdmin, (req, res) => {
    const rows = db
      .prepare(
        `SELECT i.*, c.name AS category_name, c.slug AS category_slug
           FROM items i JOIN categories c ON c.id = i.category_id
          ORDER BY c.position, i.position, i.name`
      )
      .all();
    res.json({
      categories: db.prepare('SELECT id, slug, name FROM categories ORDER BY position').all(),
      items: rows.map((row) => ({ ...publicItem(row), id: row.id, position: row.position }))
    });
  });

  app.post('/api/admin/items', requireAdmin, (req, res) => {
    const body = req.body || {};
    const name = clean(body.name, 80);
    const description = clean(body.description, 300);
    const price = Number(body.price);
    const categoryId = Number(body.categoryId);
    const image = clean(body.image, 120) || null;
    const isAvailable = body.available === false ? 0 : 1;
    const isSignature = body.signature ? 1 : 0;

    if (name.length < 2) return fail(res, 400, 'Give the item a name.');
    if (!Number.isInteger(price) || price < 0 || price > 100000) return fail(res, 400, 'Price must be a whole number.');
    const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
    if (!category) return fail(res, 400, 'Pick a menu section.');

    const position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS n FROM items WHERE category_id = ?').get(categoryId).n;
    const info = db
      .prepare(
        `INSERT INTO items (category_id, name, description, price, image, is_available, is_signature, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(categoryId, name, description, price, image, isAvailable, isSignature, position);

    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  app.patch('/api/admin/items/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) return fail(res, 404, 'Item not found.');

    const body = req.body || {};
    const next = {
      name: body.name === undefined ? existing.name : clean(body.name, 80),
      description: body.description === undefined ? existing.description : clean(body.description, 300),
      price: body.price === undefined ? existing.price : Number(body.price),
      category_id: body.categoryId === undefined ? existing.category_id : Number(body.categoryId),
      image: body.image === undefined ? existing.image : clean(body.image, 120) || null,
      is_available: body.available === undefined ? existing.is_available : body.available ? 1 : 0,
      is_signature: body.signature === undefined ? existing.is_signature : body.signature ? 1 : 0
    };

    if (next.name.length < 2) return fail(res, 400, 'Give the item a name.');
    if (!Number.isInteger(next.price) || next.price < 0 || next.price > 100000) {
      return fail(res, 400, 'Price must be a whole number.');
    }
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(next.category_id)) {
      return fail(res, 400, 'Pick a menu section.');
    }

    db.prepare(
      `UPDATE items SET name = ?, description = ?, price = ?, category_id = ?, image = ?, is_available = ?, is_signature = ?
        WHERE id = ?`
    ).run(next.name, next.description, next.price, next.category_id, next.image, next.is_available, next.is_signature, id);

    res.json({ ok: true });
  });

  app.delete('/api/admin/items/:id', requireAdmin, (req, res) => {
    const info = db.prepare('DELETE FROM items WHERE id = ?').run(Number(req.params.id));
    if (!info.changes) return fail(res, 404, 'Item not found.');
    res.json({ ok: true });
  });

  app.get('/api/admin/orders', requireAdmin, (req, res) => {
    const status = clean(req.query.status, 20);
    const where = ORDER_STATUSES.includes(status) ? 'WHERE o.status = ?' : '';
    const rows = db
      .prepare(
        `SELECT o.*, COUNT(oi.id) AS line_count, COALESCE(SUM(oi.qty), 0) AS item_count
           FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
           ${where}
          GROUP BY o.id
          ORDER BY o.id DESC
          LIMIT 100`
      )
      .all(...(where ? [status] : []));

    const lineStmt = db.prepare('SELECT name, qty, unit_price, line_total FROM order_items WHERE order_id = ?');
    res.json({
      orders: rows.map((row) => ({
        id: row.id,
        code: row.code,
        customerName: row.customer_name,
        phone: row.phone,
        fulfilment: row.fulfilment,
        tableNo: row.table_no,
        note: row.note,
        total: row.total,
        status: row.status,
        createdAt: row.created_at,
        items: lineStmt.all(row.id)
      }))
    });
  });

  app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
    const status = clean((req.body || {}).status, 20);
    if (!ORDER_STATUSES.includes(status)) return fail(res, 400, 'Unknown order status.');
    const info = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, Number(req.params.id));
    if (!info.changes) return fail(res, 404, 'Order not found.');
    res.json({ ok: true, status });
  });

  app.get('/api/admin/reservations', requireAdmin, (req, res) => {
    const rows = db.prepare('SELECT * FROM reservations ORDER BY date DESC, time DESC LIMIT 200').all();
    res.json({
      reservations: rows.map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        date: row.date,
        time: row.time,
        partySize: row.party_size,
        note: row.note,
        status: row.status,
        createdAt: row.created_at
      }))
    });
  });

  app.patch('/api/admin/reservations/:id', requireAdmin, (req, res) => {
    const status = clean((req.body || {}).status, 20);
    if (!RESERVATION_STATUSES.includes(status)) return fail(res, 400, 'Unknown reservation status.');
    const info = db.prepare('UPDATE reservations SET status = ? WHERE id = ?').run(status, Number(req.params.id));
    if (!info.changes) return fail(res, 404, 'Reservation not found.');
    res.json({ ok: true, status });
  });

  app.get('/api/admin/messages', requireAdmin, (req, res) => {
    const rows = db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 100').all();
    res.json({
      messages: rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        body: row.body,
        isRead: Boolean(row.is_read),
        createdAt: row.created_at
      }))
    });
  });

  app.patch('/api/admin/messages/:id', requireAdmin, (req, res) => {
    const isRead = (req.body || {}).isRead !== false;
    const info = db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').run(isRead ? 1 : 0, Number(req.params.id));
    if (!info.changes) return fail(res, 404, 'Message not found.');
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- static

  app.use(
    express.static(PUBLIC_DIR, {
      extensions: ['html'],
      setHeaders(res, filePath) {
        if (/[\\/](img|fonts)[\\/]/.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=604800');
        }
      }
    })
  );

  app.use('/api', (req, res) => fail(res, 404, 'Not found.'));

  app.use((req, res) => {
    res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  });

  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    fail(res, 500, 'Something went wrong on our side.');
  });

  app.locals.db = db;
  app.locals.createdAdmin = created;
  return app;
}

module.exports = { createApp };
