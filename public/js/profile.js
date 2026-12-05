import { apiFetch, escapeHtml, formatTime, getInitials } from './api.js';
import { initLayout, showToast } from './layout.js';
import { renderPostList } from './post-card.js';

let currentUser = null;
let activeTab = 'posts';
let editingProfile = false;

function renderPeopleCards(users) {
  if (!users.length) {
    return `
      <div class="empty-state">
        <p style="margin:0;">No users in this list yet.</p>
      </div>
    `;
  }

  return `
    <div class="card">
      ${users
        .map((u) => {
          const href = `/profile.html?u=${encodeURIComponent(u.username)}`;
          return `
            <div class="person-row">
              <div class="person-info">
                <a class="avatar" href="${href}" style="background:${escapeHtml(u.avatar_color)}">
                  ${escapeHtml(getInitials(u.name))}
                </a>
                <div>
                  <a href="${href}" style="font-weight:700;">${escapeHtml(u.name)}</a>
                  <div style="font-size:0.84rem;color:var(--ink-muted);">@${escapeHtml(u.username)}</div>
                  ${u.bio ? `<div style="font-size:0.86rem;color:var(--ink-muted);margin-top:0.15rem;">${escapeHtml(u.bio)}</div>` : ''}
                </div>
              </div>
              <a class="btn btn-outline btn-sm" href="${href}">View</a>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

async function loadProfile() {
  const root = document.getElementById('profile-root');
  const params = new URLSearchParams(window.location.search);
  const username = params.get('u') || currentUser?.username;

  if (!username) {
    root.innerHTML = `
      <div class="empty-state" style="margin-top:2rem;">
        <h2>No profile selected</h2>
        <p>Sign in or select a user from the feed.</p>
        <p><a class="btn btn-primary" href="/auth.html">Sign In</a></p>
      </div>
    `;
    return;
  }

  try {
    const data = await apiFetch(`/api/users/${encodeURIComponent(username)}`);
    const { profile, followers, following, posts } = data;
    document.title = `${profile.name} (@${profile.username}) — Kith Social`;

    root.innerHTML = `
      <section class="card profile-banner">
        <div class="profile-top">
          <div class="profile-identity">
            <div class="avatar avatar-lg" style="background:${escapeHtml(profile.avatar_color)}">
              ${escapeHtml(getInitials(profile.name))}
            </div>
            <div>
              <h1 style="margin:0;font-size:1.45rem;">${escapeHtml(profile.name)}</h1>
              <div style="color:var(--ink-muted);font-size:0.92rem;">
                @${escapeHtml(profile.username)} &middot; Joined ${escapeHtml(formatTime(profile.created_at))}
              </div>
              <p style="margin:0.55rem 0 0;max-width:60ch;">
                ${escapeHtml(profile.bio || 'No bio added yet.')}
              </p>
            </div>
          </div>

          <div>
            ${
              profile.is_self
                ? `<button class="btn btn-outline btn-sm" id="edit-profile-btn" type="button">${editingProfile ? 'Cancel' : 'Edit Profile'}</button>`
                : `
                  <button
                    class="btn ${profile.is_following ? 'btn-following' : 'btn-primary'}"
                    id="profile-follow-btn"
                    type="button"
                  >
                    ${profile.is_following ? 'Following' : 'Follow'}
                  </button>
                `
            }
          </div>
        </div>

        ${
          editingProfile && profile.is_self
            ? `
              <form id="edit-profile-form" class="stack" style="margin-top:1.1rem;padding-top:1rem;border-top:1px solid var(--border);max-width:520px;">
                <div class="field">
                  <label for="edit-name">Display Name</label>
                  <input class="input" id="edit-name" type="text" required minlength="2" value="${escapeHtml(profile.name)}" />
                </div>
                <div class="field">
                  <label for="edit-bio">Bio</label>
                  <input class="input" id="edit-bio" type="text" maxlength="160" value="${escapeHtml(profile.bio)}" />
                </div>
                <div>
                  <button class="btn btn-primary btn-sm" type="submit">Save Profile</button>
                </div>
              </form>
            `
            : ''
        }

        <div class="profile-stats">
          <button class="stat-btn ${activeTab === 'posts' ? 'active' : ''}" data-tab="posts" type="button">
            <strong>${profile.posts_count}</strong> Posts
          </button>
          <button class="stat-btn ${activeTab === 'followers' ? 'active' : ''}" data-tab="followers" type="button">
            <strong>${profile.followers_count}</strong> Followers
          </button>
          <button class="stat-btn ${activeTab === 'following' ? 'active' : ''}" data-tab="following" type="button">
            <strong>${profile.following_count}</strong> Following
          </button>
        </div>
      </section>

      <section id="profile-tab-content" class="stack"></section>
    `;

    root.querySelectorAll('.stat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        loadProfile();
      });
    });

    const editBtn = document.getElementById('edit-profile-btn');
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        editingProfile = !editingProfile;
        loadProfile();
      });
    }

    const editForm = document.getElementById('edit-profile-form');
    if (editForm) {
      editForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const updated = await apiFetch('/api/users/me', {
            method: 'PATCH',
            body: JSON.stringify({
              name: document.getElementById('edit-name').value.trim(),
              bio: document.getElementById('edit-bio').value.trim(),
            }),
          });
          currentUser = updated.user;
          editingProfile = false;
          showToast('Profile updated');
          await loadProfile();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    const followBtn = document.getElementById('profile-follow-btn');
    if (followBtn) {
      followBtn.addEventListener('click', async () => {
        if (!currentUser) {
          window.location.href = '/auth.html';
          return;
        }
        try {
          const res = await apiFetch(`/api/users/${profile.id}/follow`, { method: 'POST' });
          showToast(res.following ? `Following @${profile.username}` : `Unfollowed @${profile.username}`);
          await loadProfile();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    const tabContent = document.getElementById('profile-tab-content');
    if (activeTab === 'posts') {
      renderPostList(tabContent, posts, currentUser, {
        onChanged: loadProfile,
        showFollow: false,
      });
    } else if (activeTab === 'followers') {
      tabContent.innerHTML = renderPeopleCards(followers);
    } else {
      tabContent.innerHTML = renderPeopleCards(following);
    }
  } catch (err) {
    root.innerHTML = `
      <div class="empty-state" style="margin-top:2rem;">
        <h2>Profile not found</h2>
        <p>${escapeHtml(err.message)}</p>
        <p><a class="btn btn-primary" href="/">Back to Feed</a></p>
      </div>
    `;
  }
}

currentUser = await initLayout('profile');
await loadProfile();
