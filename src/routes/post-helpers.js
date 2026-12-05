/**
 * Shared post hydration helpers so feed and profile endpoints return consistent payloads.
 */
function buildPostHydrator(db) {
  const listCommentsStmt = db.prepare(`
    SELECT
      c.id, c.post_id, c.user_id, c.content, c.created_at,
      u.username, u.name, u.avatar_color
    FROM comments c
    JOIN users u ON u.id = c.user_id
    WHERE c.post_id = ?
    ORDER BY c.id ASC
  `);

  return function hydratePost(row, viewerId) {
    return {
      id: row.id,
      user_id: row.user_id,
      content: row.content,
      topic: row.topic,
      created_at: row.created_at,
      author: {
        id: row.user_id,
        username: row.username,
        name: row.name,
        avatar_color: row.avatar_color,
      },
      likes_count: Number(row.likes_count || 0),
      comments_count: Number(row.comments_count || 0),
      liked_by_me: Boolean(viewerId && row.liked_by_me),
      author_followed_by_me: Boolean(viewerId && row.author_followed_by_me),
      comments: listCommentsStmt.all(row.id),
    };
  };
}

module.exports = { buildPostHydrator };
