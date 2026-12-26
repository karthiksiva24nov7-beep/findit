(function () {
  'use strict';

  const API = window.FindItAPI;
  const Auth = window.FindItAuth;

  document.addEventListener('DOMContentLoaded', async () => {
    API.bindPasswordToggles();
    await Auth.redirectIfAuthenticated();

    const form = document.getElementById('adminLoginForm');
    const errorEl = document.getElementById('adminLoginError');
    const submitBtn = document.getElementById('adminLoginSubmitBtn');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      API.showBanner(errorEl, '', false);

      const identifier = document.getElementById('adminIdentifier').value.trim();
      const password = document.getElementById('adminPassword').value;
      if (!identifier || !password) {
        return API.showBanner(errorEl, 'Please enter both admin username/email and password.', true);
      }

      API.setButtonLoading(submitBtn, true, 'Verifying admin...');
      try {
        const res = await API.request('/auth/admin/login', { method: 'POST', body: { identifier, password } });
        API.showToast('Admin login verified. Redirecting...', 'success', 2000);
        window.location.href = res.redirect || '/admin';
      } catch (err) {
        API.showBanner(errorEl, err.message || 'Admin login failed.', true);
      } finally {
        API.setButtonLoading(submitBtn, false);
      }
    });
  });
})();
