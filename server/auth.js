'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'fc_admin';
const SESSION_HOURS = 8;

function resolveSecret(dataDir) {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;

  const file = path.join(dataDir, '.jwt-secret');
  try {
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (saved) return saved;
  } catch {
    // first run - fall through and create one
  }
  const secret = crypto.randomBytes(48).toString('hex');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

function createAuth(dataDir) {
  const secret = resolveSecret(dataDir);

  return {
    cookieName: COOKIE_NAME,
    maxAgeMs: SESSION_HOURS * 60 * 60 * 1000,
    sign(admin) {
      return jwt.sign({ sub: admin.id, username: admin.username }, secret, {
        expiresIn: SESSION_HOURS + 'h'
      });
    },
    verify(token) {
      if (!token) return null;
      try {
        return jwt.verify(token, secret);
      } catch {
        return null;
      }
    }
  };
}

function parseCookies(header = '') {
  return header.split(';').reduce((jar, part) => {
    const index = part.indexOf('=');
    if (index > -1) {
      const key = part.slice(0, index).trim();
      if (key) jar[key] = decodeURIComponent(part.slice(index + 1).trim());
    }
    return jar;
  }, {});
}

module.exports = { createAuth, parseCookies, COOKIE_NAME };
