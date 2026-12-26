(function () {
  'use strict';

  const API = window.FindItAPI;
  const esc = API.escapeHtml;
  let graphData = null;

  function renderCampusSVG(graph, activePath = []) {
    const container = document.getElementById('routeMapContainer');
    if (!graph || !container) return;

    const padX = 70;
    const padY = 55;
    const scaleX = 1.15;
    const scaleY = 1.05;
    const width = 900;
    const height = 460;

    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    const pos = (n) => ({ x: Math.round(n.x * scaleX + padX), y: Math.round(n.y * scaleY + padY) });

    const edgeSet = new Set();
    for (let i = 0; i < activePath.length - 1; i++) {
      edgeSet.add(`${activePath[i]}|${activePath[i + 1]}`);
      edgeSet.add(`${activePath[i + 1]}|${activePath[i]}`);
    }

    const edgesSvg = graph.edges
      .map((e) => {
        const a = pos(nodeMap.get(e.from));
        const b = pos(nodeMap.get(e.to));
        const active = edgeSet.has(`${e.from}|${e.to}`);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        return `
          <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
            stroke="${active ? '#00e0ff' : 'rgba(94,168,255,0.28)'}"
            stroke-width="${active ? '4.5' : '2'}"
            stroke-linecap="round" />
          <text x="${mx}" y="${my - 5}" text-anchor="middle" fill="${active ? '#9defff' : '#6880a8'}" font-size="11" font-weight="600">${e.cost}m</text>`;
      })
      .join('');

    const pathSet = new Set(activePath);
    const nodesSvg = graph.nodes
      .map((n) => {
        const p = pos(n);
        const isGoal = n.id === graph.goalNode;
        const inPath = pathSet.has(n.id);
        const fill = isGoal ? '#10d992' : inPath ? '#00e0ff' : '#1b315e';
        const stroke = isGoal ? '#8efad2' : inPath ? '#b8f7ff' : '#4a7cc9';
        return `
          <g>
            <circle cx="${p.x}" cy="${p.y}" r="${isGoal ? 13 : 10}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"></circle>
            <text x="${p.x}" y="${p.y + 26}" text-anchor="middle" fill="#eef4ff" font-size="11" font-weight="${inPath || isGoal ? '700' : '500'}">${esc(n.id.replace(/_/g, ' '))}</text>
          </g>`;
      })
      .join('');

    container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" style="width:100%;max-width:${width}px;display:block;margin:0 auto;" role="img" aria-label="Weighted campus graph">${edgesSvg}${nodesSvg}</svg>`;
  }

  async function runRouteCompare() {
    const from = document.getElementById('routeFrom').value;
    const to = document.getElementById('routeTo').value;
    const box = document.getElementById('routeResultBox');
    box.innerHTML = `<div class="loading-state"><span class="spinner"></span> Running UCS and A* search...</div>`;
    try {
      const res = await API.request(`/agent/route?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      const c = res.comparison;
      renderCampusSVG(graphData, c.astar.path);
      box.innerHTML = `
        <div class="match-compare">
          <div class="compare-box">
            <h4>Uniform Cost Search (UCS)</h4>
            <div class="compare-meta">
              <span>Optimal Cost: <strong>${esc(c.ucs.totalCost)} m</strong></span>
              <span>Nodes Expanded: <strong>${esc(c.ucs.nodesExpanded)}</strong></span>
              <span>Path: ${esc(c.ucs.pathLabels.join(' → '))}</span>
              <span>Expansion Order: ${esc(c.ucs.expansionOrder.join(', '))}</span>
            </div>
          </div>
          <div class="compare-box" style="border-color:rgba(0,224,255,0.4);">
            <h4>A* Search (Euclidean Heuristic)</h4>
            <div class="compare-meta">
              <span>Optimal Cost: <strong>${esc(c.astar.totalCost)} m</strong> (same optimal: ${c.sameOptimalCost ? 'Yes ✓' : 'No'})</span>
              <span>Nodes Expanded: <strong>${esc(c.astar.nodesExpanded)}</strong> (${c.nodesSaved} fewer than UCS, ${c.percentReduction}% reduction)</span>
              <span>Path: ${esc(c.astar.pathLabels.join(' → '))}</span>
              <span>Expansion Order: ${esc(c.astar.expansionOrder.join(', '))}</span>
            </div>
          </div>
        </div>`;
    } catch (err) {
      box.innerHTML = `<div class="form-error-banner show">${esc(err.message)}</div>`;
    }
  }

  async function initKB() {
    try {
      const [kbRes, infoRes] = await Promise.all([API.request('/agent/kb'), API.request('/agent/info')]);
      const kb = kbRes.knowledgeBase;
      graphData = kbRes.graph;

      // Populate route dropdowns
      const fromSel = document.getElementById('routeFrom');
      const toSel = document.getElementById('routeTo');
      const opts = graphData.nodes.map((n) => `<option value="${esc(n.id)}">${esc(n.label)}</option>`).join('');
      fromSel.innerHTML = opts;
      toSel.innerHTML = opts;
      fromSel.value = 'MAIN_GATE';
      toSel.value = graphData.goalNode;
      renderCampusSVG(graphData);
      runRouteCompare();

      // Agent PEAS + Ethics
      const ag = infoRes.agent;
      document.getElementById('agentPeasBox').innerHTML = `
        <div class="reasoning-box" style="margin-bottom:14px;"><strong>Goal:</strong> ${esc(ag.goal)}</div>
        <div class="detail-grid">
          <div class="detail-item"><span>Environment</span><strong>${esc(ag.environment.observability)} • ${esc(ag.environment.determinism)}</strong></div>
          <div class="detail-item"><span>Agent Type</span><strong>${esc(ag.type)}</strong></div>
          <div class="detail-item"><span>Inputs (Percepts)</span><ul style="padding-left:18px;margin-top:4px;font-size:0.84rem;">${ag.inputs.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>
          <div class="detail-item"><span>Actions</span><ul style="padding-left:18px;margin-top:4px;font-size:0.84rem;">${ag.actions.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>
          <div class="detail-item"><span>Outputs</span><ul style="padding-left:18px;margin-top:4px;font-size:0.84rem;">${ag.outputs.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>
          <div class="detail-item"><span>Performance Measures</span><ul style="padding-left:18px;margin-top:4px;font-size:0.84rem;">${ag.performanceMeasures.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>
        </div>
        <div class="features-grid" style="margin-top:16px;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;">
          ${ag.ethicsAndSafety.map((e) => `
            <div class="compare-box">
              <h4>${esc(e.topic)}</h4>
              <p style="font-size:0.82rem;color:var(--text-secondary);margin-bottom:6px;"><strong>Risk:</strong> ${esc(e.risk)}</p>
              <p style="font-size:0.82rem;color:#8af5cf;"><strong>Mitigation:</strong> ${esc(e.mitigation)}</p>
            </div>`).join('')}
        </div>`;

      // Colour synonyms
      document.getElementById('colourSynonymsBox').innerHTML = Object.entries(kb.colourSynonyms)
        .map(([k, list]) => `<div class="detail-item" style="margin-bottom:8px;"><span>${esc(k)}</span><div style="font-size:0.84rem;color:var(--text-secondary);">${esc(list.join(', '))}</div></div>`)
        .join('');

      // Location hierarchy
      document.getElementById('locationHierarchyBox').innerHTML = Object.entries(kb.locationHierarchy.Campus)
        .map(([zone, bldgs]) => `
          <div class="detail-item" style="margin-bottom:10px;">
            <span>Zone: ${esc(zone)}</span>
            ${Object.entries(bldgs).map(([b, info]) => `
              <div style="margin-top:6px;font-size:0.84rem;">
                <strong>${esc(b)}</strong> <span class="badge badge-cyan" style="font-size:0.68rem;">${esc(info.graphNode)}</span>
                <div style="color:var(--text-muted);font-size:0.78rem;">Aliases: ${esc(info.aliases.join(', '))}</div>
              </div>`).join('')}
          </div>`)
        .join('');

      // Item frames
      document.getElementById('itemFramesBox').innerHTML = Object.entries(kb.itemFrames)
        .map(([cat, f]) => `
          <div class="compare-box">
            <h4>Parent: ${esc(f.parent)}</h4>
            <div class="item-title">${esc(cat)}</div>
            <div style="font-size:0.8rem;color:var(--text-secondary);display:grid;gap:4px;">
              ${Object.entries(f.slots).map(([s, m]) => `<span><strong>${esc(s)}:</strong> default "${esc(m.default)}"</span>`).join('')}
            </div>
            <div style="font-size:0.75rem;color:var(--text-muted);margin-top:8px;">Synonyms: ${esc(f.synonyms.slice(0, 6).join(', '))}</div>
          </div>`)
        .join('');

      // Rules table
      document.getElementById('rulesTableBox').innerHTML = `
        <div class="table-wrap"><table>
          <thead><tr><th>ID</th><th>Rule Name</th><th>IF Facts</th><th>THEN Fact</th><th>Score Δ</th><th>Explanation</th></tr></thead>
          <tbody>
            ${kbRes.rules.map((r) => `
              <tr>
                <td><strong>${esc(r.id)}</strong></td>
                <td>${esc(r.name)}</td>
                <td style="font-size:0.78rem;">${esc(r.ifFacts.join(' & '))}</td>
                <td><code>${esc(r.thenFact)}</code></td>
                <td>${r.scoreDelta >= 0 ? `+${r.scoreDelta}` : r.scoreDelta}</td>
                <td style="font-size:0.82rem;">${esc(r.explanation)}</td>
              </tr>`).join('')}
          </tbody>
        </table></div>`;
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('runRouteBtn').addEventListener('click', runRouteCompare);
    initKB();
  });
})();
