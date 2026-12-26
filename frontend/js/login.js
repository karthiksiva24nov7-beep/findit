(function () {
  'use strict';

  const API = window.FindItAPI;
  const Auth = window.FindItAuth;

  document.addEventListener('DOMContentLoaded', async () => {
    API.bindPasswordToggles();
    await Auth.redirectIfAuthenticated();

    const form = document.getElementById('loginForm');
    const errorEl = document.getElementById('loginError');
    const submitBtn = document.getElementById('loginSubmitBtn');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      API.showBanner(errorEl, '', false);

      const identifier = document.getElementById('identifier').value.trim();
      const password = document.getElementById('password').value;
      if (!identifier || !password) {
        return API.showBanner(errorEl, 'Please enter both your username/email and password.', true);
      }

      API.setButtonLoading(submitBtn, true, 'Signing in...');
      try {
        const res = await API.request('/auth/login', { method: 'POST', body: { identifier, password } });
        API.showToast(`Welcome back, ${res.user.name}!`, 'success', 2000);
        window.location.href = res.redirect || '/dashboard';
      } catch (err) {
        API.showBanner(errorEl, err.message || 'Login failed.', true);
      } finally {
        API.setButtonLoading(submitBtn, false);
      }
    });
  });
})();
