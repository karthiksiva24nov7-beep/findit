(function () {
  'use strict';

  const API = window.FindItAPI;

  async function initLanding() {
    const statusEl = document.getElementById('systemStatusText');
    if (!statusEl) return;

    try {
      const health = await API.request('/health');
      if (health && health.database === 'connected') {
        statusEl.textContent = 'System Online • MongoDB Connected';
        statusEl.style.color = '#4bf0b4';
      } else {
        statusEl.textContent = 'Backend reachable • Database unavailable';
        statusEl.style.color = '#ffd06d';
      }
    } catch (_err) {
      statusEl.textContent = 'Backend offline • Start server with npm run dev';
      statusEl.style.color = '#ff8ea5';
    }
  }

  document.addEventListener('DOMContentLoaded', initLanding);
})();
