/**
 * ai/ucs.js
 * Module II: Uniform Cost Search (UCS).
 *
 * Simple English explanation:
 * UCS always expands the unvisited node with the SMALLEST total path cost g(n)
 * from the start. Because all campus distances are positive, UCS is GUARANTEED
 * to find the cheapest route—even though it explores evenly in all directions
 * without knowing which way the Collection Desk lies.
 */

'use strict';

const { NODES, ADJACENCY, DEFAULT_GOAL_NODE } = require('./campusGraph');

/**
 * Finds the cheapest campus walking path from startNode to goalNode using UCS.
 *
 * @param {string} startNode - Starting node ID (e.g. 'LIBRARY')
 * @param {string} goalNode  - Destination node ID (defaults to 'COLLECTION_DESK')
 */
function uniformCostSearch(startNode, goalNode = DEFAULT_GOAL_NODE) {
  if (!NODES[startNode] || !NODES[goalNode]) {
    return {
      algorithm: 'UCS',
      found: false,
      error: `Unknown node: ${!NODES[startNode] ? startNode : goalNode}`,
      start: startNode,
      goal: goalNode,
      path: [],
      pathLabels: [],
      totalCost: Infinity,
      nodesExpanded: 0,
      expansionOrder: [],
      frontierMaxSize: 0
    };
  }

  // Priority queue (frontier) sorted by lowest cost g(n)
  const frontier = [{ node: startNode, cost: 0, path: [startNode] }];
  const bestCostSeen = new Map([[startNode, 0]]);
  const expanded = new Set();
  const expansionOrder = [];
  let frontierMaxSize = 1;

  while (frontier.length > 0) {
    // Always pick the node with the smallest path cost g(n) so far
    frontier.sort((a, b) => a.cost - b.cost || a.node.localeCompare(b.node));
    const current = frontier.shift();

    // Skip stale entries if we already expanded this node via a cheaper path
    if (expanded.has(current.node)) continue;
    expanded.add(current.node);
    expansionOrder.push(current.node);

    // Goal check happens when popping from frontier (guarantees optimality)
    if (current.node === goalNode) {
      return {
        algorithm: 'UCS',
        found: true,
        start: startNode,
        goal: goalNode,
        path: current.path,
        pathLabels: current.path.map((id) => NODES[id].label),
        totalCost: current.cost,
        nodesExpanded: expansionOrder.length,
        expansionOrder,
        frontierMaxSize
      };
    }

    // Add each neighbor with updated cumulative cost g(neighbor) = g(current) + edge cost
    for (const edge of ADJACENCY[current.node] || []) {
      if (expanded.has(edge.to)) continue;
      const newCost = current.cost + edge.cost;
      if (!bestCostSeen.has(edge.to) || newCost < bestCostSeen.get(edge.to)) {
        bestCostSeen.set(edge.to, newCost);
        frontier.push({
          node: edge.to,
          cost: newCost,
          path: [...current.path, edge.to]
        });
      }
    }

    if (frontier.length > frontierMaxSize) {
      frontierMaxSize = frontier.length;
    }
  }

  return {
    algorithm: 'UCS',
    found: false,
    start: startNode,
    goal: goalNode,
    path: [],
    pathLabels: [],
    totalCost: Infinity,
    nodesExpanded: expansionOrder.length,
    expansionOrder,
    frontierMaxSize
  };
}

module.exports = { uniformCostSearch };
