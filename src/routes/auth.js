const express = require('express');
const bcrypt = require('bcryptjs');
const { pickAvatarColor } = require('../db');
const {
  signToken,
  setAuthCookie,
  clearAuthCookie,
  createAuthHelpers,
} = require('../middleware/auth');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

function createAuthRouter(db) {
  const router = express.Router();
  const { requireAuth } = createAuthHelpers(db);

  const findByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const findByUsername = db.prepare('SELECT * FROM users WHERE username = ?');
  const insertUser = db.prepare(`
    INSERT INTO users (username, name, email, password_hash, bio, avatar_color)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  function sanitizeUser(row) {
    return {
      id: row.id,
      username: row.username,
      name: row.name,
      email: row.email,
      bio: row.bio,
      avatar_color: row.avatar_color,
      created_at: row.created_at,
    };
  }

  router.post('/register', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const username =
      typeof req.body?.username === 'string'
        ? req.body.username.trim().toLowerCase().replace(/^@/, '')
        : '';
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const bio =
      typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 160) : '';

    if (name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }
    if (!USERNAME_RE.test(username)) {
      return res.status(400).json({
        error: 'Username must be 3–24 characters using letters, numbers, or underscores',
      });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    if (findByEmail.get(email)) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    if (findByUsername.get(username)) {
      return res.status(409).json({ error: 'That username is already taken' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const avatarColor = pickAvatarColor(username);
    const result = insertUser.run(username, name, email, passwordHash, bio, avatarColor);
    const created = findByUsername.get(username);
    const user = sanitizeUser({ ...created, id: Number(result.lastInsertRowid) });

    setAuthCookie(res, signToken(user));
    return res.status(201).json({ user });
  });

  router.post('/login', async (req, res) => {
    const rawId =
      typeof req.body?.identifier === 'string'
        ? req.body.identifier
        : typeof req.body?.email === 'string'
          ? req.body.email
          : '';
    const identifier = rawId.trim().toLowerCase().replace(/^@/, '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email/username and password are required' });
    }

    const row = identifier.includes('@')
      ? findByEmail.get(identifier)
      : findByUsername.get(identifier);

    if (!row) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = sanitizeUser(row);
    setAuthCookie(res, signToken(user));
    return res.json({ user });
  });

  router.post('/logout', (_req, res) => {
    clearAuthCookie(res);
    return res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.json({ user: req.user });
  });

  return router;
}

module.exports = { createAuthRouter };
