const express = require('express');
const { createAuthHelpers } = require('../middleware/auth');
const { buildPostHydrator } = require('./post-helpers');

function createUsersRouter(db) {
  const router = express.Router();
  const { optionalAuth, requireAuth } = createAuthHelpers(db);
  const hydratePost = buildPostHydrator(db);

  const findUserByUsername = db.prepare(`
    SELECT id, username, name, bio, avatar_color, created_at
    FROM users
    WHERE username = ?
  `);
  const findUserById = db.prepare('SELECT id, username FROM users WHERE id = ?');
  const countFollowersStmt = db.prepare(
    'SELECT COUNT(*) AS count FROM follows WHERE following_id = ?'
  );
  const countFollowingStmt = db.prepare(
    'SELECT COUNT(*) AS count FROM follows WHERE follower_id = ?'
  );
  const isFollowingStmt = db.prepare(
    'SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?'
  );
  const listFollowersStmt = db.prepare(`
    SELECT u.id, u.username, u.name, u.bio, u.avatar_color
    FROM follows f
    JOIN users u ON u.id = f.follower_id
    WHERE f.following_id = ?
    ORDER BY f.created_at DESC
  `);
  const listFollowingStmt = db.prepare(`
    SELECT u.id, u.username, u.name, u.bio, u.avatar_color
    FROM follows f
    JOIN users u ON u.id = f.following_id
    WHERE f.follower_id = ?
    ORDER BY f.created_at DESC
  `);
  const updateProfileStmt = db.prepare(
    'UPDATE users SET name = ?, bio = ? WHERE id = ?'
  );
  const insertFollowStmt = db.prepare(
    'INSERT OR IGNORE INTO follows (follower_id, following_id) VALUES (?, ?)'
  );
  const deleteFollowStmt = db.prepare(
    'DELETE FROM follows WHERE follower_id = ? AND following_id = ?'
  );

  router.get('/', optionalAuth, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const viewerId = req.user?.id || 0;
    const params = [viewerId];
    let whereSql = '';

    if (q) {
      whereSql = 'WHERE u.name LIKE ? OR u.username LIKE ? OR u.bio LIKE ?';
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern);
    }

    const users = db
      .prepare(
        `
        SELECT
          u.id, u.username, u.name, u.bio, u.avatar_color,
          (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count,
          (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count,
          (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id) AS posts_count,
          EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = u.id) AS is_following
        FROM users u
        ${whereSql}
        ORDER BY followers_count DESC, u.id ASC
      `
      )
      .all(...params)
      .map((u) => ({
        ...u,
        followers_count: Number(u.followers_count),
        following_count: Number(u.following_count),
        posts_count: Number(u.posts_count),
        is_following: Boolean(viewerId && u.is_following),
      }));

    return res.json({ users });
  });

  router.patch('/me', requireAuth, (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const bio =
      typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 160) : '';

    if (name.length < 2) {
      return res.status(400).json({ error: 'Display name must be at least 2 characters' });
    }

    updateProfileStmt.run(name, bio, req.user.id);
    const updated = db
      .prepare(
        'SELECT id, username, name, email, bio, avatar_color, created_at FROM users WHERE id = ?'
      )
      .get(req.user.id);

    return res.json({ user: updated });
  });

  router.get('/:username', optionalAuth, (req, res) => {
    const username = req.params.username.trim().toLowerCase().replace(/^@/, '');
    const profile = findUserByUsername.get(username);
    if (!profile) {
      return res.status(404).json({ error: 'User profile not found' });
    }

    const viewerId = req.user?.id || 0;
    const rawPosts = db
      .prepare(
        `
        SELECT
          p.id, p.user_id, p.content, p.topic, p.created_at,
          u.username, u.name, u.avatar_color,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments_count,
          EXISTS (SELECT 1 FROM likes l2 WHERE l2.post_id = p.id AND l2.user_id = ?) AS liked_by_me,
          EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id) AS author_followed_by_me
        FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE p.user_id = ?
        ORDER BY p.id DESC
      `
      )
      .all(viewerId, viewerId, profile.id);

    const posts = rawPosts.map((row) => hydratePost(row, req.user?.id || null));
    const followers = listFollowersStmt.all(profile.id);
    const following = listFollowingStmt.all(profile.id);

    return res.json({
      profile: {
        ...profile,
        followers_count: Number(countFollowersStmt.get(profile.id).count),
        following_count: Number(countFollowingStmt.get(profile.id).count),
        posts_count: posts.length,
        is_following: Boolean(
          viewerId && isFollowingStmt.get(viewerId, profile.id)
        ),
        is_self: viewerId === profile.id,
      },
      followers,
      following,
      posts,
    });
  });

  router.post('/:id/follow', requireAuth, (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot follow yourself' });
    }
    if (!findUserById.get(targetId)) {
      return res.status(404).json({ error: 'User not found' });
    }

    const alreadyFollowing = Boolean(isFollowingStmt.get(req.user.id, targetId));
    if (alreadyFollowing) {
      deleteFollowStmt.run(req.user.id, targetId);
    } else {
      insertFollowStmt.run(req.user.id, targetId);
    }

    const { count } = countFollowersStmt.get(targetId);
    return res.json({
      following: !alreadyFollowing,
      followers_count: Number(count),
    });
  });

  return router;
}

module.exports = { createUsersRouter };
