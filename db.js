'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DAY_MS = 24 * 60 * 60 * 1000;

const SCHEMA = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    xp INTEGER NOT NULL DEFAULT 0,
    points INTEGER NOT NULL DEFAULT 0,
    coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
    last_daily INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS warnings (
    id INTEGER PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS settings (
    chat_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (chat_id, key)
  );
`;

function createDb(file = process.env.DATABASE_URL || './data/tokio.db') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);

  function getUser(id, name = '') {
    run(`INSERT INTO users (id, name) VALUES (?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name WHERE excluded.name <> ''`, id, name);
    const user = get('SELECT * FROM users WHERE id = ?', id);
    return { ...user, level: Math.floor(Math.sqrt(user.xp / 100)) + 1 };
  }

  function addXp(id, amount) {
    getUser(id);
    run('UPDATE users SET xp = xp + ? WHERE id = ?', amount, id);
    return getUser(id);
  }

  function addPoints(id, amount) {
    getUser(id);
    run('UPDATE users SET points = MAX(0, points + ?) WHERE id = ?', amount, id);
    return getUser(id);
  }

  // Devolve false se o saldo não chegar
  function addCoins(id, amount) {
    getUser(id);
    return run('UPDATE users SET coins = coins + ? WHERE id = ? AND coins + ? >= 0', amount, id, amount).changes === 1;
  }

  function claimDaily(id, amount = 100, now = Date.now()) {
    getUser(id);
    return run('UPDATE users SET coins = coins + ?, last_daily = ? WHERE id = ? AND ? - last_daily >= ?',
      amount, now, id, now, DAY_MS).changes === 1;
  }

  const ranking = (limit = 10) =>
    all('SELECT id, name, points, xp FROM users ORDER BY points DESC, xp DESC LIMIT ?', limit);

  function warn(id, reason, author, durationMs = null, now = Date.now()) {
    getUser(id);
    run('INSERT INTO warnings (user_id, reason, author, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      id, reason, author, now, durationMs ? now + durationMs : null);
    return warnings(id, now).length;
  }

  const warnings = (id, now = Date.now()) =>
    all('SELECT * FROM warnings WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)', id, now);

  const setSetting = (chat, key, value) =>
    run(`INSERT INTO settings (chat_id, key, value) VALUES (?, ?, ?)
         ON CONFLICT(chat_id, key) DO UPDATE SET value = excluded.value`, chat, key, JSON.stringify(value));

  function getSetting(chat, key, fallback = null) {
    const row = get('SELECT value FROM settings WHERE chat_id = ? AND key = ?', chat, key);
    return row ? JSON.parse(row.value) : fallback;
  }

  const deleteUser = (id) => run('DELETE FROM users WHERE id = ?', id).changes === 1;
  const backup = (target) => run('VACUUM INTO ?', target);
  const close = () => db.close();

  return { getUser, addXp, addPoints, addCoins, claimDaily, ranking, warn, warnings,
    setSetting, getSetting, deleteUser, backup, close };
}

module.exports = { createDb };
