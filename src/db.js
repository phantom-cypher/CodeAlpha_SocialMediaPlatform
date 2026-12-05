const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');

const AVATAR_COLORS = [
  '#0F766E',
  '#B45309',
  '#1D4ED8',
  '#7C3AED',
  '#BE123C',
  '#15803D',
];

function pickAvatarColor(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function seedInitialData(db) {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) return;

  const passwordHash = bcrypt.hashSync('password123', 8);

  const insertUser = db.prepare(`
    INSERT INTO users (username, name, email, password_hash, bio, avatar_color)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertPost = db.prepare(`
    INSERT INTO posts (user_id, content, topic)
    VALUES (?, ?, ?)
  `);
  const insertComment = db.prepare(`
    INSERT INTO comments (post_id, user_id, content)
    VALUES (?, ?, ?)
  `);
  const insertLike = db.prepare(`
    INSERT OR IGNORE INTO likes (user_id, post_id)
    VALUES (?, ?)
  `);
  const insertFollow = db.prepare(`
    INSERT OR IGNORE INTO follows (follower_id, following_id)
    VALUES (?, ?)
  `);

  db.exec('BEGIN');
  try {
    const mayaId = Number(
      insertUser.run(
        'maya_lin',
        'Maya Lin',
        'maya@kith.social',
        passwordHash,
        'Product designer & espresso enthusiast building calm interfaces.',
        '#0F766E'
      ).lastInsertRowid
    );
    const devonId = Number(
      insertUser.run(
        'devon_codes',
        'Devon Brooks',
        'devon@kith.social',
        passwordHash,
        'Full-stack engineer exploring SQLite, APIs, and tiny web tools.',
        '#1D4ED8'
      ).lastInsertRowid
    );
    const priyaId = Number(
      insertUser.run(
        'priya_studio',
        'Priya Nair',
        'priya@kith.social',
        passwordHash,
        'Illustrator, runner, and weekend ceramicist.',
        '#B45309'
      ).lastInsertRowid
    );
    const samId = Number(
      insertUser.run(
        'sam_writes',
        'Samira Patel',
        'sam@kith.social',
        passwordHash,
        'Writing about software craft, books, and urban architecture.',
        '#7C3AED'
      ).lastInsertRowid
    );

    const p1 = Number(
      insertPost.run(
        mayaId,
        'Just wrapped a week-long typography cleanup—switching body copy line-height from 1.4 to 1.6 made long threads feel twice as breathable.',
        'Design'
      ).lastInsertRowid
    );
    const p2 = Number(
      insertPost.run(
        devonId,
        'Built an entire REST API + relational feed today with zero external DB servers—just Node.js and SQLite. Simplicity wins every time.',
        'Engineering'
      ).lastInsertRowid
    );
    const p3 = Number(
      insertPost.run(
        priyaId,
        'Morning 8K along the river before opening the studio. Nothing clears creative block faster than cold air and a blank sketchbook.',
        'Creative'
      ).lastInsertRowid
    );
    const p4 = Number(
      insertPost.run(
        samId,
        'What is one small software feature that always makes you smile when an app gets it right? For me: keyboard shortcuts that actually work everywhere.',
        'Discussion'
      ).lastInsertRowid
    );

    insertComment.run(p1, devonId, '1.6 line-height is the sweet spot. Subtle changes like that make a huge difference.');
    insertComment.run(p1, samId, '100% agree—readable spacing beats flashy effects every day.');
    insertComment.run(p2, mayaId, 'SQLite is seriously underrated for fast full-stack prototypes.');
    insertComment.run(p4, priyaId, 'Instant search without page reloads and clean undo buttons!');

    insertLike.run(devonId, p1);
    insertLike.run(priyaId, p1);
    insertLike.run(samId, p1);
    insertLike.run(mayaId, p2);
    insertLike.run(samId, p2);
    insertLike.run(mayaId, p3);
    insertLike.run(devonId, p4);

    insertFollow.run(mayaId, devonId);
    insertFollow.run(mayaId, priyaId);
    insertFollow.run(devonId, mayaId);
    insertFollow.run(devonId, samId);
    insertFollow.run(priyaId, mayaId);
    insertFollow.run(samId, devonId);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Initialize SQLite database for the Social Media Platform.
 * @param {string} [dbPath]
 * @returns {DatabaseSync}
 */
function initDatabase(dbPath) {
  const resolvedPath =
    dbPath || process.env.DB_PATH || path.join(__dirname, '..', 'data', 'social.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT '#0F766E',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT 'General',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS likes (
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, post_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id INTEGER NOT NULL,
      following_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (follower_id, following_id),
      CHECK (follower_id != following_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  seedInitialData(db);
  return db;
}

module.exports = { initDatabase, pickAvatarColor };
