(function () {
  'use strict';

  const API = window.FindItAPI;

  async function getCurrentUser() {
    try {
      const data = await API.request('/auth/me');
      return data.user || null;
    } catch (_err) {
      return null;
    }
  }

  async function requireAuth(requiredRole = null) {
    const user = await getCurrentUser();
    if (!user) {
      window.location.replace(requiredRole === 'admin' ? '/admin/login' : '/login');
      return null;
    }
    if (requiredRole && user.role !== requiredRole) {
      window.location.replace(user.role === 'admin' ? '/admin' : '/dashboard');
      return null;
    }
    return user;
  }

  async function redirectIfAuthenticated() {
    const user = await getCurrentUser();
    if (user) {
      window.location.replace(user.role === 'admin' ? '/admin' : '/dashboard');
    }
  }

  async function logout(redirectUrl = '/login') {
    try {
      await API.request('/auth/logout', { method: 'POST' });
    } catch (_err) {
      // Proceed to login screen
    }
    window.location.replace(redirectUrl);
  }

  window.FindItAuth = {
    getCurrentUser,
    requireAuth,
    redirectIfAuthenticated,
    logout
  };
})();
