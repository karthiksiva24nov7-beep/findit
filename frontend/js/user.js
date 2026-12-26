(function () {
  'use strict';

  const API = window.FindItAPI;
  const Auth = window.FindItAuth;
  const esc = API.escapeHtml;

  let activeReportType = 'lost';
  let matchCache = new Map();

  const VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: 'Your live campus recovery overview' },
    'report-lost': { title: 'Report Lost Item', subtitle: 'Include a private detail for safe verification' },
    'report-found': { title: 'Report Found Item', subtitle: 'Help return an item safely' },
    'my-reports': { title: 'My Reports', subtitle: 'Manage your lost & found reports' },
    matches: { title: 'Suggested Matches', subtitle: 'AI suggestions with full explainability' },
    history: { title: 'Match History', subtitle: 'Confirmed, rejected, and handed-over cases' },
    notifications: { title: 'Notifications', subtitle: 'In-app match, claim, and handover alerts' },
    profile: { title: 'My Profile', subtitle: 'Update your account details' }
  };

  function switchView(id) {
    if (!VIEW_META[id]) return;
    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === id));
    document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === `view-${id}`));
    document.getElementById('pageTitle').textContent = VIEW_META[id].title;
    document.getElementById('pageSubtitle').textContent = VIEW_META[id].subtitle;
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarOverlay').classList.remove('open');

    if (id === 'dashboard') loadDashboard();
    if (id === 'my-reports') loadMyReports();
    if (id === 'matches') loadMatches(false);
    if (id === 'history') loadMatches(true);
    if (id === 'notifications') loadNotifications();
    if (id === 'profile') loadProfile();
  }

  async function loadDashboard() {
    try {
      const data = await API.request('/users/profile');
      const s = data.stats || {};
      document.getElementById('statLost').textContent = s.totalLost ?? 0;
      document.getElementById('statFound').textContent = s.totalFound ?? 0;
      document.getElementById('statMatches').textContent = s.possibleMatches ?? 0;
      document.getElementById('statNotifs').textContent = s.unreadNotifications ?? 0;

      const badge = document.getElementById('notifBadge');
      if ((s.unreadNotifications || 0) > 0) {
        badge.textContent = s.unreadNotifications;
        badge.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
      }

      const acts = data.recentActivities || [];
      document.getElementById('userActivityList').innerHTML = acts.length === 0
        ? `<div class="empty-state"><p>No activity yet. Submit your first report!</p></div>`
        : acts.map((a) => `
            <div class="activity-item">
              <span class="activity-dot ${esc(a.actorRole)}"></span>
              <div class="activity-content"><p>${esc(a.description)}</p><span>${esc(API.formatDateTime(a.timestamp))}</span></div>
            </div>`).join('');
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  function bindReportForm(type) {
    const isLost = type === 'lost';
    const form = document.getElementById(isLost ? 'lostItemForm' : 'foundItemForm');
    const errEl = document.getElementById(isLost ? 'lostFormError' : 'foundFormError');
    const okEl = document.getElementById(isLost ? 'lostFormSuccess' : 'foundFormSuccess');
    const btn = document.getElementById(isLost ? 'lostSubmitBtn' : 'foundSubmitBtn');
    const dateEl = document.getElementById(isLost ? 'lostDate' : 'foundDate');
    if (dateEl) dateEl.max = new Date().toISOString().slice(0, 10);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      API.showBanner(errEl, '', false);
      API.showBanner(okEl, '', false);
      API.setButtonLoading(btn, true, 'Submitting...');
      try {
        const res = await API.request(`/items/${type}`, { method: 'POST', body: new FormData(form) });
        const msg = `Saved! Scanned ${res.agentSummary?.comparisonsPerformed ?? 0} candidate(s) and found ${res.agentSummary?.newMatches ?? 0} match(es).`;
        API.showBanner(okEl, msg, true);
        API.showToast(msg, 'success');
        form.reset();
        loadDashboard();
      } catch (err) {
        API.showBanner(errEl, err.message, true);
      } finally {
        API.setButtonLoading(btn, false);
      }
    });
  }

  async function loadMyReports() {
    const c = document.getElementById('myReportsTableContainer');
    c.innerHTML = `<div class="loading-state"><span class="spinner"></span> Loading reports...</div>`;
    try {
      const data = await API.request(`/items/${activeReportType}?limit=50`);
      const items = data.items || [];
      if (items.length === 0) {
        c.innerHTML = `<div class="empty-state"><h4>No ${esc(activeReportType)} reports yet</h4></div>`;
        return;
      }
      const dateCol = activeReportType === 'lost' ? 'dateLost' : 'dateFound';
      c.innerHTML = `
        <div class="table-wrap"><table>
          <thead><tr><th>Item</th><th>Colour</th><th>Location</th><th>Date</th><th>Private Detail (Only You/Admin)</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${items.map((i) => `
              <tr>
                <td><strong>${esc(i.itemName)}</strong><div style="font-size:0.75rem;color:var(--text-muted);">${esc(i.category)}</div></td>
                <td>${esc(i.colour || '(blank)')}</td>
                <td>${esc(i.location)}</td>
                <td>${esc(API.formatDate(i[dateCol]))}</td>
                <td style="font-size:0.8rem;color:#ffd06d;">${esc(i.privateDetail || '—')}</td>
                <td>${API.statusBadge(i.status)}</td>
                <td><button class="btn btn-danger btn-sm" data-del="${esc(i._id)}">Delete</button></td>
              </tr>`).join('')}
          </tbody>
        </table></div>`;

      c.querySelectorAll('[data-del]').forEach((b) =>
        b.addEventListener('click', async () => {
          const ok = await API.showConfirm('Delete Report', 'Permanently delete this report?', 'Delete');
          if (!ok) return;
          try {
            await API.request(`/items/${activeReportType}/${b.dataset.del}`, { method: 'DELETE' });
            API.showToast('Report deleted.', 'success');
            loadMyReports();
            loadDashboard();
          } catch (err) {
            API.showToast(err.message, 'error');
          }
        })
      );
    } catch (err) {
      c.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  function renderStudentMatchCard(m, isHistory) {
    const l = m.lostItemId || {};
    const f = m.foundItemId || {};
    const route = m.routeComparison;
    return `
      <article class="glass-card match-card">
        <div class="match-card-top">
          <div class="match-score-badge">
            <div class="score-circle ${esc(m.confidenceLevel)}">${esc(m.matchingScore)}%</div>
            <div>
              <div style="font-weight:700;">${esc(l.itemName || 'Lost')} ↔ ${esc(f.itemName || 'Found')}</div>
              <div style="font-size:0.79rem;color:var(--text-muted);">
                Naive Bayes: <strong>${esc(m.naiveBayesProbability)}%</strong> • Rules fired: <strong>${(m.firedRules || []).length}</strong>
                ${route ? ` • Route: <strong>${esc(route.optimalCostMeters)}m</strong>` : ''}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${API.statusBadge(m.confidenceLevel)}
            ${API.statusBadge(m.verificationStatus)}
          </div>
        </div>
        <div class="match-compare">
          <div class="compare-box">
            <h4>Lost Report</h4>
            <div class="compare-meta">
              <span>${esc(l.itemName || '—')} (${esc(l.colour || 'colour missing')})</span>
              <span>${esc(l.location || '—')} • ${esc(API.formatDate(l.dateLost))}</span>
              ${l.privateDetail ? `<span style="color:#ffd06d;">Your private detail: ${esc(l.privateDetail)}</span>` : '<span style="color:var(--text-muted);">Other student’s private detail is hidden.</span>'}
            </div>
          </div>
          <div class="compare-box">
            <h4>Found Report</h4>
            <div class="compare-meta">
              <span>${esc(f.itemName || '—')} (${esc(f.colour || 'colour missing')})</span>
              <span>${esc(f.location || '—')} • ${esc(API.formatDate(f.dateFound))}</span>
              ${f.privateDetail ? `<span style="color:#ffd06d;">Your private detail: ${esc(f.privateDetail)}</span>` : '<span style="color:var(--text-muted);">Other student’s private detail is hidden.</span>'}
            </div>
          </div>
        </div>
        ${m.handover && m.handover.recorded ? `<div class="form-success-banner show">Handed over to <strong>${esc(m.handover.recipientName)}</strong> at ${esc(m.handover.deskLocation)} on ${esc(API.formatDateTime(m.handover.recordedAt))}.</div>` : ''}
        <div class="match-actions">
          <button class="btn btn-secondary btn-sm" data-why="${esc(m._id)}">Why This Match?</button>
          ${!isHistory && m.verificationStatus === 'pending' ? `<button class="btn btn-primary btn-sm" data-claim="${esc(m._id)}">Claim This Item</button>` : ''}
        </div>
      </article>`;
  }

  async function loadMatches(historyOnly = false) {
    const container = document.getElementById(historyOnly ? 'userHistoryContainer' : 'userMatchesContainer');
    container.innerHTML = `<div class="loading-state"><span class="spinner"></span> Loading matches...</div>`;
    try {
      const url = historyOnly ? '/agent/matches?history=true' : '/agent/matches?verificationStatus=pending';
      const data = await API.request(url);
      const list = data.matches || [];
      if (list.length === 0) {
        container.innerHTML = `<div class="empty-state"><h4>${historyOnly ? 'No completed match history yet' : 'No pending suggested matches yet'}</h4></div>`;
        return;
      }
      for (const m of list) matchCache.set(m._id, m);
      container.innerHTML = list.map((m) => renderStudentMatchCard(m, historyOnly)).join('');
      container.querySelectorAll('[data-why]').forEach((b) =>
        b.addEventListener('click', () => API.openWhyMatchModal(matchCache.get(b.dataset.why)))
      );
      container.querySelectorAll('[data-claim]').forEach((b) =>
        b.addEventListener('click', () => openClaimModal(b.dataset.claim))
      );
    } catch (err) {
      container.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  function openClaimModal(matchId) {
    API.openModal(
      'Submit Ownership Claim',
      `<div id="claimErr" class="form-error-banner"></div>
       <p style="font-size:0.86rem;color:var(--text-secondary);margin-bottom:14px;">An admin will check your proof against the hidden identifying detail before approving handover.</p>
       <form id="claimForm">
         <div class="form-group"><label class="form-label">Claim Message <span class="req">*</span></label><textarea class="form-textarea" id="claimMsg" placeholder="Explain where/when you lost it." required></textarea></div>
         <div class="form-group"><label class="form-label">Private Identifying Proof <span class="req">*</span></label><input class="form-input" id="claimProof" placeholder="e.g. sticker, card number ending, lock-screen photo..." required /></div>
       </form>`,
      `<button class="btn btn-secondary" id="claimCancel">Cancel</button><button class="btn btn-primary" id="claimSubmit">Submit Claim</button>`
    );
    document.getElementById('claimCancel').addEventListener('click', API.closeModal);
    document.getElementById('claimSubmit').addEventListener('click', async () => {
      const errEl = document.getElementById('claimErr');
      const btn = document.getElementById('claimSubmit');
      API.setButtonLoading(btn, true, 'Submitting...');
      try {
        const res = await API.request(`/agent/matches/${matchId}/claim`, {
          method: 'POST',
          body: {
            message: document.getElementById('claimMsg').value.trim(),
            verificationProof: document.getElementById('claimProof').value.trim()
          }
        });
        API.showToast(res.message, 'success');
        API.closeModal();
        loadDashboard();
      } catch (err) {
        API.showBanner(errEl, err.message, true);
      } finally {
        API.setButtonLoading(btn, false);
      }
    });
  }

  async function loadNotifications() {
    const el = document.getElementById('notificationsList');
    el.innerHTML = `<div class="loading-state"><span class="spinner"></span> Loading notifications...</div>`;
    try {
      const res = await API.request('/users/notifications');
      const list = res.notifications || [];
      if (list.length === 0) {
        el.innerHTML = `<div class="empty-state"><h4>No notifications yet</h4></div>`;
        return;
      }
      el.innerHTML = list.map((n) => `
        <div class="activity-item" style="border-color:${n.isRead ? 'rgba(94,168,255,0.08)' : 'rgba(0,224,255,0.45)'};">
          <span class="activity-dot" style="background:${n.isRead ? '#6880a8' : '#00e0ff'};"></span>
          <div class="activity-content">
            <p><strong>${esc(n.title)}</strong> — ${esc(n.message)}</p>
            <span>${esc(API.formatDateTime(n.createdAt))}</span>
          </div>
          ${!n.isRead ? `<button class="btn btn-secondary btn-sm" data-read="${esc(n._id)}">Mark Read</button>` : ''}
        </div>`).join('');
      el.querySelectorAll('[data-read]').forEach((b) =>
        b.addEventListener('click', async () => {
          await API.request(`/users/notifications/${b.dataset.read}/read`, { method: 'POST' });
          loadNotifications();
          loadDashboard();
        })
      );
    } catch (err) {
      el.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  async function loadProfile() {
    try {
      const { user } = await API.request('/users/profile');
      document.getElementById('profileAvatar').textContent = (user.name || 'S').charAt(0).toUpperCase();
      document.getElementById('profileDisplayName').textContent = user.name;
      document.getElementById('profileDisplayMeta').textContent = `@${user.username} • ${user.email}`;
      document.getElementById('profileName').value = user.name;
      document.getElementById('profileUsername').value = user.username;
      document.getElementById('profileEmail').value = user.email;
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    API.bindGlobalModalClose();
    const user = await Auth.requireAuth('user');
    if (!user) return;

    document.getElementById('topbarAvatar').textContent = (user.name || 'S').charAt(0).toUpperCase();
    document.getElementById('topbarName').textContent = user.name;

    API.populateCategorySelect(document.getElementById('lostCategory'));
    API.populateCategorySelect(document.getElementById('foundCategory'));
    bindReportForm('lost');
    bindReportForm('found');

    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
    document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.jump)));
    document.getElementById('logoutBtn').addEventListener('click', () => Auth.logout('/login'));
    document.getElementById('refreshDashBtn').addEventListener('click', loadDashboard);
    document.getElementById('mobileMenuBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebarOverlay').classList.toggle('open');
    });
    document.getElementById('sidebarOverlay').addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarOverlay').classList.remove('open');
    });
    document.querySelectorAll('#myReportsTabs .tab-btn').forEach((t) =>
      t.addEventListener('click', () => {
        document.querySelectorAll('#myReportsTabs .tab-btn').forEach((x) => x.classList.remove('active'));
        t.classList.add('active');
        activeReportType = t.dataset.type;
        loadMyReports();
      })
    );
    document.getElementById('runUserScanBtn').addEventListener('click', async (e) => {
      API.setButtonLoading(e.currentTarget, true, 'Scanning...');
      try {
        const res = await API.request('/agent/analyze', { method: 'POST', body: {} });
        API.showToast(res.message, 'success');
        loadMatches(false);
        loadDashboard();
      } catch (err) {
        API.showToast(err.message, 'error');
      } finally {
        API.setButtonLoading(e.currentTarget, false);
      }
    });
    document.getElementById('markAllReadBtn').addEventListener('click', async () => {
      await API.request('/users/notifications/read-all', { method: 'POST' });
      loadNotifications();
      loadDashboard();
    });
    document.getElementById('profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('profileError');
      const okEl = document.getElementById('profileSuccess');
      API.showBanner(errEl, '', false);
      API.showBanner(okEl, '', false);
      try {
        const res = await API.request('/users/profile', {
          method: 'PUT',
          body: {
            name: document.getElementById('profileName').value.trim(),
            username: document.getElementById('profileUsername').value.trim().toLowerCase(),
            email: document.getElementById('profileEmail').value.trim().toLowerCase()
          }
        });
        API.showBanner(okEl, res.message, true);
        loadProfile();
      } catch (err) {
        API.showBanner(errEl, err.message, true);
      }
    });

    loadDashboard();
  });
})();
