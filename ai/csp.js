/**
 * ai/csp.js
 * Module III: Constraint Satisfaction Problem (CSP) with Backtracking.
 *
 * Simple English explanation:
 * Suppose 3 students lost items and 3 found items look similar.
 * We must assign at most ONE found item to each lost report so that:
 *   1. No found item is assigned twice (All-Different constraint).
 *   2. Every assigned pair meets the minimum score threshold.
 *   3. The TOTAL match score across all assignments is as HIGH as possible!
 *
 * We use recursive backtracking with simple branch-and-bound pruning:
 * if even the most optimistic remaining score cannot beat our best solution
 * so far, we backtrack early.
 */

'use strict';

/**
 * Solves one-to-one optimal assignment of found items to lost reports.
 *
 * @param {Array<string>} lostIds - Variables (lost report IDs)
 * @param {Array<string>} foundIds - Values (found report IDs)
 * @param {Array<{lostId: string, foundId: string, score: number}>} candidatePairs
 * @param {number} minScore - Minimum score allowed for an assignment (default 40)
 */
function solveAssignmentCSP(lostIds, foundIds, candidatePairs, minScore = 40) {
  const uniqueLost = Array.from(new Set(lostIds));
  const uniqueFound = Array.from(new Set(foundIds));

  // Build score lookup map: `${lostId}::${foundId}` -> score
  const scoreMap = new Map();
  for (const pair of candidatePairs) {
    if (pair.score >= minScore) {
      const key = `${pair.lostId}::${pair.foundId}`;
      const existing = scoreMap.get(key);
      if (existing === undefined || pair.score > existing) {
        scoreMap.set(key, pair.score);
      }
    }
  }

  // Build domain for each variable (lost item), sorted highest score first
  const domains = uniqueLost.map((lostId) => {
    const options = uniqueFound
      .filter((foundId) => scoreMap.has(`${lostId}::${foundId}`))
      .map((foundId) => ({ foundId, score: scoreMap.get(`${lostId}::${foundId}`) }))
      .sort((a, b) => b.score - a.score);

    // Always allow leaving a lost report unassigned so a valid solution always exists
    options.push({ foundId: null, score: 0 });
    return { lostId, options };
  });

  // Sort most-constrained variables first (excluding the null option) for faster search
  domains.sort((a, b) => a.options.length - b.options.length);

  // Precompute optimistic upper bound from index i to end for branch-and-bound pruning
  const suffixMax = new Array(domains.length + 1).fill(0);
  for (let i = domains.length - 1; i >= 0; i--) {
    suffixMax[i] = suffixMax[i + 1] + (domains[i].options[0]?.score || 0);
  }

  const usedFound = new Set();
  const current = [];
  let best = { totalScore: -1, assignedCount: -1, assignments: [] };
  let nodesVisited = 0;
  let backtracks = 0;
  const trace = [];
  const MAX_TRACE = 30;

  function backtrack(idx, runningScore, assignedCount) {
    nodesVisited++;

    // Base case: every lost report variable has been considered
    if (idx === domains.length) {
      const better =
        runningScore > best.totalScore ||
        (runningScore === best.totalScore && assignedCount > best.assignedCount);
      if (better) {
        best = {
          totalScore: Math.round(runningScore * 10) / 10,
          assignedCount,
          assignments: current.map((a) => ({ ...a }))
        };
      }
      return;
    }

    // Pruning: if current score + optimistic upper bound cannot beat best, prune!
    if (runningScore + suffixMax[idx] < best.totalScore) {
      backtracks++;
      if (trace.length < MAX_TRACE) {
        trace.push(`Pruned branch at variable ${domains[idx].lostId} (bound too low)`);
      }
      return;
    }

    const { lostId, options } = domains[idx];

    for (const option of options) {
      if (option.foundId !== null) {
        // Constraint check: All-Different (no found item assigned twice)
        if (usedFound.has(option.foundId)) {
          backtracks++;
          if (trace.length < MAX_TRACE) {
            trace.push(`Conflict: ${option.foundId} already assigned -> backtrack`);
          }
          continue;
        }
        usedFound.add(option.foundId);
        current.push({ lostId, foundId: option.foundId, score: option.score });
        if (trace.length < MAX_TRACE) {
          trace.push(`Try ${lostId} -> ${option.foundId} (score ${option.score})`);
        }

        backtrack(idx + 1, runningScore + option.score, assignedCount + 1);

        // Undo choice (backtrack)
        current.pop();
        usedFound.delete(option.foundId);
      } else {
        // Leave this lost report unassigned
        current.push({ lostId, foundId: null, score: 0 });
        backtrack(idx + 1, runningScore, assignedCount);
        current.pop();
      }
    }
  }

  backtrack(0, 0, 0);

  const matchedPairs = best.assignments.filter((a) => a.foundId !== null);
  const assignedLostSet = new Set(matchedPairs.map((a) => a.lostId));
  const assignedFoundSet = new Set(matchedPairs.map((a) => a.foundId));

  return {
    assignments: matchedPairs,
    totalScore: Math.max(0, best.totalScore),
    assignedCount: matchedPairs.length,
    unassignedLost: uniqueLost.filter((id) => !assignedLostSet.has(id)),
    unassignedFound: uniqueFound.filter((id) => !assignedFoundSet.has(id)),
    nodesVisited,
    backtracks,
    constraintSatisfied: assignedFoundSet.size === matchedPairs.length, // guarantees uniqueness
    trace
  };
}

module.exports = { solveAssignmentCSP };
