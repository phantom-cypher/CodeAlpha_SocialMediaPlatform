import { apiFetch, escapeHtml, getInitials } from './api.js';

export function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'error' : ''}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 2800);
}

export async function getCurrentUser() {
  try {
    const data = await apiFetch('/api/auth/me');
    return data.user;
  } catch {
    return null;
  }
}

export async function initLayout(active = 'feed') {
  const header = document.getElementById('site-header');
  const footer = document.getElementById('site-footer');
  const user = await getCurrentUser();

  if (header) {
    header.className = 'site-header';
    header.innerHTML = `
      <div class="container header-inner">
        <a class="brand" href="/">
          <span class="brand-dot">K</span>
          <span>Kith Social</span>
        </a>
        <nav class="nav-links" aria-label="Main navigation">
          <a class="nav-link ${active === 'feed' ? 'active' : ''}" href="/">Feed</a>
          ${
            user
              ? `
                <a class="nav-link ${active === 'profile' ? 'active' : ''}" href="/profile.html?u=${encodeURIComponent(user.username)}">
                  Profile
                </a>
                <a class="avatar avatar-sm" href="/profile.html?u=${encodeURIComponent(user.username)}" style="background:${escapeHtml(user.avatar_color)}" title="${escapeHtml(user.name)}">
                  ${escapeHtml(getInitials(user.name))}
                </a>
                <button class="nav-link" id="logout-btn" type="button">Sign out</button>
              `
              : `<a class="btn btn-primary btn-sm" href="/auth.html">Sign in / Join</a>`
          }
        </nav>
      </div>
    `;

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        try {
          await apiFetch('/api/auth/logout', { method: 'POST' });
          showToast('Signed out');
          window.location.href = '/';
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  }

  if (footer) {
    footer.className = 'site-footer';
    footer.innerHTML = `
      <div class="container" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
        <span>Kith Social &mdash; Mini Social Media Platform</span>
        <span>CodeAlpha Full Stack Task 2</span>
      </div>
    `;
  }

  return user;
}
