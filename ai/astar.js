/**
 * ai/astar.js
 * Module II: A* Search with an Admissible Straight-Line Heuristic.
 *
 * Simple English explanation:
 * A* works like UCS, EXCEPT it ranks nodes by:
 *   f(n) = g(n) + h(n)
 * where g(n) is the distance walked so far and h(n) is the straight-line
 * distance to the Collection Desk. Because h(n) NEVER overestimates the true
 * walking distance (admissible heuristic), A* finds the SAME cheapest route
 * as UCS while usually expanding FEWER nodes!
 */

'use strict';

const { NODES, ADJACENCY, DEFAULT_GOAL_NODE, heuristic } = require('./campusGraph');
const { uniformCostSearch } = require('./ucs');

/**
 * Finds the cheapest campus walking path from startNode to goalNode using A*.
 */
function aStarSearch(startNode, goalNode = DEFAULT_GOAL_NODE) {
  if (!NODES[startNode] || !NODES[goalNode]) {
    return {
      algorithm: 'A*',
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

  const startH = heuristic(startNode, goalNode);
  const frontier = [{ node: startNode, g: 0, h: startH, f: startH, path: [startNode] }];
  const bestGSeen = new Map([[startNode, 0]]);
  const expanded = new Set();
  const expansionOrder = [];
  let frontierMaxSize = 1;

  while (frontier.length > 0) {
    // Pick the node with the smallest estimated total cost f(n) = g(n) + h(n)
    frontier.sort((a, b) => a.f - b.f || a.h - b.h || a.node.localeCompare(b.node));
    const current = frontier.shift();

    if (expanded.has(current.node)) continue;
    expanded.add(current.node);
    expansionOrder.push(current.node);

    // Goal reached with optimal cost (guaranteed because h is admissible)
    if (current.node === goalNode) {
      return {
        algorithm: 'A*',
        found: true,
        start: startNode,
        goal: goalNode,
        path: current.path,
        pathLabels: current.path.map((id) => NODES[id].label),
        totalCost: current.g,
        nodesExpanded: expansionOrder.length,
        expansionOrder,
        frontierMaxSize,
        heuristicType: 'Euclidean straight-line distance (admissible)'
      };
    }

    for (const edge of ADJACENCY[current.node] || []) {
      if (expanded.has(edge.to)) continue;
      const tentativeG = current.g + edge.cost;
      if (!bestGSeen.has(edge.to) || tentativeG < bestGSeen.get(edge.to)) {
        bestGSeen.set(edge.to, tentativeG);
        const h = heuristic(edge.to, goalNode);
        frontier.push({
          node: edge.to,
          g: tentativeG,
          h,
          f: Math.round((tentativeG + h) * 10) / 10,
          path: [...current.path, edge.to]
        });
      }
    }

    if (frontier.length > frontierMaxSize) {
      frontierMaxSize = frontier.length;
    }
  }

  return {
    algorithm: 'A*',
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

/**
 * Runs both UCS and A* on the same route so the UI and tests can compare them directly.
 */
function compareSearchAlgorithms(startNode, goalNode = DEFAULT_GOAL_NODE) {
  const ucs = uniformCostSearch(startNode, goalNode);
  const astar = aStarSearch(startNode, goalNode);
  const nodesSaved = ucs.nodesExpanded - astar.nodesExpanded;
  const percentReduction =
    ucs.nodesExpanded > 0
      ? Math.round((nodesSaved / ucs.nodesExpanded) * 1000) / 10
      : 0;

  return {
    start: startNode,
    startLabel: NODES[startNode]?.label || startNode,
    goal: goalNode,
    goalLabel: NODES[goalNode]?.label || goalNode,
    sameOptimalCost: ucs.totalCost === astar.totalCost,
    optimalCostMeters: astar.totalCost,
    nodesSaved,
    percentReduction,
    ucs,
    astar
  };
}

module.exports = { aStarSearch, compareSearchAlgorithms };
