import { apiFetch, escapeHtml, getInitials } from './api.js';
import { initLayout, showToast } from './layout.js';
import { renderPostList } from './post-card.js';

let currentUser = null;
const state = {
  feed: 'all',
  q: '',
};

function renderComposer() {
  const slot = document.getElementById('composer-slot');
  if (!currentUser) {
    slot.innerHTML = `
      <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
        <div>
          <strong>Join the conversation</strong>
          <div style="font-size:0.88rem;color:var(--ink-muted);">
            Sign in or create a profile to publish posts, like threads, and follow creators.
          </div>
        </div>
        <a class="btn btn-primary" href="/auth.html">Sign In / Join</a>
      </div>
    `;
    return;
  }

  slot.innerHTML = `
    <form class="card" id="post-composer">
      <div style="display:flex;gap:0.75rem;align-items:flex-start;">
        <div class="avatar" style="background:${escapeHtml(currentUser.avatar_color)}">
          ${escapeHtml(getInitials(currentUser.name))}
        </div>
        <div style="flex:1;">
          <textarea
            class="textarea"
            id="post-content"
            maxlength="500"
            required
            placeholder="Share what you're working on or thinking about..."
          ></textarea>
          <div class="composer-footer">
            <div style="display:flex;align-items:center;gap:0.6rem;">
              <select class="select" id="post-topic" style="width:auto;">
                <option value="General">General</option>
                <option value="Design">Design</option>
                <option value="Engineering">Engineering</option>
                <option value="Creative">Creative</option>
                <option value="Discussion">Discussion</option>
              </select>
              <span class="char-count" id="post-char-count">0 / 500</span>
            </div>
            <button class="btn btn-primary" type="submit">Publish Post</button>
          </div>
        </div>
      </div>
    </form>
  `;

  const textarea = document.getElementById('post-content');
  const charCount = document.getElementById('post-char-count');
  textarea.addEventListener('input', () => {
    charCount.textContent = `${textarea.value.length} / 500`;
  });

  document.getElementById('post-composer').addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = textarea.value.trim();
    const topic = document.getElementById('post-topic').value;
    if (!content) return;

    try {
      await apiFetch('/api/posts', {
        method: 'POST',
        body: JSON.stringify({ content, topic }),
      });
      textarea.value = '';
      charCount.textContent = '0 / 500';
      showToast('Post published');
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function renderMeCard() {
  const meCard = document.getElementById('me-card');
  if (!currentUser) {
    meCard.innerHTML = `
      <div class="card">
        <h3 style="margin:0 0 0.4rem;font-size:1rem;">Welcome to Kith</h3>
        <p style="margin:0 0 0.9rem;font-size:0.88rem;color:var(--ink-muted);">
          A focused micro-community for builders, designers, and writers.
        </p>
        <a class="btn btn-dark" style="width:100%;" href="/auth.html">Create Your Profile</a>
      </div>
    `;
    return;
  }

  const profileHref = `/profile.html?u=${encodeURIComponent(currentUser.username)}`;
  meCard.innerHTML = `
    <div class="card">
      <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:0.65rem;">
        <a class="avatar" href="${profileHref}" style="background:${escapeHtml(currentUser.avatar_color)}">
          ${escapeHtml(getInitials(currentUser.name))}
        </a>
        <div>
          <a href="${profileHref}" style="font-weight:700;">${escapeHtml(currentUser.name)}</a>
          <div style="font-size:0.84rem;color:var(--ink-muted);">@${escapeHtml(currentUser.username)}</div>
        </div>
      </div>
      <p style="margin:0 0 0.85rem;font-size:0.88rem;color:var(--ink-muted);">
        ${escapeHtml(currentUser.bio || 'No bio added yet.')}
      </p>
      <a class="btn btn-outline btn-sm" style="width:100%;" href="${profileHref}">View My Profile</a>
    </div>
  `;
}

async function loadPeople() {
  const list = document.getElementById('people-list');
  try {
    const { users } = await apiFetch('/api/users');
    const others = users.filter((u) => !currentUser || u.id !== currentUser.id);
    if (!others.length) {
      list.innerHTML = '<div style="font-size:0.86rem;color:var(--ink-muted);">No other profiles yet.</div>';
      return;
    }

    list.innerHTML = others
      .slice(0, 6)
      .map((u) => {
        const href = `/profile.html?u=${encodeURIComponent(u.username)}`;
        return `
          <div class="person-row">
            <div class="person-info">
              <a class="avatar avatar-sm" href="${href}" style="background:${escapeHtml(u.avatar_color)}">
                ${escapeHtml(getInitials(u.name))}
              </a>
              <div style="min-width:0;">
                <a href="${href}" style="font-weight:600;font-size:0.9rem;display:block;">
                  ${escapeHtml(u.name)}
                </a>
                <div class="person-bio">@${escapeHtml(u.username)} &middot; ${u.followers_count} followers</div>
              </div>
            </div>
            <button
              class="btn btn-sm ${u.is_following ? 'btn-following' : 'btn-outline'} side-follow-btn"
              data-user-id="${u.id}"
              type="button"
            >
              ${u.is_following ? 'Following' : 'Follow'}
            </button>
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('.side-follow-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!currentUser) {
          window.location.href = '/auth.html';
          return;
        }
        try {
          const res = await apiFetch(`/api/users/${Number(btn.dataset.userId)}/follow`, {
            method: 'POST',
          });
          showToast(res.following ? 'Following user' : 'Unfollowed user');
          await refreshAll();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    list.innerHTML = `<div style="color:var(--danger);font-size:0.86rem;">${escapeHtml(err.message)}</div>`;
  }
}

async function loadPosts() {
  const container = document.getElementById('feed-posts');
  if (state.feed === 'following' && !currentUser) {
    container.innerHTML = `
      <div class="empty-state">
        <h3 style="margin:0 0 0.4rem;color:var(--ink);">Sign in for your Following feed</h3>
        <p style="margin:0 0 0.9rem;">See posts from people you follow in one place.</p>
        <a class="btn btn-primary" href="/auth.html">Sign In</a>
      </div>
    `;
    return;
  }

  const params = new URLSearchParams({ feed: state.feed });
  if (state.q) params.set('q', state.q);

  try {
    const { posts } = await apiFetch(`/api/posts?${params.toString()}`);
    renderPostList(container, posts, currentUser, { onChanged: refreshAll });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function refreshAll() {
  await Promise.all([loadPosts(), loadPeople()]);
}

const tabAll = document.getElementById('tab-all');
const tabFollowing = document.getElementById('tab-following');

tabAll.addEventListener('click', () => {
  state.feed = 'all';
  tabAll.classList.add('active');
  tabFollowing.classList.remove('active');
  loadPosts();
});

tabFollowing.addEventListener('click', () => {
  state.feed = 'following';
  tabFollowing.classList.add('active');
  tabAll.classList.remove('active');
  loadPosts();
});

let searchTimer = null;
document.getElementById('feed-search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.q = e.target.value.trim();
    loadPosts();
  }, 180);
});

currentUser = await initLayout('feed');
renderComposer();
renderMeCard();
await refreshAll();
