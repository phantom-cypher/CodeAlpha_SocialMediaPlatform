import { apiFetch, escapeHtml, formatTime, getInitials } from './api.js';
import { showToast } from './layout.js';

function renderCommentHtml(comment, currentUser, postOwnerId) {
  const canDelete =
    currentUser &&
    (currentUser.id === comment.user_id || currentUser.id === postOwnerId);

  return `
    <div class="comment-item" data-comment-id="${comment.id}">
      <div style="display:flex;gap:0.55rem;min-width:0;">
        <a class="avatar avatar-sm" href="/profile.html?u=${encodeURIComponent(comment.username)}" style="background:${escapeHtml(comment.avatar_color)}">
          ${escapeHtml(getInitials(comment.name))}
        </a>
        <div style="min-width:0;">
          <div style="font-size:0.84rem;">
            <a href="/profile.html?u=${encodeURIComponent(comment.username)}" style="font-weight:700;">
              ${escapeHtml(comment.name)}
            </a>
            <span style="color:var(--ink-muted);">@${escapeHtml(comment.username)} &middot; ${escapeHtml(formatTime(comment.created_at))}</span>
          </div>
          <div style="font-size:0.9rem;word-break:break-word;">${escapeHtml(comment.content)}</div>
        </div>
      </div>
      ${
        canDelete
          ? `<button class="btn btn-ghost-danger delete-comment-btn" data-comment-id="${comment.id}" type="button">Delete</button>`
          : ''
      }
    </div>
  `;
}

export function renderPostList(container, posts, currentUser, { onChanged, showFollow = true } = {}) {
  if (!posts.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h3 style="margin:0 0 0.35rem;color:var(--ink);">No posts yet</h3>
        <p style="margin:0;">Follow more people or share the first post above.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = posts
    .map((post) => {
      const isOwn = currentUser && currentUser.id === post.user_id;
      const profileHref = `/profile.html?u=${encodeURIComponent(post.author.username)}`;
      const comments = post.comments || [];

      return `
        <article class="card" data-post-id="${post.id}">
          <div class="post-header">
            <div class="post-author">
              <a class="avatar" href="${profileHref}" style="background:${escapeHtml(post.author.avatar_color)}">
                ${escapeHtml(getInitials(post.author.name))}
              </a>
              <div>
                <div>
                  <a class="post-author-name" href="${profileHref}">${escapeHtml(post.author.name)}</a>
                  <span class="topic-pill" style="margin-left:0.35rem;">${escapeHtml(post.topic)}</span>
                </div>
                <div class="post-meta">
                  <a href="${profileHref}">@${escapeHtml(post.author.username)}</a> &middot; ${escapeHtml(formatTime(post.created_at))}
                </div>
              </div>
            </div>

            <div style="display:flex;align-items:center;gap:0.4rem;">
              ${
                showFollow && !isOwn
                  ? `
                    <button
                      class="btn btn-sm ${post.author_followed_by_me ? 'btn-following' : 'btn-outline'} follow-author-btn"
                      data-user-id="${post.user_id}"
                      type="button"
                    >
                      ${post.author_followed_by_me ? 'Following' : 'Follow'}
                    </button>
                  `
                  : ''
              }
              ${
                isOwn
                  ? `<button class="btn btn-ghost-danger delete-post-btn" data-post-id="${post.id}" type="button">Delete</button>`
                  : ''
              }
            </div>
          </div>

          <p class="post-body">${escapeHtml(post.content)}</p>

          <div class="post-actions">
            <button
              class="action-btn like-btn ${post.liked_by_me ? 'liked' : ''}"
              data-post-id="${post.id}"
              type="button"
            >
              <span>${post.liked_by_me ? '&#9829;' : '&#9825;'}</span>
              <span class="like-count">${post.likes_count}</span>
            </button>
            <button
              class="action-btn toggle-comments-btn"
              data-post-id="${post.id}"
              type="button"
            >
              <span>Comments</span>
              <span class="comment-count">${post.comments_count}</span>
            </button>
          </div>

          <div class="comments-section" data-comments-for="${post.id}">
            <div class="comments-list" style="display:grid;gap:0.5rem;">
              ${comments.map((c) => renderCommentHtml(c, currentUser, post.user_id)).join('')}
            </div>
            ${
              currentUser
                ? `
                  <form class="comment-form" data-post-id="${post.id}">
                    <input class="input" type="text" maxlength="300" required placeholder="Write a comment..." />
                    <button class="btn btn-primary btn-sm" type="submit">Reply</button>
                  </form>
                `
                : `<div style="font-size:0.84rem;color:var(--ink-muted);"><a href="/auth.html" style="color:var(--accent);font-weight:600;">Sign in</a> to like or comment.</div>`
            }
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('.like-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!currentUser) {
        window.location.href = '/auth.html';
        return;
      }
      const postId = Number(btn.dataset.postId);
      try {
        const res = await apiFetch(`/api/posts/${postId}/like`, { method: 'POST' });
        btn.classList.toggle('liked', res.liked);
        btn.querySelector('span:first-child').innerHTML = res.liked ? '&#9829;' : '&#9825;';
        btn.querySelector('.like-count').textContent = String(res.likes_count);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('.follow-author-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!currentUser) {
        window.location.href = '/auth.html';
        return;
      }
      const userId = Number(btn.dataset.userId);
      try {
        const res = await apiFetch(`/api/users/${userId}/follow`, { method: 'POST' });
        showToast(res.following ? 'Following user' : 'Unfollowed user');
        if (onChanged) await onChanged();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('.delete-post-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const postId = Number(btn.dataset.postId);
      try {
        await apiFetch(`/api/posts/${postId}`, { method: 'DELETE' });
        showToast('Post deleted');
        if (onChanged) await onChanged();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('.comment-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const postId = Number(form.dataset.postId);
      const input = form.querySelector('input');
      const content = input.value.trim();
      if (!content) return;

      try {
        await apiFetch(`/api/posts/${postId}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content }),
        });
        input.value = '';
        if (onChanged) await onChanged();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('.delete-comment-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const commentId = Number(btn.dataset.commentId);
      try {
        await apiFetch(`/api/posts/comments/${commentId}`, { method: 'DELETE' });
        showToast('Comment removed');
        if (onChanged) await onChanged();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
