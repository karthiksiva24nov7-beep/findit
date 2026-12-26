(function () {
  'use strict';

  const API_BASE = '/api';
  let csrfToken = null;

  const DEFAULT_CATEGORIES = [
    'Wallet / Purse',
    'Mobile Phone',
    'Electronics',
    'ID Card / Documents',
    'Bottle / Flask',
    'Bag / Backpack',
    'Keys',
    'Charger / Cable',
    'Books / Stationery',
    'Accessories / Jewelry',
    'Clothing',
    'Other'
  ];

  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function setCsrfToken(token) {
    if (token) csrfToken = token;
  }

  async function ensureCsrfToken() {
    const fromCookie = readCookie('findit_csrf');
    if (fromCookie) {
      csrfToken = fromCookie;
      return csrfToken;
    }
    if (csrfToken) return csrfToken;
    const res = await fetch(`${API_BASE}/auth/csrf`, { credentials: 'include' });
    if (res.ok) {
      const data = await res.json();
      if (data.csrfToken) csrfToken = data.csrfToken;
    }
    return csrfToken;
  }

  async function request(endpoint, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    const isFormData = options.body instanceof FormData;
    const headers = new Headers(options.headers || {});

    if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (isMutation) {
      const token = readCookie('findit_csrf') || csrfToken || (await ensureCsrfToken());
      if (token) headers.set('X-CSRF-Token', token);
    }

    let response;
    try {
      response = await fetch(`${API_BASE}${endpoint}`, {
        method,
        headers,
        credentials: 'include',
        body: isFormData ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined
      });
    } catch (_err) {
      const err = new Error('Cannot reach the FindIt AI server. Confirm it is running locally and MongoDB is connected.');
      err.status = 0;
      throw err;
    }

    let data = null;
    if ((response.headers.get('content-type') || '').includes('application/json')) {
      try {
        data = await response.json();
      } catch (_e) {
        data = null;
      }
    }
    if (data && data.csrfToken) setCsrfToken(data.csrfToken);

    if (!response.ok) {
      const err = new Error((data && data.message) || `Request failed (${response.status}).`);
      err.status = response.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(d) {
    if (!d) return '—';
    const dt = new Date(d);
    return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function formatDateTime(d) {
    if (!d) return '—';
    const dt = new Date(d);
    return Number.isNaN(dt.getTime())
      ? '—'
      : dt.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function showToast(message, type = 'info', duration = 4500) {
    const c = document.getElementById('toastContainer');
    if (!c) return;
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = message;
    c.appendChild(t);
    setTimeout(() => {
      t.style.opacity = '0';
      t.style.transition = 'opacity 0.25s ease';
      setTimeout(() => t.remove(), 260);
    }, duration);
  }

  function showBanner(el, message, show = true) {
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('show', Boolean(show && message));
  }

  function setButtonLoading(btn, isLoading, text = 'Working...') {
    if (!btn) return;
    if (isLoading) {
      btn.dataset.originalHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner ${btn.classList.contains('btn-primary') ? 'dark' : ''}"></span> ${escapeHtml(text)}`;
    } else {
      btn.disabled = false;
      if (btn.dataset.originalHtml) btn.innerHTML = btn.dataset.originalHtml;
    }
  }

  function statusBadge(status) {
    const s = String(status || 'pending').toLowerCase();
    const map = {
      pending: 'badge-amber',
      matched: 'badge-cyan',
      claimed: 'badge-blue',
      confirmed: 'badge-emerald',
      approved: 'badge-emerald',
      handed_over: 'badge-emerald',
      resolved: 'badge-emerald',
      completed: 'badge-emerald',
      rejected: 'badge-rose',
      closed: 'badge-muted',
      high: 'badge-emerald',
      moderate: 'badge-amber',
      low: 'badge-muted',
      admin: 'badge-cyan',
      user: 'badge-blue'
    };
    return `<span class="badge ${map[s] || 'badge-muted'}">${escapeHtml(s.replace(/_/g, ' '))}</span>`;
  }

  function populateCategorySelect(selectEl, includeAll = false, selectedValue = '') {
    if (!selectEl) return;
    const opts = includeAll ? ['<option value="all">All Categories</option>'] : [];
    for (const cat of DEFAULT_CATEGORIES) {
      opts.push(`<option value="${escapeHtml(cat)}"${cat === selectedValue ? ' selected' : ''}>${escapeHtml(cat)}</option>`);
    }
    selectEl.innerHTML = opts.join('');
  }

  function openModal(title, bodyHtml, footerHtml = '') {
    const backdrop = document.getElementById('appModal');
    if (!backdrop) return;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    document.getElementById('modalFooter').innerHTML = footerHtml;
    backdrop.classList.add('open');
  }

  function closeModal() {
    const backdrop = document.getElementById('appModal');
    if (backdrop) backdrop.classList.remove('open');
  }

  function showConfirm(title, message, confirmLabel = 'Confirm', confirmClass = 'btn-danger') {
    return new Promise((resolve) => {
      openModal(
        title,
        `<p style="color:var(--text-secondary);font-size:0.94rem;">${escapeHtml(message)}</p>`,
        `<button type="button" class="btn btn-secondary" id="confirmCancelBtn">Cancel</button>
         <button type="button" class="btn ${confirmClass}" id="confirmAcceptBtn">${escapeHtml(confirmLabel)}</button>`
      );
      document.getElementById('confirmCancelBtn').addEventListener('click', () => { closeModal(); resolve(false); });
      document.getElementById('confirmAcceptBtn').addEventListener('click', () => { closeModal(); resolve(true); });
    });
  }

  function bindGlobalModalClose() {
    const closeBtn = document.getElementById('modalCloseBtn');
    const backdrop = document.getElementById('appModal');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (backdrop) backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  }

  function bindPasswordToggles() {
    document.querySelectorAll('.toggle-password').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.target);
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
      });
    });
  }

  /**
   * Shared "Why this match?" panel used by BOTH Student Dashboard and Admin Panel!
   * Shows: (1) Fired IF-THEN rules, (2) Naive Bayes probability + missing fields,
   * (3) UCS vs A* campus route comparison, (4) 5-step state-space plan.
   */
  function openWhyMatchModal(m) {
    const rules = m.firedRules || [];
    const skipped = m.skippedFields || [];
    const route = m.routeComparison || null;
    const timeline = (m.plan && m.plan.timeline) || [];

    const rulesHtml = rules.length === 0
      ? `<p style="color:var(--text-muted);font-size:0.86rem;">No forward-chaining rules fired.</p>`
      : `<div class="table-wrap"><table><thead><tr><th>Pass</th><th>Rule</th><th>IF → THEN</th><th>Score</th><th>Reason</th></tr></thead><tbody>` +
        rules.map((r) => `
          <tr>
            <td>${escapeHtml(r.pass)}</td>
            <td><strong>${escapeHtml(r.id)}</strong> ${escapeHtml(r.name)}</td>
            <td style="font-size:0.78rem;">${escapeHtml((r.ifFacts || []).join(' & '))} → <code>${escapeHtml(r.thenFact)}</code></td>
            <td>${r.scoreDelta >= 0 ? `+${r.scoreDelta}` : r.scoreDelta}</td>
            <td style="font-size:0.8rem;">${escapeHtml(r.explanation)}</td>
          </tr>`).join('') +
        `</tbody></table></div>`;

    const missingHtml = skipped.length > 0
      ? `<div class="form-success-banner show" style="margin-top:8px;">Skipped missing field(s): <strong>${escapeHtml(skipped.join(', '))}</strong></div>`
      : `<p style="font-size:0.82rem;color:var(--text-muted);margin-top:6px;">All 5 feature fields were present.</p>`;

    const routeHtml = route
      ? `<div class="match-compare">
           <div class="compare-box">
             <h4>Uniform Cost Search (UCS)</h4>
             <div class="compare-meta">
               <span>Total Cost: <strong>${escapeHtml(route.ucs.totalCost)} m</strong></span>
               <span>Nodes Expanded: <strong>${escapeHtml(route.ucs.nodesExpanded)}</strong></span>
               <span>Path: ${escapeHtml((route.ucs.path || []).join(' → '))}</span>
               <span>Expanded: ${escapeHtml((route.ucs.expansionOrder || []).join(', '))}</span>
             </div>
           </div>
           <div class="compare-box">
             <h4>A* Search (Admissible Heuristic)</h4>
             <div class="compare-meta">
               <span>Total Cost: <strong>${escapeHtml(route.astar.totalCost)} m</strong></span>
               <span>Nodes Expanded: <strong>${escapeHtml(route.astar.nodesExpanded)}</strong> (${route.nodesSaved >= 0 ? `${route.nodesSaved} saved` : '0 saved'})</span>
               <span>Path: ${escapeHtml((route.astar.path || []).join(' → '))}</span>
               <span>Expanded: ${escapeHtml((route.astar.expansionOrder || []).join(', '))}</span>
             </div>
           </div>
         </div>`
      : `<p style="color:var(--text-muted);">Route comparison unavailable.</p>`;

    const planHtml = `<div class="workflow-steps" style="grid-template-columns:repeat(auto-fit,minmax(145px,1fr));">` +
      timeline.map((step, i) => `
        <div class="workflow-step-card" style="border-color:${step.status === 'completed' ? 'rgba(16,217,146,0.55)' : 'rgba(94,168,255,0.22)'};">
          <div class="step-idx">STEP ${i + 1} • ${statusBadge(step.status)}</div>
          <strong>${escapeHtml(step.label)}</strong>
          <p><strong>Pre:</strong> ${escapeHtml((step.preconditions || []).join(', ') || 'none')}</p>
          <p><strong>Eff:</strong> ${escapeHtml((step.effects || []).join(', '))}</p>
        </div>`).join('') +
      `</div>`;

    const html = `
      <div class="reasoning-box" style="margin-bottom:16px;">${escapeHtml(m.summary || 'Explainable AI match analysis.')}</div>

      <h4 style="margin-bottom:8px;">1. Match Probability (Naive Bayes)</h4>
      <div class="detail-grid" style="margin-bottom:8px;">
        <div class="detail-item"><span>Naive Bayes Probability</span><strong style="color:var(--cyan);font-size:1.25rem;">${escapeHtml(m.naiveBayesProbability)}%</strong></div>
        <div class="detail-item"><span>Forward Chaining Rule Score</span><strong>${escapeHtml(m.ruleScore)}/100</strong></div>
        <div class="detail-item"><span>Combined Match Score</span><strong>${escapeHtml(m.matchingScore)}/100</strong></div>
        <div class="detail-item"><span>Confidence</span>${statusBadge(m.confidenceLevel)}</div>
      </div>
      ${missingHtml}

      <h4 style="margin:18px 0 8px;">2. Forward Chaining — Fired IF-THEN Rules (${rules.length})</h4>
      ${rulesHtml}

      <h4 style="margin:18px 0 8px;">3. Campus Route to Collection Desk (UCS vs A*)</h4>
      ${routeHtml}

      <h4 style="margin:18px 0 8px;">4. State-Space Recovery Plan</h4>
      ${planHtml}
    `;

    openModal('Why This Match? — Full AI Reasoning Trace', html, `<button class="btn btn-primary" id="whyCloseBtn">Close</button>`);
    document.getElementById('whyCloseBtn').addEventListener('click', closeModal);
  }

  window.FindItAPI = {
    request,
    setCsrfToken,
    ensureCsrfToken,
    escapeHtml,
    formatDate,
    formatDateTime,
    showToast,
    showBanner,
    setButtonLoading,
    statusBadge,
    populateCategorySelect,
    DEFAULT_CATEGORIES,
    openModal,
    closeModal,
    showConfirm,
    bindGlobalModalClose,
    bindPasswordToggles,
    openWhyMatchModal
  };
})();
