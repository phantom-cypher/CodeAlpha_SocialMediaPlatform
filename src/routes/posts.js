const express = require('express');
const { createAuthHelpers } = require('../middleware/auth');
const { buildPostHydrator } = require('./post-helpers');

function createPostsRouter(db) {
  const router = express.Router();
  const { optionalAuth, requireAuth } = createAuthHelpers(db);
  const hydratePost = buildPostHydrator(db);

  const insertPostStmt = db.prepare(
    'INSERT INTO posts (user_id, content, topic) VALUES (?, ?, ?)'
  );
  const findRawPostById = db.prepare('SELECT id, user_id FROM posts WHERE id = ?');
  const deletePostStmt = db.prepare('DELETE FROM posts WHERE id = ?');
  const findLikeStmt = db.prepare(
    'SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?'
  );
  const insertLikeStmt = db.prepare(
    'INSERT OR IGNORE INTO likes (user_id, post_id) VALUES (?, ?)'
  );
  const deleteLikeStmt = db.prepare(
    'DELETE FROM likes WHERE user_id = ? AND post_id = ?'
  );
  const countLikesStmt = db.prepare(
    'SELECT COUNT(*) AS count FROM likes WHERE post_id = ?'
  );
  const insertCommentStmt = db.prepare(
    'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)'
  );
  const findCommentByIdStmt = db.prepare(`
    SELECT
      c.id, c.post_id, c.user_id, c.content, c.created_at,
      u.username, u.name, u.avatar_color,
      p.user_id AS post_owner_id
    FROM comments c
    JOIN users u ON u.id = c.user_id
    JOIN posts p ON p.id = c.post_id
    WHERE c.id = ?
  `);
  const deleteCommentStmt = db.prepare('DELETE FROM comments WHERE id = ?');
  const countCommentsStmt = db.prepare(
    'SELECT COUNT(*) AS count FROM comments WHERE post_id = ?'
  );

  function selectPosts({ viewerId, feed = 'all', q = '', postId = null }) {
    const where = [];
    const params = [viewerId || 0, viewerId || 0];

    if (postId !== null) {
      where.push('p.id = ?');
      params.push(postId);
    }
    if (feed === 'following' && viewerId) {
      where.push(
        '(p.user_id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id))'
      );
      params.push(viewerId, viewerId);
    }
    if (q) {
      where.push('(p.content LIKE ? OR p.topic LIKE ? OR u.name LIKE ? OR u.username LIKE ?)');
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db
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
        ${whereSql}
        ORDER BY p.id DESC
      `
      )
      .all(...params);

    return rows.map((row) => hydratePost(row, viewerId));
  }

  router.get('/', optionalAuth, (req, res) => {
    const feed = req.query.feed === 'following' ? 'following' : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    if (feed === 'following' && !req.user) {
      return res.status(401).json({ error: 'Sign in to view your Following feed' });
    }

    const posts = selectPosts({
      viewerId: req.user?.id || null,
      feed,
      q,
    });
    return res.json({ posts });
  });

  router.get('/:id', optionalAuth, (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }
    const [post] = selectPosts({ viewerId: req.user?.id || null, postId });
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }
    return res.json({ post });
  });

  router.post('/', requireAuth, (req, res) => {
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const topic =
      typeof req.body?.topic === 'string' && req.body.topic.trim()
        ? req.body.topic.trim().slice(0, 24)
        : 'General';

    if (content.length === 0) {
      return res.status(400).json({ error: 'Post content cannot be empty' });
    }
    if (content.length > 500) {
      return res.status(400).json({ error: 'Post content cannot exceed 500 characters' });
    }

    const result = insertPostStmt.run(req.user.id, content, topic);
    const [post] = selectPosts({
      viewerId: req.user.id,
      postId: Number(result.lastInsertRowid),
    });
    return res.status(201).json({ post });
  });

  router.delete('/:id', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }

    const post = findRawPostById.get(postId);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }
    if (post.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own posts' });
    }

    deletePostStmt.run(postId);
    return res.json({ ok: true });
  });

  router.post('/:id/like', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }
    if (!findRawPostById.get(postId)) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const alreadyLiked = Boolean(findLikeStmt.get(req.user.id, postId));
    if (alreadyLiked) {
      deleteLikeStmt.run(req.user.id, postId);
    } else {
      insertLikeStmt.run(req.user.id, postId);
    }

    const { count } = countLikesStmt.get(postId);
    return res.json({
      liked: !alreadyLiked,
      likes_count: Number(count),
    });
  });

  router.post('/:id/comments', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }
    if (!findRawPostById.get(postId)) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (content.length === 0) {
      return res.status(400).json({ error: 'Comment cannot be empty' });
    }
    if (content.length > 300) {
      return res.status(400).json({ error: 'Comment cannot exceed 300 characters' });
    }

    const result = insertCommentStmt.run(postId, req.user.id, content);
    const comment = findCommentByIdStmt.get(Number(result.lastInsertRowid));
    const { count } = countCommentsStmt.get(postId);

    return res.status(201).json({
      comment: {
        id: comment.id,
        post_id: comment.post_id,
        user_id: comment.user_id,
        content: comment.content,
        created_at: comment.created_at,
        username: comment.username,
        name: comment.name,
        avatar_color: comment.avatar_color,
      },
      comments_count: Number(count),
    });
  });

  router.delete('/comments/:commentId', requireAuth, (req, res) => {
    const commentId = Number(req.params.commentId);
    if (!Number.isInteger(commentId) || commentId <= 0) {
      return res.status(400).json({ error: 'Invalid comment ID' });
    }
    const comment = findCommentByIdStmt.get(commentId);
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }
    if (comment.user_id !== req.user.id && comment.post_owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Not allowed to delete this comment' });
    }

    deleteCommentStmt.run(commentId);
    const { count } = countCommentsStmt.get(comment.post_id);
    return res.json({ ok: true, post_id: comment.post_id, comments_count: Number(count) });
  });

  return router;
}

module.exports = { createPostsRouter };
