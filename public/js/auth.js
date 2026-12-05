import { apiFetch } from './api.js';
import { initLayout, showToast } from './layout.js';

const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const errorBox = document.getElementById('auth-error');

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.style.display = 'block';
}

function clearError() {
  errorBox.style.display = 'none';
}

tabLogin.addEventListener('click', () => {
  clearError();
  tabLogin.classList.add('active');
  tabRegister.classList.remove('active');
  loginForm.style.display = 'grid';
  registerForm.style.display = 'none';
});

tabRegister.addEventListener('click', () => {
  clearError();
  tabRegister.classList.add('active');
  tabLogin.classList.remove('active');
  registerForm.style.display = 'grid';
  loginForm.style.display = 'none';
});

document.getElementById('demo-fill-btn').addEventListener('click', () => {
  document.getElementById('login-identifier').value = 'maya@kith.social';
  document.getElementById('login-password').value = 'password123';
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();
  try {
    await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: document.getElementById('login-identifier').value.trim(),
        password: document.getElementById('login-password').value,
      }),
    });
    showToast('Welcome back!');
    window.location.href = '/';
  } catch (err) {
    showError(err.message);
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();
  try {
    await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('reg-name').value.trim(),
        username: document.getElementById('reg-username').value.trim(),
        email: document.getElementById('reg-email').value.trim(),
        bio: document.getElementById('reg-bio').value.trim(),
        password: document.getElementById('reg-password').value,
      }),
    });
    showToast('Account created!');
    window.location.href = '/';
  } catch (err) {
    showError(err.message);
  }
});

const user = await initLayout('auth');
if (user) {
  window.location.href = '/';
}
