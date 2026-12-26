(function () {
  'use strict';

  const API = window.FindItAPI;
  const Auth = window.FindItAuth;
  const esc = API.escapeHtml;
  const matchCache = new Map();

  const VIEW_META = {
    overview: { title: 'Overview', subtitle: 'Live MongoDB metrics, claims & Naive Bayes accuracy' },
    claims: { title: 'Verify Claims', subtitle: 'Compare proof against hidden privateDetail' },
    matches: { title: 'Matches & Handover', subtitle: 'Confirm/Reject updates Naive Bayes online learning' },
    csp: { title: 'CSP Assignment', subtitle: 'Optimal one-to-one pairing with backtracking' },
    learning: { title: 'Naive Bayes Learning', subtitle: 'Synthetic test accuracy before vs after feedback' },
    reports: { title: 'Manage Reports', subtitle: 'All lost & found reports (admin view)' },
    users: { title: 'Manage Users', subtitle: 'Registered student & admin accounts' },
    activity: { title: 'Activity Log', subtitle: 'Audit trail of real events' }
  };

  function switchView(id) {
    if (!VIEW_META[id]) return;
    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === id));
    document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === `view-${id}`));
    document.getElementById('pageTitle').textContent = VIEW_META[id].title;
    document.getElementById('pageSubtitle').textContent = VIEW_META[id].subtitle;
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarOverlay').classList.remove('open');

    if (id === 'overview') loadOverview();
    if (id === 'claims') loadClaims();
    if (id === 'matches') loadMatches();
    if (id === 'csp') loadCSP();
    if (id === 'learning') loadLearning();
    if (id === 'reports') loadReports();
    if (id === 'users') loadUsers();
    if (id === 'activity') loadActivities();
  }

  function renderCategoryChart(lostCats = [], foundCats = []) {
    const el = document.getElementById('categoryChart');
    const map = new Map();
    for (const r of [...lostCats, ...foundCats]) map.set(r._id, (map.get(r._id) || 0) + r.count);
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 7);
    if (!entries.length) { el.innerHTML = `<div class="empty-state"><p>No reports yet.</p></div>`; return; }
    const max = Math.max(...entries.map((e) => e[1]), 1);
    el.innerHTML = entries.map(([label, count]) => `
      <div class="bar-row">
        <span class="bar-row-label">${esc(label)}</span>
        <div class="progress-track"><div class="progress-fill" style="width:${(count / max) * 100}%;"></div></div>
        <span class="bar-row-count">${count}</span>
      </div>`).join('');
  }

  function renderStatusDonut(b = {}) {
    const el = document.getElementById('statusChart');
    const pending = b.pending || 0, matched = b.matched || 0, handed = b.handedOver || 0;
    const total = pending + matched + handed;
    if (!total) { el.innerHTML = `<div class="empty-state"><p>No items yet.</p></div>`; return; }
    const r = 56, c = 2 * Math.PI * r;
    const pL = (pending / total) * c, mL = (matched / total) * c, hL = (handed / total) * c;
    el.innerHTML = `
      <svg width="150" height="150" viewBox="0 0 150 150">
        <circle cx="75" cy="75" r="${r}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="18"></circle>
        <circle cx="75" cy="75" r="${r}" fill="none" stroke="#f5b73b" stroke-width="18" stroke-dasharray="${pL} ${c - pL}" transform="rotate(-90 75 75)"></circle>
        <circle cx="75" cy="75" r="${r}" fill="none" stroke="#00e0ff" stroke-width="18" stroke-dasharray="${mL} ${c - mL}" stroke-dashoffset="${-pL}" transform="rotate(-90 75 75)"></circle>
        <circle cx="75" cy="75" r="${r}" fill="none" stroke="#10d992" stroke-width="18" stroke-dasharray="${hL} ${c - hL}" stroke-dashoffset="${-(pL + mL)}" transform="rotate(-90 75 75)"></circle>
        <text x="75" y="72" text-anchor="middle" fill="#eef4ff" font-size="20" font-weight="700">${total}</text>
        <text x="75" y="89" text-anchor="middle" fill="#6880a8" font-size="10">ITEMS</text>
      </svg>
      <div class="donut-legend">
        <div class="legend-item"><span class="legend-swatch" style="background:#f5b73b;"></span>Pending: <strong>${pending}</strong></div>
        <div class="legend-item"><span class="legend-swatch" style="background:#00e0ff;"></span>Matched/Claimed: <strong>${matched}</strong></div>
        <div class="legend-item"><span class="legend-swatch" style="background:#10d992;"></span>Handed Over: <strong>${handed}</strong></div>
      </div>`;
  }

  async function loadOverview() {
    try {
      const data = await API.request('/admin/dashboard');
      const s = data.stats || {};
      document.getElementById('admUsers').textContent = s.totalUsers ?? 0;
      document.getElementById('admItems').textContent = `${s.totalLost ?? 0} / ${s.totalFound ?? 0}`;
      document.getElementById('admClaims').textContent = s.pendingClaims ?? 0;
      document.getElementById('admHandedOver').textContent = s.handedOverMatches ?? 0;
      document.getElementById('admNbBase').textContent = `${s.nbBaselineAccuracy ?? 0}%`;
      const baseSub = document.getElementById('admNbBaseSub');
      if (baseSub && data.modelReport?.testSetSize) baseSub.textContent = `Separate synthetic test set (${data.modelReport.testSetSize} items)`;
      document.getElementById('admNbCurr').textContent = `${s.nbCurrentAccuracy ?? 0}%`;
      document.getElementById('admNbUpdates').textContent = `${s.nbAdminUpdates ?? 0} admin Confirm/Reject update(s)`;
      document.getElementById('admConfirmed').textContent = s.confirmedMatches ?? 0;

      const cb = document.getElementById('claimsBadge');
      if ((s.pendingClaims || 0) > 0) { cb.textContent = s.pendingClaims; cb.style.display = 'inline-flex'; }
      else cb.style.display = 'none';

      renderCategoryChart(data.charts?.lostByCategory, data.charts?.foundByCategory);
      renderStatusDonut(data.charts?.statusBreakdown);

      const acts = data.recentActivities || [];
      document.getElementById('overviewActivityList').innerHTML = acts.length === 0
        ? `<div class="empty-state"><p>No activity yet.</p></div>`
        : acts.map((a) => `
            <div class="activity-item">
              <span class="activity-dot ${esc(a.actorRole)}"></span>
              <div class="activity-content"><p>${esc(a.description)}</p><span>${esc(API.formatDateTime(a.timestamp))} • ${esc(a.actorRole)}</span></div>
            </div>`).join('');
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  async function loadClaims() {
    const c = document.getElementById('claimsContainer');
    c.innerHTML = `<div class="loading-state"><span class="spinner"></span> Loading claims...</div>`;
    try {
      const { claims } = await API.request('/agent/claims');
      if (!claims || claims.length === 0) {
        c.innerHTML = `<div class="empty-state"><h4>No student claims submitted yet</h4></div>`;
        return;
      }
      c.innerHTML = claims.map((cl) => `
        <article class="glass-card match-card">
          <div class="match-card-top">
            <div>
              <strong>${esc(cl.claimantId?.name || 'Student')} (@${esc(cl.claimantId?.username || '—')})</strong>
              <div style="font-size:0.8rem;color:var(--text-muted);">Claiming: ${esc(cl.lostItemId?.itemName || '—')} ↔ ${esc(cl.foundItemId?.itemName || '—')} (score ${cl.matchId?.matchingScore ?? '—'}%)</div>
            </div>
            ${API.statusBadge(cl.status)}
          </div>
          <div class="match-compare">
            <div class="compare-box">
              <h4>Student Claim &amp; Proof</h4>
              <div class="compare-meta">
                <span><strong>Message:</strong> ${esc(cl.message)}</span>
                <span style="color:var(--cyan);"><strong>Proof provided:</strong> ${esc(cl.verificationProof || '—')}</span>
              </div>
            </div>
            <div class="compare-box" style="border-color:rgba(245,183,59,0.4);">
              <h4>Hidden Identifying Detail</h4>
              <div class="compare-meta">
                <span style="color:#ffd06d;"><strong>Lost report:</strong> ${esc(cl.lostItemId?.privateDetail || '(none)')}</span>
                <span style="color:#ffd06d;"><strong>Found report:</strong> ${esc(cl.foundItemId?.privateDetail || '(none)')}</span>
              </div>
            </div>
          </div>
          ${cl.status === 'pending' ? `
            <div class="match-actions">
              <span style="font-size:0.78rem;color:var(--text-muted);">Submitted ${esc(API.formatDateTime(cl.createdAt))}</span>
              <div style="display:flex;gap:8px;">
                <button class="btn btn-success btn-sm" data-cl-dec="approved" data-id="${esc(cl._id)}">Approve Claim</button>
                <button class="btn btn-danger btn-sm" data-cl-dec="rejected" data-id="${esc(cl._id)}">Reject Claim</button>
              </div>
            </div>` : `<span style="font-size:0.78rem;color:var(--text-muted);">Reviewed ${esc(API.formatDateTime(cl.reviewedAt))} ${cl.adminNotes ? `• Notes: ${esc(cl.adminNotes)}` : ''}</span>`}
        </article>`).join('');

      c.querySelectorAll('[data-cl-dec]').forEach((b) =>
        b.addEventListener('click', async () => {
          const decision = b.dataset.clDec;
          try {
            const res = await API.request(`/agent/claims/${b.dataset.id}/review`, {
              method: 'POST', body: { decision }
            });
            API.showToast(res.message, 'success');
            loadClaims();
            loadOverview();
          } catch (err) {
            API.showToast(err.message, 'error');
          }
        })
      );
    } catch (err) {
      c.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  async function loadMatches() {
    const c = document.getElementById('admMatchesContainer');
    c.innerHTML = `<div class="loading-state"><span class="spinner"></span> Loading matches...</div>`;
    const st = document.getElementById('admMatchFilter').value;
    const qs = st ? `?verificationStatus=${encodeURIComponent(st)}` : '';
    try {
      const { matches } = await API.request(`/admin/matches${qs}`);
      if (!matches || matches.length === 0) {
        c.innerHTML = `<div class="empty-state"><h4>No matches found</h4></div>`;
        return;
      }
      for (const m of matches) matchCache.set(m._id, m);

      c.innerHTML = matches.map((m) => {
        const l = m.lostItemId || {}, f = m.foundItemId || {};
        return `
          <article class="glass-card match-card">
            <div class="match-card-top">
              <div class="match-score-badge">
                <div class="score-circle ${esc(m.confidenceLevel)}">${esc(m.matchingScore)}%</div>
                <div>
                  <div style="font-weight:700;">${esc(l.itemName || 'Lost')} ↔ ${esc(f.itemName || 'Found')}</div>
                  <div style="font-size:0.79rem;color:var(--text-muted);">
                    NB: <strong>${esc(m.naiveBayesProbability)}%</strong> • Rules: <strong>${esc(m.ruleScore)}/100</strong> • ${esc(l.reportedBy?.username || '—')} ↔ ${esc(f.reportedBy?.username || '—')}
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${API.statusBadge(m.confidenceLevel)} ${API.statusBadge(m.verificationStatus)}
              </div>
            </div>
            <div class="match-compare">
              <div class="compare-box"><h4>Lost Report</h4><div class="compare-meta"><span>${esc(l.location)} • ${esc(l.colour || '(blank)')}</span><span style="color:#ffd06d;">Private: ${esc(l.privateDetail || '—')}</span></div></div>
              <div class="compare-box"><h4>Found Report</h4><div class="compare-meta"><span>${esc(f.location)} • ${esc(f.colour || '(blank)')}</span><span style="color:#ffd06d;">Private: ${esc(f.privateDetail || '—')}</span></div></div>
            </div>
            ${m.handover && m.handover.recorded ? `<div class="form-success-banner show">Handed over to <strong>${esc(m.handover.recipientName)}</strong> at ${esc(m.handover.deskLocation)} on ${esc(API.formatDateTime(m.handover.recordedAt))}.</div>` : ''}
            <div class="match-actions">
              <button class="btn btn-secondary btn-sm" data-why="${esc(m._id)}">Why This Match?</button>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${m.verificationStatus === 'pending' ? `
                  <button class="btn btn-success btn-sm" data-dec="confirmed" data-id="${esc(m._id)}">Confirm</button>
                  <button class="btn btn-danger btn-sm" data-dec="rejected" data-id="${esc(m._id)}">Reject</button>` : ''}
                ${m.verificationStatus === 'confirmed' ? `<button class="btn btn-primary btn-sm" data-handover="${esc(m._id)}" data-default-name="${esc(l.reportedBy?.name || '')}">Record Handover</button>` : ''}
              </div>
            </div>
          </article>`;
      }).join('');

      c.querySelectorAll('[data-why]').forEach((b) =>
        b.addEventListener('click', () => API.openWhyMatchModal(matchCache.get(b.dataset.why)))
      );
      c.querySelectorAll('[data-dec]').forEach((b) =>
        b.addEventListener('click', async () => {
          const decision = b.dataset.dec;
          try {
            const res = await API.request(`/agent/matches/${b.dataset.id}/verify`, {
              method: 'POST', body: { decision }
            });
            API.showToast(res.message, 'success', 6000);
            loadMatches();
            loadOverview();
          } catch (err) {
            API.showToast(err.message, 'error');
          }
        })
      );
      c.querySelectorAll('[data-handover]').forEach((b) =>
        b.addEventListener('click', () => openHandoverModal(b.dataset.handover, b.dataset.defaultName))
      );
    } catch (err) {
      c.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  function openHandoverModal(matchId, defaultName = '') {
    API.openModal(
      'Record Item Handover',
      `<div id="hoErr" class="form-error-banner"></div>
       <form>
         <div class="form-group"><label class="form-label">Recipient Full Name <span class="req">*</span></label><input class="form-input" id="hoName" value="${esc(defaultName)}" required /></div>
         <div class="form-group"><label class="form-label">Desk Location</label><input class="form-input" id="hoDesk" value="Collection Desk (Student Center)" /></div>
         <div class="form-group"><label class="form-label">Notes</label><textarea class="form-textarea" id="hoNotes" style="min-height:70px;" placeholder="ID verified, signed register..."></textarea></div>
       </form>`,
      `<button class="btn btn-secondary" id="hoCancel">Cancel</button><button class="btn btn-primary" id="hoSubmit">Complete Handover</button>`
    );
    document.getElementById('hoCancel').addEventListener('click', API.closeModal);
    document.getElementById('hoSubmit').addEventListener('click', async () => {
      try {
        const res = await API.request(`/agent/matches/${matchId}/handover`, {
          method: 'POST',
          body: {
            recipientName: document.getElementById('hoName').value.trim(),
            deskLocation: document.getElementById('hoDesk').value.trim(),
            notes: document.getElementById('hoNotes').value.trim()
          }
        });
        API.showToast(res.message, 'success');
        API.closeModal();
        loadMatches();
        loadOverview();
      } catch (err) {
        API.showBanner(document.getElementById('hoErr'), err.message, true);
      }
    });
  }

  async function loadCSP() {
    const c = document.getElementById('cspContainer');
    c.innerHTML = `<div class="loading-state"><span class="spinner"></span> Solving CSP backtracking...</div>`;
    try {
      const { csp } = await API.request('/agent/csp');
      c.innerHTML = `
        <div class="stats-grid">
          <div class="glass-card stat-card"><div><div class="stat-card-label">Pairs Assigned</div><div class="stat-card-value">${csp.assignedCount}</div></div></div>
          <div class="glass-card stat-card"><div><div class="stat-card-label">Total Match Score</div><div class="stat-card-value">${csp.totalScore}</div></div></div>
          <div class="glass-card stat-card"><div><div class="stat-card-label">Nodes Visited</div><div class="stat-card-value">${csp.nodesVisited}</div></div></div>
          <div class="glass-card stat-card"><div><div class="stat-card-label">Backtracks / Prunes</div><div class="stat-card-value">${csp.backtracks}</div></div></div>
        </div>
        <div class="form-success-banner show">All-Different Constraint Satisfied (no found item assigned twice): <strong>${csp.constraintSatisfied ? 'YES ✓' : 'NO'}</strong></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Lost Report</th><th>Assigned Found Item</th><th>Match Score</th></tr></thead>
          <tbody>
            ${csp.assignments.length === 0
              ? `<tr><td colspan="3" style="text-align:center;">No active eligible pairs to assign.</td></tr>`
              : csp.assignments.map((a) => `<tr><td><strong>${esc(a.lostName)}</strong> (${esc(a.lostLocation)})</td><td><strong>${esc(a.foundName)}</strong> (${esc(a.foundLocation)})</td><td>${esc(a.score)}%</td></tr>`).join('')}
          </tbody>
        </table></div>
        <h4 style="margin:18px 0 8px;">Backtracking Trace (first ${csp.trace.length} steps)</h4>
        <div class="compare-box" style="font-size:0.8rem;max-height:220px;overflow-y:auto;">${csp.trace.map((t) => `<div>• ${esc(t)}</div>`).join('')}</div>`;
    } catch (err) {
      c.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  async function loadLearning() {
    const c = document.getElementById('learningContainer');
    c.innerHTML = `<div class="loading-state"><span class="spinner"></span> Loading Naive Bayes metrics...</div>`;
    try {
      const { model } = await API.request('/agent/model');
      const b = model.baselineMetrics || {};
      const curr = model.currentMetrics || {};
      c.innerHTML = `
        <div class="reasoning-box" style="margin-bottom:16px;"><strong>Data Label:</strong> ${esc(model.dataLabel)} • Training examples: <strong>${model.trainingExamples}</strong> • Separate held-out test set: <strong>${model.testSetSize}</strong> • Admin Confirm/Reject updates: <strong>${model.adminUpdates}</strong></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Metric (on Held-Out Synthetic Test Set)</th><th>Before Learning (Baseline)</th><th>After Admin Feedback (Current)</th></tr></thead>
          <tbody>
            <tr><td><strong>Accuracy</strong></td><td>${b.accuracy ?? 0}% (${b.correct ?? 0}/${b.total ?? 0})</td><td style="color:var(--cyan);font-weight:700;">${curr.accuracy ?? 0}% (${curr.correct ?? 0}/${curr.total ?? 0})</td></tr>
            <tr><td>Precision</td><td>${b.precision ?? 0}%</td><td>${curr.precision ?? 0}%</td></tr>
            <tr><td>Recall</td><td>${b.recall ?? 0}%</td><td>${curr.recall ?? 0}%</td></tr>
            <tr><td>Confusion Matrix (TP / FP / TN / FN)</td><td>${b.tp ?? 0} / ${b.fp ?? 0} / ${b.tn ?? 0} / ${b.fn ?? 0}</td><td>${curr.tp ?? 0} / ${curr.fp ?? 0} / ${curr.tn ?? 0} / ${curr.fn ?? 0}</td></tr>
            <tr><td>Class Counts (match / no_match)</td><td colspan="2">${model.classCounts?.match ?? 0} / ${model.classCounts?.no_match ?? 0}</td></tr>
          </tbody>
        </table></div>
        <h4 style="margin:18px 0 8px;">Recent Admin Feedback Updates</h4>
        <div class="activity-list">
          ${(model.recentFeedback || []).length === 0
            ? `<p style="color:var(--text-muted);font-size:0.86rem;">No admin Confirm/Reject decisions recorded yet. Confirm or Reject a match in "Matches & Handover" to see Naive Bayes learn live!</p>`
            : model.recentFeedback.map((f) => `
              <div class="activity-item">
                <span class="activity-dot ${f.decision === 'confirmed' ? 'user' : 'admin'}"></span>
                <div class="activity-content">
                  <p><strong>${esc(f.decision.toUpperCase())}</strong> by @${esc(f.adminUsername)} — Test Accuracy: ${f.accuracyBefore}% → <strong>${f.accuracyAfter}%</strong></p>
                  <span>${esc(API.formatDateTime(f.timestamp))}</span>
                </div>
              </div>`).join('')}
        </div>`;
    } catch (err) {
      c.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  async function loadReports() {
    const c = document.getElementById('reportsTableContainer');
    c.innerHTML = `<div class="loading-state"><span class="spinner"></span> Loading reports...</div>`;
    const type = document.getElementById('reportsTypeFilter').value;
    const search = document.getElementById('reportsSearch').value.trim();
    const qs = new URLSearchParams({ type, limit: '40' });
    if (search) qs.set('search', search);
    try {
      const { reports } = await API.request(`/admin/reports?${qs.toString()}`);
      if (!reports.length) { c.innerHTML = `<div class="empty-state"><h4>No reports found</h4></div>`; return; }
      c.innerHTML = `
        <div class="table-wrap"><table>
          <thead><tr><th>Type</th><th>Item</th><th>Location</th><th>Reporter</th><th>Private Detail</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${reports.map((r) => `
              <tr>
                <td><span class="badge ${r.reportType === 'lost' ? 'badge-rose' : 'badge-blue'}">${esc(r.reportType)}</span></td>
                <td><strong>${esc(r.itemName)}</strong></td>
                <td>${esc(r.location)}</td>
                <td>@${esc(r.reportedBy?.username || '—')}</td>
                <td style="font-size:0.78rem;color:#ffd06d;">${esc(r.privateDetail || '—')}</td>
                <td>${API.statusBadge(r.status)}</td>
                <td><button class="btn btn-danger btn-sm" data-del="${esc(r._id)}" data-type="${esc(r.reportType)}">Delete</button></td>
              </tr>`).join('')}
          </tbody>
        </table></div>`;
      c.querySelectorAll('[data-del]').forEach((b) =>
        b.addEventListener('click', async () => {
          const ok = await API.showConfirm('Delete Report', 'Permanently delete this report?', 'Delete');
          if (!ok) return;
          await API.request(`/admin/reports/${b.dataset.del}?type=${encodeURIComponent(b.dataset.type)}`, { method: 'DELETE' });
          API.showToast('Deleted.', 'success');
          loadReports();
          loadOverview();
        })
      );
    } catch (err) {
      c.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  async function loadUsers() {
    const c = document.getElementById('usersTableContainer');
    const search = document.getElementById('usersSearch').value.trim();
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    try {
      const { users } = await API.request(`/admin/users${qs}`);
      c.innerHTML = `
        <div class="table-wrap"><table>
          <thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Role</th><th>Reports</th><th>Joined</th></tr></thead>
          <tbody>${users.map((u) => `<tr><td><strong>${esc(u.name)}</strong></td><td>@${esc(u.username)}</td><td>${esc(u.email)}</td><td>${API.statusBadge(u.role)}</td><td>${u.lostCount}L / ${u.foundCount}F</td><td>${esc(API.formatDate(u.createdAt))}</td></tr>`).join('')}</tbody>
        </table></div>`;
    } catch (err) {
      c.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  async function loadActivities() {
    const el = document.getElementById('fullActivitiesList');
    try {
      const { activities } = await API.request('/admin/activities?limit=40');
      el.innerHTML = activities.map((a) => `
        <div class="activity-item">
          <span class="activity-dot ${esc(a.actorRole)}"></span>
          <div class="activity-content"><p>${esc(a.description)}</p><span>${esc(API.formatDateTime(a.timestamp))} • ${esc(a.actorRole)} • ${esc(a.action)}</span></div>
        </div>`).join('');
    } catch (err) {
      el.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    API.bindGlobalModalClose();
    const user = await Auth.requireAuth('admin');
    if (!user) return;
    document.getElementById('topbarAvatar').textContent = (user.name || 'A').charAt(0).toUpperCase();
    document.getElementById('topbarName').textContent = user.name;

    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
    document.getElementById('logoutBtn').addEventListener('click', () => Auth.logout('/admin/login'));
    document.getElementById('mobileMenuBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebarOverlay').classList.toggle('open');
    });
    document.getElementById('sidebarOverlay').addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarOverlay').classList.remove('open');
    });
    document.getElementById('refreshOverviewBtn').addEventListener('click', loadOverview);
    document.getElementById('admMatchFilter').addEventListener('change', loadMatches);
    document.getElementById('runCspBtn').addEventListener('click', loadCSP);
    document.getElementById('refreshModelBtn').addEventListener('click', loadLearning);
    document.getElementById('resetModelBtn').addEventListener('click', async () => {
      const ok = await API.showConfirm(
        'Reset Learning Model to Baseline',
        'This restores Naive Bayes counts to the initial synthetic training baseline and clears feedback history. Existing reports, claims, and match statuses will NOT be deleted.',
        'Reset Model',
        'btn-danger'
      );
      if (!ok) return;
      const btn = document.getElementById('resetModelBtn');
      API.setButtonLoading(btn, true, 'Resetting...');
      try {
        const res = await API.request('/agent/model/reset', { method: 'POST', body: {} });
        API.showToast(res.message, 'success', 5000);
        loadLearning();
        loadOverview();
      } catch (err) {
        API.showToast(err.message, 'error');
      } finally {
        API.setButtonLoading(btn, false);
      }
    });
    document.getElementById('reportsFilterBtn').addEventListener('click', loadReports);
    document.getElementById('usersSearchBtn').addEventListener('click', loadUsers);
    document.getElementById('runGlobalScanBtn').addEventListener('click', async (e) => {
      API.setButtonLoading(e.currentTarget, true, 'Scanning...');
      try {
        const res = await API.request('/agent/analyze', { method: 'POST', body: {} });
        API.showToast(res.message, 'success', 5500);
        loadOverview();
      } catch (err) {
        API.showToast(err.message, 'error');
      } finally {
        API.setButtonLoading(e.currentTarget, false);
      }
    });

    loadOverview();
  });
})();
