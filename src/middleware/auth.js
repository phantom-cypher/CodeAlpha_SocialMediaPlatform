const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'codealpha-social-dev-secret-change-me';
const COOKIE_NAME = 'social_token';

function signToken(user) {
  return jwt.sign(
    { sub: user.id, username: user.username, email: user.email },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function extractToken(req) {
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  const authHeader = req.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function createAuthHelpers(db) {
  const findUserById = db.prepare(
    'SELECT id, username, name, email, bio, avatar_color, created_at FROM users WHERE id = ?'
  );

  function resolveUser(req) {
    const token = extractToken(req);
    if (!token) return null;
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      return findUserById.get(payload.sub) || null;
    } catch {
      return null;
    }
  }

  function optionalAuth(req, _res, next) {
    req.user = resolveUser(req);
    return next();
  }

  function requireAuth(req, res, next) {
    const user = resolveUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.user = user;
    return next();
  }

  return { optionalAuth, requireAuth };
}

module.exports = {
  COOKIE_NAME,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  createAuthHelpers,
};
