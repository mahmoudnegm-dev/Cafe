'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  slug      TEXT NOT NULL UNIQUE,
  name      TEXT NOT NULL,
  blurb     TEXT,
  position  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id  INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  description  TEXT,
  price        INTEGER NOT NULL CHECK (price >= 0),
  image        TEXT,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_signature INTEGER NOT NULL DEFAULT 0,
  position     INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  phone         TEXT NOT NULL,
  fulfilment    TEXT NOT NULL CHECK (fulfilment IN ('pickup', 'dine-in')),
  table_no      TEXT,
  note          TEXT,
  subtotal      INTEGER NOT NULL,
  total         INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'preparing', 'ready', 'completed', 'cancelled')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id    INTEGER REFERENCES items(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  qty        INTEGER NOT NULL CHECK (qty > 0),
  line_total INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  date       TEXT NOT NULL,
  time       TEXT NOT NULL,
  party_size INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 20),
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending', 'confirmed', 'seated', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  body       TEXT NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_items_category ON items(category_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_reservations_date ON reservations(date, time);
`;

// The menu the cafe opens with. Prices are in EGP.
const MENU = [
  {
    slug: 'espresso',
    name: 'Espresso bar',
    blurb: 'Pulled on a double, every shot weighed and timed.',
    items: [
      ['Espresso', 'Our house blend, pulled short. Cocoa, dried fig, a clean bitter finish.', 45, 'menu-espresso.webp', 1],
      ['Cortado', 'Equal parts espresso and steamed milk in a small glass.', 70, null, 0],
      ['Cappuccino', 'Double shot, velvet foam, a dusting of cocoa on request.', 80, null, 0],
      ['Flat White', 'Silky microfoam poured over a double shot. Our most ordered cup.', 85, null, 0],
      ['Cafe Latte', 'Long, milky and mellow. Hot or iced.', 85, null, 0],
      ['Spanish Latte', 'Sweetened condensed milk, double shot, your choice of hot or iced.', 95, null, 0],
      ['Mocha', 'Espresso, dark chocolate and steamed milk.', 100, null, 0],
      ['Turkish Coffee', 'Ground fine and brewed slow. Cardamom on request.', 45, null, 0]
    ]
  },
  {
    slug: 'brew',
    name: 'Brew bar',
    blurb: 'Filter coffee brewed to order. Ask what is on the bar today.',
    items: [
      ['V60 Pour Over', 'A single origin, brewed by the cup. Takes four minutes and it is worth it.', 90, 'about-beans.webp', 0],
      ['Chemex for Two', 'The same coffee, brewed longer and shared.', 130, null, 0],
      ['Cold Brew', 'Steeped eighteen hours, served over one big rock.', 95, 'gallery-05.webp', 0],
      ['Iced Latte', 'Double shot over milk and ice. The summer default.', 90, 'menu-iced.webp', 1],
      ['Iced Spanish Latte', 'Condensed milk, espresso, ice.', 100, null, 0],
      ['Frappe', 'Blended with ice and finished with cocoa.', 110, null, 0],
      ['Affogato', 'Vanilla gelato, drowned in a double shot.', 95, null, 0]
    ]
  },
  {
    slug: 'bakery',
    name: 'Bakery',
    blurb: 'Baked in house every morning. When it is gone, it is gone.',
    items: [
      ['Butter Croissant', 'Laminated over three days, baked at seven.', 65, 'menu-croissant.webp', 1],
      ['Almond Croissant', 'Filled with frangipane, showered with sugar.', 80, null, 0],
      ['Pain au Chocolat', 'Two batons of dark chocolate.', 75, null, 0],
      ['Cinnamon Roll', 'Soft, sticky, warm from the oven.', 85, null, 0],
      ['Banana Bread', 'Toasted and served with salted butter.', 70, null, 0],
      ['Zaatar Danish', 'Our take on a local favourite: zaatar, sesame, olive oil.', 80, null, 0]
    ]
  },
  {
    slug: 'desserts',
    name: 'Desserts',
    blurb: 'Made in small batches behind the bar.',
    items: [
      ['Basque Cheesecake', 'Burnt on top, molten in the middle.', 120, 'gallery-02.webp', 0],
      ['Strawberry Cheesecake', 'Baked, chilled overnight, finished with fresh strawberries.', 125, 'gallery-03.webp', 0],
      ['Tiramisu', 'Espresso, mascarpone, cocoa. Made every other day.', 110, 'gallery-10.webp', 0],
      ['Chocolate Brownie', 'Warm, dense, with a scoop of vanilla.', 75, null, 0],
      ['Date and Tahini Cake', 'Sticky date cake with a tahini glaze.', 90, null, 0]
    ]
  },
  {
    slug: 'beans',
    name: 'Beans to take home',
    blurb: 'Roasted weekly, ground to your brewer at the bar.',
    items: [
      ['House Blend - 250g', 'Brazil and Colombia. Chocolate, hazelnut, orange peel.', 320, null, 0],
      ['Ethiopia Guji - 250g', 'Washed. Peach, jasmine, bergamot.', 420, null, 0],
      ['Colombia Decaf - 250g', 'Sugarcane decaf that actually tastes of coffee.', 350, null, 0]
    ]
  }
];

function openDb(file) {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

function seedMenu(db) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM items').get().n;
  if (count > 0) return false;

  const insertCategory = db.prepare(
    'INSERT INTO categories (slug, name, blurb, position) VALUES (?, ?, ?, ?)'
  );
  const insertItem = db.prepare(`
    INSERT INTO items (category_id, name, description, price, image, is_signature, position)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  db.transaction(() => {
    MENU.forEach((category, categoryIndex) => {
      const { lastInsertRowid } = insertCategory.run(
        category.slug,
        category.name,
        category.blurb,
        categoryIndex
      );
      category.items.forEach(([name, description, price, image, signature], itemIndex) => {
        insertItem.run(lastInsertRowid, name, description, price, image, signature, itemIndex);
      });
    });
  })();
  return true;
}

function seedAdmin(db) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM admins').get().n;
  if (count > 0) return null;

  const username = process.env.ADMIN_USER || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'freshcoffee2026';
  const hash = bcrypt.hashSync(password, 10);
  db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run(username, hash);
  return { username, password };
}

function seed(db) {
  seedMenu(db);
  return seedAdmin(db);
}

module.exports = { openDb, seed, seedMenu, seedAdmin, MENU };
