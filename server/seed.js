'use strict';

// Recreates the menu and the admin account in an empty database.
// Run with: npm run seed
const path = require('node:path');
const { openDb, seed } = require('./db');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'cafe.db');
const db = openDb(dbPath);
const created = seed(db);

console.log('Database: ' + dbPath);
console.log('Menu items: ' + db.prepare('SELECT COUNT(*) AS n FROM items').get().n);
console.log(created ? 'Admin account created: ' + created.username + ' / ' + created.password : 'Admin account already exists');
db.close();
