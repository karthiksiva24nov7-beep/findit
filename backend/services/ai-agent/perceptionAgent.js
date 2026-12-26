const kb = require('./knowledgeBase');

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'my', 'your', 'our', 'is', 'was', 'were', 'in', 'on', 'at', 'near',
  'by', 'with', 'from', 'to', 'of', 'for', 'and', 'or', 'it', 'this', 'that', 'around',
  'outside', 'inside', 'lost', 'found', 'item', 'very', 'some', 'please', 'help'
]);

/**
 * Normalizes raw text: lowercase, strip punctuation, collapse whitespace.
 */
function normalizeText(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts meaningful tokens excluding filler stop words.
 */
function tokenize(input) {
  const normalized = normalizeText(input);
  if (!normalized) return [];
  const rawTokens = normalized.split(/[\s-]+/).filter(Boolean);
  const meaningful = rawTokens.filter((t) => t.length > 1 && !STOP_WORDS.has(t));
  return Array.from(new Set(meaningful.length > 0 ? meaningful : rawTokens));
}

/**
 * Maps an item name (or description clue) to a canonical concept key from the ontology.
 */
function resolveCanonicalItem(itemName) {
  const normalized = normalizeText(itemName);
  if (!normalized) return '';

  // Check exact phrase containment longest-alias-first to avoid partial overshadowing
  let bestKey = '';
  let bestLen = 0;

  for (const [canonicalKey, aliases] of Object.entries(kb.ITEM_SYNONYM_GROUPS)) {
    for (const alias of aliases) {
      const normAlias = normalizeText(alias);
      if (normalized === normAlias) {
        return canonicalKey;
      }
      const boundaryRegex = new RegExp(`(?:^|\\s)${normAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`);
      if (boundaryRegex.test(normalized) && normAlias.length > bestLen) {
        bestKey = canonicalKey;
        bestLen = normAlias.length;
      }
    }
  }

  return bestKey;
}

/**
 * Maps a colour string to its canonical colour family.
 */
function resolveColourGroup(colourText) {
  const normalized = normalizeText(colourText);
  if (!normalized) return '';

  let bestFamily = '';
  let bestLen = 0;

  for (const [family, terms] of Object.entries(kb.COLOUR_FAMILIES)) {
    for (const term of terms) {
      const normTerm = normalizeText(term);
      if (normalized === normTerm) {
        return family;
      }
      if (normalized.includes(normTerm) && normTerm.length > bestLen) {
        bestFamily = family;
        bestLen = normTerm.length;
      }
    }
  }

  return bestFamily;
}

/**
 * Maps a campus location string to its canonical location key.
 */
function resolveCanonicalLocation(locationText) {
  const normalized = normalizeText(locationText);
  if (!normalized) return '';

  let bestKey = '';
  let bestLen = 0;

  for (const [locKey, info] of Object.entries(kb.CAMPUS_LOCATIONS)) {
    for (const alias of info.aliases) {
      const normAlias = normalizeText(alias);
      if (normalized === normAlias) {
        return locKey;
      }
      const boundaryRegex = new RegExp(`(?:^|\\s)${normAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`);
      if (boundaryRegex.test(normalized) && normAlias.length > bestLen) {
        bestKey = locKey;
        bestLen = normAlias.length;
      }
    }
  }

  return bestKey;
}

/**
 * Perception Agent: receives a raw or stored report and produces a structured,
 * normalized representation for the downstream Search and Matching agents.
 */
function perceiveReport(report, type = 'lost') {
  const rawDate = type === 'lost' ? report.dateLost : report.dateFound;
  const parsedDate = rawDate ? new Date(rawDate) : null;

  const itemName = String(report.itemName || '').trim();
  const category = String(report.category || '').trim();
  const colour = String(report.colour || '').trim();
  const location = String(report.location || '').trim();
  const description = String(report.description || '').trim();

  const normalizedName = normalizeText(itemName);
  const nameTokens = tokenize(itemName);
  const descTokens = tokenize(description);
  const canonicalName = resolveCanonicalItem(itemName) || resolveCanonicalItem(description);
  const colourGroup = resolveColourGroup(colour);
  const canonicalLocation = resolveCanonicalLocation(location);

  return {
    id: report._id ? report._id.toString() : null,
    type,
    itemName,
    category,
    colour,
    location,
    date: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null,
    description,
    normalized: {
      name: normalizedName,
      canonicalName,
      nameTokens,
      descTokens,
      allTokens: Array.from(new Set([...nameTokens, ...descTokens])),
      colour: normalizeText(colour),
      colourGroup,
      location: normalizeText(location),
      canonicalLocation,
      locationTokens: tokenize(location)
    },
    toMeta() {
      return {
        canonicalName,
        tokens: Array.from(new Set([...nameTokens, ...descTokens])).slice(0, 30),
        colourGroup,
        canonicalLocation
      };
    }
  };
}

module.exports = {
  normalizeText,
  tokenize,
  resolveCanonicalItem,
  resolveColourGroup,
  resolveCanonicalLocation,
  perceiveReport
};
