(function () {
  'use strict';

  const API = window.FindItAPI;
  const Auth = window.FindItAuth;

  function evaluateStrength(pw) {
    let score = 0;
    if (pw.length >= 8) score += 25;
    if (/[A-Z]/.test(pw)) score += 25;
    if (/[a-z]/.test(pw)) score += 25;
    if (/[0-9]/.test(pw)) score += 15;
    if (/[^A-Za-z0-9]/.test(pw)) score += 10;
    return Math.min(100, score);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    API.bindPasswordToggles();
    await Auth.redirectIfAuthenticated();

    const form = document.getElementById('registerForm');
    const errorEl = document.getElementById('registerError');
    const submitBtn = document.getElementById('registerSubmitBtn');
    const pwInput = document.getElementById('password');
    const bar = document.getElementById('strengthBar');
    const label = document.getElementById('strengthLabel');

    if (pwInput && bar && label) {
      pwInput.addEventListener('input', () => {
        const s = evaluateStrength(pwInput.value);
        bar.style.width = `${s}%`;
        bar.style.background = s < 50 ? '#ff5c7c' : s < 85 ? '#f5b73b' : '#10d992';
        label.textContent = s < 50 ? 'Weak — add uppercase, lowercase, and numbers.' : s < 85 ? 'Moderate password.' : 'Strong password.';
      });
    }

    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      API.showBanner(errorEl, '', false);

      const payload = {
        name: document.getElementById('name').value.trim(),
        username: document.getElementById('username').value.trim().toLowerCase(),
        email: document.getElementById('email').value.trim().toLowerCase(),
        password: document.getElementById('password').value,
        confirmPassword: document.getElementById('confirmPassword').value
      };

      API.setButtonLoading(submitBtn, true, 'Creating account...');
      try {
        const res = await API.request('/auth/register', { method: 'POST', body: payload });
        API.showToast('Account created! Opening student dashboard...', 'success', 2000);
        window.location.href = res.redirect || '/dashboard';
      } catch (err) {
        API.showBanner(errorEl, err.message || 'Registration failed.', true);
      } finally {
        API.setButtonLoading(submitBtn, false);
      }
    });
  });
})();
