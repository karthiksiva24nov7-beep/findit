/**
 * ai/campusGraph.js
 * Weighted Campus Map used by Uniform Cost Search (UCS) and A* Search.
 *
 * Every node has (x, y) coordinates measured in meters.
 * Every edge weight (walking distance in meters) is >= straight-line distance
 * between its two endpoints. That guarantees the straight-line heuristic h(n)
 * used by A* is ADMISSIBLE (it never overestimates the true remaining cost).
 */

'use strict';

const DEFAULT_GOAL_NODE = 'COLLECTION_DESK';

const NODES = {
  MAIN_GATE: { id: 'MAIN_GATE', label: 'Main Gate & Parking', x: 0, y: 0 },
  ADMIN_BLOCK: { id: 'ADMIN_BLOCK', label: 'Admin Block', x: 100, y: 40 },
  BLOCK_A: { id: 'BLOCK_A', label: 'Academic Block A', x: 160, y: 160 },
  BLOCK_B: { id: 'BLOCK_B', label: 'Academic Block B', x: 300, y: 180 },
  COMPUTER_LAB: { id: 'COMPUTER_LAB', label: 'Computer Lab', x: 260, y: 310 },
  LIBRARY: { id: 'LIBRARY', label: 'Central Library', x: 120, y: 320 },
  CAFETERIA: { id: 'CAFETERIA', label: 'Cafeteria', x: 380, y: 80 },
  AUDITORIUM: { id: 'AUDITORIUM', label: 'Auditorium', x: 480, y: 210 },
  HOSTEL: { id: 'HOSTEL', label: 'Hostel Area', x: 560, y: 60 },
  SPORTS: { id: 'SPORTS', label: 'Sports Complex', x: 640, y: 220 },
  COLLECTION_DESK: { id: 'COLLECTION_DESK', label: 'Collection Desk (Student Center)', x: 410, y: 340 }
};

// Undirected weighted edges (walking path distance in meters, curved walkways add realism)
const RAW_EDGES = [
  ['MAIN_GATE', 'ADMIN_BLOCK', 120],
  ['MAIN_GATE', 'BLOCK_A', 260],
  ['MAIN_GATE', 'CAFETERIA', 430],
  ['ADMIN_BLOCK', 'BLOCK_A', 150],
  ['ADMIN_BLOCK', 'CAFETERIA', 310],
  ['BLOCK_A', 'BLOCK_B', 155],
  ['BLOCK_A', 'LIBRARY', 180],
  ['BLOCK_A', 'COMPUTER_LAB', 195],
  ['BLOCK_B', 'COMPUTER_LAB', 155],
  ['BLOCK_B', 'CAFETERIA', 145],
  ['BLOCK_B', 'AUDITORIUM', 200],
  ['LIBRARY', 'COMPUTER_LAB', 160],
  ['LIBRARY', 'COLLECTION_DESK', 340],
  ['COMPUTER_LAB', 'COLLECTION_DESK', 165],
  ['CAFETERIA', 'AUDITORIUM', 180],
  ['CAFETERIA', 'HOSTEL', 205],
  ['AUDITORIUM', 'COLLECTION_DESK', 165],
  ['AUDITORIUM', 'SPORTS', 175],
  ['HOSTEL', 'SPORTS', 200],
  ['SPORTS', 'COLLECTION_DESK', 280]
];

// Build adjacency list: adjacency[nodeId] = [{ to, cost }, ...]
const ADJACENCY = {};
for (const id of Object.keys(NODES)) {
  ADJACENCY[id] = [];
}

for (const [from, to, cost] of RAW_EDGES) {
  ADJACENCY[from].push({ to, cost });
  ADJACENCY[to].push({ to: from, cost });
}

/**
 * Admissible straight-line (Euclidean) heuristic in meters.
 * Never overestimates actual walking cost along campus paths.
 */
function heuristic(nodeId, goalId = DEFAULT_GOAL_NODE) {
  const a = NODES[nodeId];
  const b = NODES[goalId];
  if (!a || !b) return 0;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.round(Math.sqrt(dx * dx + dy * dy) * 10) / 10;
}

function getGraphSnapshot() {
  return {
    goalNode: DEFAULT_GOAL_NODE,
    nodes: Object.values(NODES),
    edges: RAW_EDGES.map(([from, to, cost]) => ({ from, to, cost }))
  };
}

module.exports = {
  DEFAULT_GOAL_NODE,
  NODES,
  RAW_EDGES,
  ADJACENCY,
  heuristic,
  getGraphSnapshot
};
