const kb = require('./knowledgeBase');

/**
 * Computes Levenshtein edit distance between two short strings.
 */
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function jaccard(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

/**
 * 1. Item Name Similarity (Weight: 40%)
 */
function scoreItemName(lost, found) {
  const nameA = lost.normalized.name;
  const nameB = found.normalized.name;
  const canonA = lost.normalized.canonicalName;
  const canonB = found.normalized.canonicalName;

  // Exact normalized name match
  if (nameA && nameB && nameA === nameB) {
    return { ratio: 1.0, detail: `Exact item name match ("${lost.itemName}")`, matched: true };
  }

  // Exact canonical synonym match (e.g., "Black Wallet" <-> "Leather Billfold" or "Earbuds" <-> "AirPods")
  if (canonA && canonB && canonA === canonB) {
    const tokenOverlap = jaccard(lost.normalized.nameTokens, found.normalized.nameTokens);
    const ratio = Math.min(1.0, 0.9 + tokenOverlap * 0.1);
    return {
      ratio,
      detail: `Synonym / concept match ("${lost.itemName}" ↔ "${found.itemName}", concept: ${canonA.replace(/_/g, ' ')})`,
      matched: true
    };
  }

  // One name contains the other (e.g. "water bottle" inside "blue milton water bottle")
  if (nameA && nameB && (nameA.includes(nameB) || nameB.includes(nameA))) {
    const shorter = Math.min(nameA.length, nameB.length);
    const longer = Math.max(nameA.length, nameB.length);
    const ratio = Math.min(0.95, 0.78 + (shorter / longer) * 0.17);
    return {
      ratio,
      detail: `Strong name overlap ("${lost.itemName}" ↔ "${found.itemName}")`,
      matched: true
    };
  }

  // Related concept match (e.g., laptop <-> charger)
  if (canonA && canonB && (kb.RELATED_ITEM_GROUPS[canonA] || []).includes(canonB)) {
    return {
      ratio: 0.45,
      detail: `Related item concepts ("${lost.itemName}" ↔ "${found.itemName}")`,
      matched: false
    };
  }

  // Token overlap (Jaccard) + small fuzzy similarity fallback
  const tokenJaccard = jaccard(lost.normalized.nameTokens, found.normalized.nameTokens);
  const maxLen = Math.max(nameA.length, nameB.length);
  const fuzzy = maxLen > 0 ? Math.max(0, 1 - levenshtein(nameA, nameB) / maxLen) : 0;
  const best = Math.max(tokenJaccard, fuzzy >= 0.7 ? fuzzy * 0.85 : 0);

  if (best >= 0.5) {
    return {
      ratio: Math.min(0.9, best),
      detail: `Partial item name keyword overlap ("${lost.itemName}" ↔ "${found.itemName}")`,
      matched: true
    };
  }

  if (best >= 0.25) {
    return {
      ratio: best,
      detail: `Weak item name similarity ("${lost.itemName}" vs "${found.itemName}")`,
      matched: false
    };
  }

  // Secondary check: description clue overlap only gives a tiny bonus
  const descOverlap = jaccard(lost.normalized.allTokens, found.normalized.allTokens);
  if (descOverlap >= 0.35) {
    return {
      ratio: Math.min(0.45, descOverlap * 0.8),
      detail: `Shared description keywords, but item names differ ("${lost.itemName}" vs "${found.itemName}")`,
      matched: false
    };
  }

  return {
    ratio: 0,
    detail: `Item names do not match ("${lost.itemName}" vs "${found.itemName}")`,
    matched: false
  };
}

/**
 * 2. Colour Similarity (Weight: 25%)
 */
function scoreColour(lost, found) {
  const cA = lost.normalized.colour;
  const cB = found.normalized.colour;
  const famA = lost.normalized.colourGroup;
  const famB = found.normalized.colourGroup;

  if (!cA || !cB) {
    return { ratio: 0, detail: 'Colour missing on one of the reports', matched: false };
  }

  if (cA === cB) {
    return { ratio: 1.0, detail: `Exact colour match (${lost.colour})`, matched: true };
  }

  if (famA && famB && famA === famB) {
    return {
      ratio: 0.85,
      detail: `Same colour family ("${lost.colour}" ↔ "${found.colour}", family: ${famA})`,
      matched: true
    };
  }

  // Slightly related neutral/adjacent colour families
  if (famA && famB && (kb.SIMILAR_COLOUR_FAMILIES[famA] || []).includes(famB)) {
    return {
      ratio: 0.4,
      detail: `Similar colour tone ("${lost.colour}" vs "${found.colour}")`,
      matched: false
    };
  }

  // Unrelated colours strictly score 0
  return {
    ratio: 0,
    detail: `Colour mismatch ("${lost.colour}" vs "${found.colour}")`,
    matched: false
  };
}

/**
 * 3. Location Similarity (Weight: 20%)
 */
function scoreLocation(lost, found) {
  const locA = lost.normalized.location;
  const locB = found.normalized.location;
  const canonA = lost.normalized.canonicalLocation;
  const canonB = found.normalized.canonicalLocation;

  if (!locA || !locB) {
    return { ratio: 0, detail: 'Location missing on one of the reports', matched: false };
  }

  if (locA === locB) {
    return { ratio: 1.0, detail: `Exact location match (${lost.location})`, matched: true };
  }

  if (canonA && canonB && canonA === canonB) {
    const label = kb.CAMPUS_LOCATIONS[canonA]?.label || canonA;
    return {
      ratio: 0.92,
      detail: `Same campus location / alias ("${lost.location}" ↔ "${found.location}", area: ${label})`,
      matched: true
    };
  }

  // Check explicitly configured nearby campus adjacency
  if (canonA && canonB) {
    const nearbyA = kb.CAMPUS_LOCATIONS[canonA]?.nearby || [];
    if (nearbyA.includes(canonB)) {
      const labelA = kb.CAMPUS_LOCATIONS[canonA]?.label || lost.location;
      const labelB = kb.CAMPUS_LOCATIONS[canonB]?.label || found.location;
      return {
        ratio: 0.6,
        detail: `Nearby campus locations (${labelA} ↔ ${labelB})`,
        matched: true
      };
    }
  }

  // Only award partial token overlap when not mapped to two distinct known campus zones
  if (!canonA || !canonB) {
    const overlap = jaccard(lost.normalized.locationTokens, found.normalized.locationTokens);
    if (overlap >= 0.6) {
      return {
        ratio: 0.7,
        detail: `Similar location phrasing ("${lost.location}" ↔ "${found.location}")`,
        matched: true
      };
    }
  }

  return {
    ratio: 0,
    detail: `Different campus locations ("${lost.location}" vs "${found.location}")`,
    matched: false
  };
}

/**
 * 4. Date Proximity (Weight: 15%)
 */
function scoreDateProximity(lost, found, maxWindowDays) {
  if (!lost.date || !found.date) {
    return { ratio: 0, daysDiff: null, detail: 'Date information incomplete', matched: false };
  }

  // Positive diff means found AFTER lost (chronologically expected)
  const msPerDay = 24 * 60 * 60 * 1000;
  const rawDiffDays = Math.round((found.date.getTime() - lost.date.getTime()) / msPerDay);
  const absDiff = Math.abs(rawDiffDays);

  // Found significantly before lost date (> 1 day tolerance for reporting lag)
  if (rawDiffDays < -1) {
    if (absDiff <= 3) {
      return {
        ratio: 0.25,
        daysDiff: rawDiffDays,
        detail: `Found date is ${absDiff} day(s) before reported lost date (possible date-entry offset)`,
        matched: false
      };
    }
    return {
      ratio: 0,
      daysDiff: rawDiffDays,
      detail: `Found date is ${absDiff} day(s) before reported lost date (unlikely chronology)`,
      matched: false
    };
  }

  if (absDiff === 0) {
    return { ratio: 1.0, daysDiff: 0, detail: 'Same day (0 days apart)', matched: true };
  }

  if (rawDiffDays === -1) {
    return { ratio: 0.8, daysDiff: rawDiffDays, detail: 'Within 1 day (minor reporting date variance)', matched: true };
  }

  if (absDiff <= maxWindowDays) {
    // Smooth tiered decay inside the configured window
    const ratio = Math.max(0.1, 1 - absDiff / (maxWindowDays + 2));
    return {
      ratio,
      daysDiff: rawDiffDays,
      detail: `Found ${absDiff} day(s) after lost date (within ${maxWindowDays}-day window)`,
      matched: absDiff <= 7
    };
  }

  return {
    ratio: 0,
    daysDiff: rawDiffDays,
    detail: `Dates are ${absDiff} day(s) apart (exceeds ${maxWindowDays}-day window)`,
    matched: false
  };
}

/**
 * Matching Agent: compares a perceived LostItem and FoundItem using the exact
 * weighted heuristic formula: Name 40% + Colour 25% + Location 20% + Date 15%.
 */
function compareReports(lostPerceived, foundPerceived) {
  const config = kb.getAgentConfig();
  const { weights, maxDateWindowDays, highThreshold, moderateThreshold } = config;

  const nameResult = scoreItemName(lostPerceived, foundPerceived);
  const colourResult = scoreColour(lostPerceived, foundPerceived);
  const locationResult = scoreLocation(lostPerceived, foundPerceived);
  const dateResult = scoreDateProximity(lostPerceived, foundPerceived, maxDateWindowDays);

  const namePoints = Number((nameResult.ratio * weights.itemName).toFixed(1));
  const colourPoints = Number((colourResult.ratio * weights.colour).toFixed(1));
  const locationPoints = Number((locationResult.ratio * weights.location).toFixed(1));
  const datePoints = Number((dateResult.ratio * weights.dateProximity).toFixed(1));

  let totalScore = Math.min(100, Math.round(namePoints + colourPoints + locationPoints + datePoints));

  const categoryConsistent = kb.areCategoriesConsistent(
    lostPerceived.category,
    foundPerceived.category
  );
  const categoryRelated = kb.areCategoriesRelated(
    lostPerceived.category,
    foundPerceived.category
  );

  const matchingAttributes = [];
  const nonMatchingAttributes = [];

  if (categoryConsistent) {
    matchingAttributes.push(`Category (${lostPerceived.category})`);
  } else if (categoryRelated) {
    nonMatchingAttributes.push(`Category differs but related ("${lostPerceived.category}" vs "${foundPerceived.category}")`);
    // Mild penalty when categories are not identical
    totalScore = Math.max(0, totalScore - 5);
  } else {
    nonMatchingAttributes.push(`Category mismatch ("${lostPerceived.category}" vs "${foundPerceived.category}")`);
    totalScore = Math.max(0, totalScore - 15);
  }

  if (nameResult.matched) {
    matchingAttributes.push(`Item Name (${lostPerceived.itemName} ↔ ${foundPerceived.itemName})`);
  } else {
    nonMatchingAttributes.push(`Item Name ("${lostPerceived.itemName}" vs "${foundPerceived.itemName}")`);
  }

  if (colourResult.matched) {
    matchingAttributes.push(`Colour (${lostPerceived.colour} ↔ ${foundPerceived.colour})`);
  } else {
    nonMatchingAttributes.push(`Colour ("${lostPerceived.colour}" vs "${foundPerceived.colour}")`);
  }

  if (locationResult.matched) {
    matchingAttributes.push(`Location (${lostPerceived.location} ↔ ${foundPerceived.location})`);
  } else {
    nonMatchingAttributes.push(`Location ("${lostPerceived.location}" vs "${foundPerceived.location}")`);
  }

  if (dateResult.matched) {
    matchingAttributes.push(`Date Proximity (${dateResult.detail})`);
  } else {
    nonMatchingAttributes.push(`Date Proximity (${dateResult.detail})`);
  }

  let confidenceLevel = null;
  let isMatch = false;

  if (totalScore >= highThreshold) {
    confidenceLevel = 'high';
    isMatch = true;
  } else if (totalScore >= moderateThreshold) {
    confidenceLevel = 'moderate';
    isMatch = true;
  }

  return {
    matchingScore: totalScore,
    confidenceLevel,
    isMatch,
    categoryConsistent,
    scoreBreakdown: {
      itemName: namePoints,
      colour: colourPoints,
      location: locationPoints,
      dateProximity: datePoints
    },
    details: {
      name: nameResult.detail,
      colour: colourResult.detail,
      location: locationResult.detail,
      date: dateResult.detail
    },
    matchingAttributes,
    nonMatchingAttributes,
    thresholds: { highThreshold, moderateThreshold, maxDateWindowDays }
  };
}

module.exports = {
  compareReports,
  scoreItemName,
  scoreColour,
  scoreLocation,
  scoreDateProximity
};
