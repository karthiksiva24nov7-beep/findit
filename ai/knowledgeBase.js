/**
 * ai/knowledgeBase.js
 * Module IV: Knowledge Representation (Item Frames, Colour Synonyms, Location Hierarchy).
 *
 * Plain English summary:
 * - "Frames" are templates that describe what slots (fields) each type of item has.
 * - "Colour synonyms" group similar words like "navy" and "dark blue" into one canonical colour.
 * - "Location hierarchy" organizes campus spots as Campus -> Zone -> Building -> Room,
 *   so we know whether two places are exact, in the same building, or in the same zone.
 */

'use strict';

// 1. ITEM FRAMES (each category has expected slots and sensible default values)
const ITEM_FRAMES = {
  'Wallet / Purse': {
    parent: 'Personal Item',
    slots: {
      material: { default: 'leather or fabric', note: 'Common wallet material' },
      hasCards: { default: 'unknown', note: 'May hold ID or bank cards' },
      size: { default: 'pocket-sized', note: 'Small personal accessory' }
    },
    synonyms: ['wallet', 'purse', 'billfold', 'cardholder', 'card holder', 'coin purse', 'pocketbook'],
    relatedCategories: ['ID Card / Documents', 'Bag / Backpack']
  },
  'Mobile Phone': {
    parent: 'Electronics',
    slots: {
      brand: { default: 'unspecified', note: 'Phone brand or model' },
      hasCase: { default: 'unknown', note: 'Protective case colour/style' },
      lockScreen: { default: 'protected', note: 'Good private detail for verification' }
    },
    synonyms: ['phone', 'mobile', 'mobile phone', 'smartphone', 'cellphone', 'cell phone', 'iphone', 'android', 'galaxy', 'pixel', 'oneplus'],
    relatedCategories: ['Electronics', 'Charger / Cable']
  },
  Electronics: {
    parent: 'Campus Tech',
    slots: {
      brand: { default: 'unspecified', note: 'Manufacturer name' },
      serialNumber: { default: 'hidden', note: 'Keep in privateDetail for proof' },
      powerType: { default: 'battery or USB', note: 'Charging type' }
    },
    synonyms: ['earbuds', 'airpods', 'earphones', 'tws', 'headphones', 'headset', 'watch', 'smartwatch', 'calculator', 'laptop', 'macbook', 'mouse', 'pendrive', 'usb', 'powerbank', 'power bank', 'tablet', 'ipad', 'speaker'],
    relatedCategories: ['Mobile Phone', 'Charger / Cable']
  },
  'ID Card / Documents': {
    parent: 'Official Document',
    slots: {
      issuer: { default: 'College', note: 'Usually issued by campus office' },
      hasLanyard: { default: 'unknown', note: 'Often attached to a strap' },
      holderName: { default: 'hidden', note: 'Do not expose publicly' }
    },
    synonyms: ['id card', 'college id', 'student id', 'identity card', 'campus card', 'access card', 'badge', 'library card', 'bus pass', 'hall ticket', 'certificate', 'document', 'admit card', 'passport'],
    relatedCategories: ['Wallet / Purse', 'Books / Stationery']
  },
  'Bottle / Flask': {
    parent: 'Daily Utility',
    slots: {
      material: { default: 'steel or plastic', note: 'Typical flask material' },
      capacity: { default: '500ml-1L', note: 'Standard student bottle size' },
      capType: { default: 'screw or flip', note: 'Distinctive cap clue' }
    },
    synonyms: ['bottle', 'water bottle', 'flask', 'thermos', 'hydro flask', 'hydroflask', 'tumbler', 'sipper', 'mug'],
    relatedCategories: ['Bag / Backpack']
  },
  'Bag / Backpack': {
    parent: 'Carrier',
    slots: {
      compartments: { default: 'multiple', note: 'Number of pockets/zips' },
      contents: { default: 'hidden', note: 'Keep inside items private' },
      straps: { default: 'shoulder straps', note: 'Type of strap' }
    },
    synonyms: ['backpack', 'bag', 'rucksack', 'school bag', 'college bag', 'laptop bag', 'knapsack', 'daypack', 'tote', 'tote bag', 'handbag', 'satchel', 'pouch'],
    relatedCategories: ['Books / Stationery', 'Clothing']
  },
  Keys: {
    parent: 'Personal Item',
    slots: {
      keyCount: { default: '1+', note: 'How many keys are on the ring' },
      keychain: { default: 'unspecified', note: 'Distinctive tag or charm' },
      keyType: { default: 'room/vehicle/locker', note: 'Purpose of key' }
    },
    synonyms: ['key', 'keys', 'keychain', 'key ring', 'keyring', 'bike key', 'car key', 'scooter key', 'room key', 'hostel key', 'locker key'],
    relatedCategories: ['Wallet / Purse']
  },
  'Charger / Cable': {
    parent: 'Campus Tech',
    slots: {
      connector: { default: 'USB-C or barrel', note: 'Plug shape' },
      wattage: { default: 'unspecified', note: 'e.g., 45W, 65W, 20W' },
      brand: { default: 'unspecified', note: 'Adapter brand' }
    },
    synonyms: ['charger', 'laptop charger', 'phone charger', 'power adapter', 'adapter', 'power brick', 'cable', 'charging cable', 'usb cable', 'type c charger', 'type-c charger'],
    relatedCategories: ['Electronics', 'Mobile Phone']
  },
  'Books / Stationery': {
    parent: 'Academic Material',
    slots: {
      subject: { default: 'unspecified', note: 'Course or title' },
      binding: { default: 'spiral or hardcover', note: 'Cover style' },
      handwriting: { default: 'check owner', note: 'Notes help verify ownership' }
    },
    synonyms: ['book', 'textbook', 'notebook', 'diary', 'journal', 'register', 'binder', 'notes', 'file', 'folder', 'pencil box', 'pen', 'geometry box'],
    relatedCategories: ['Bag / Backpack', 'ID Card / Documents']
  },
  'Accessories / Jewelry': {
    parent: 'Personal Accessory',
    slots: {
      material: { default: 'metal or plastic', note: 'Frame or band type' },
      wearStyle: { default: 'worn item', note: 'Glasses, ring, bracelet, etc.' },
      distinctMark: { default: 'unspecified', note: 'Engraving or scratch' }
    },
    synonyms: ['glasses', 'spectacles', 'eyeglasses', 'sunglasses', 'shades', 'specs', 'ring', 'bracelet', 'chain', 'necklace', 'earring', 'earrings', 'bangle', 'cap', 'hat', 'scarf'],
    relatedCategories: ['Clothing']
  },
  Clothing: {
    parent: 'Apparel',
    slots: {
      size: { default: 'unspecified', note: 'S/M/L/XL' },
      brand: { default: 'unspecified', note: 'Label brand' },
      fabric: { default: 'cotton or fleece', note: 'Material clue' }
    },
    synonyms: ['jacket', 'hoodie', 'coat', 'sweater', 'blazer', 'sweatshirt', 'shirt', 't-shirt', 'cardigan', 'umbrella', 'lab coat'],
    relatedCategories: ['Bag / Backpack', 'Accessories / Jewelry']
  },
  Other: {
    parent: 'General Item',
    slots: {
      material: { default: 'unspecified', note: 'General build material' },
      brand: { default: 'unspecified', note: 'If visible' },
      notes: { default: 'none', note: 'Any distinguishing feature' }
    },
    synonyms: ['umbrella', 'parasol', 'box', 'helmet', 'lunch box', 'tiffin', 'instrument', 'tool'],
    relatedCategories: []
  }
};

// Also map common item concept names directly so synonyms match across wording styles
const ITEM_SYNONYM_GROUPS = {
  wallet: ['wallet', 'purse', 'billfold', 'cardholder', 'card holder', 'coin purse', 'leather wallet'],
  phone: ['phone', 'mobile', 'mobile phone', 'smartphone', 'cell phone', 'cellphone', 'iphone', 'android', 'galaxy', 'pixel', 'oneplus'],
  bottle: ['bottle', 'water bottle', 'flask', 'thermos', 'hydro flask', 'hydroflask', 'tumbler', 'sipper'],
  id_card: ['id card', 'college id', 'college id card', 'student id', 'student id card', 'identity card', 'campus card', 'access card', 'badge', 'library card'],
  earbuds: ['earbuds', 'wireless earbuds', 'earphones', 'airpods', 'buds', 'tws', 'bluetooth earphones'],
  headphones: ['headphones', 'headset', 'over ear headphones', 'neckband'],
  charger: ['charger', 'laptop charger', 'phone charger', 'power adapter', 'adapter', 'power brick', 'charging cable', 'usb cable', 'type c charger', 'type-c charger'],
  backpack: ['backpack', 'bag', 'rucksack', 'school bag', 'college bag', 'laptop bag', 'knapsack', 'daypack', 'tote bag'],
  keys: ['key', 'keys', 'keychain', 'key ring', 'keyring', 'bike key', 'car key', 'room key', 'hostel key', 'locker key'],
  watch: ['watch', 'wristwatch', 'smartwatch', 'smart watch', 'fitness band'],
  glasses: ['glasses', 'spectacles', 'eyeglasses', 'sunglasses', 'shades', 'specs'],
  notebook: ['notebook', 'diary', 'journal', 'register', 'binder', 'notes', 'textbook', 'book'],
  calculator: ['calculator', 'scientific calculator', 'casio calculator', 'calc'],
  laptop: ['laptop', 'macbook', 'ultrabook', 'chromebook'],
  umbrella: ['umbrella', 'parasol'],
  jacket: ['jacket', 'hoodie', 'coat', 'sweater', 'blazer', 'sweatshirt', 'lab coat'],
  pendrive: ['pendrive', 'pen drive', 'usb drive', 'flash drive', 'thumb drive'],
  powerbank: ['powerbank', 'power bank', 'portable charger']
};

// 2. COLOUR SYNONYMS (group variations under one canonical colour)
const COLOUR_SYNONYMS = {
  black: ['black', 'matte black', 'jet black', 'charcoal', 'obsidian', 'onyx', 'graphite', 'ebony'],
  white: ['white', 'off white', 'off-white', 'ivory', 'cream', 'pearl', 'snow', 'chalk'],
  grey: ['grey', 'gray', 'silver', 'slate', 'ash', 'metallic', 'space grey', 'space gray', 'chrome'],
  blue: ['blue', 'navy', 'navy blue', 'dark blue', 'light blue', 'sky blue', 'royal blue', 'teal', 'cyan', 'turquoise', 'azure', 'indigo', 'cobalt'],
  red: ['red', 'crimson', 'maroon', 'burgundy', 'wine', 'scarlet', 'cherry'],
  green: ['green', 'dark green', 'light green', 'olive', 'emerald', 'mint', 'forest green', 'lime', 'sage'],
  yellow: ['yellow', 'gold', 'golden', 'mustard', 'amber', 'beige', 'tan', 'khaki', 'cream gold'],
  brown: ['brown', 'dark brown', 'light brown', 'chocolate', 'coffee', 'espresso', 'chestnut', 'walnut', 'camel'],
  orange: ['orange', 'peach', 'rust', 'copper', 'coral'],
  pink: ['pink', 'rose', 'rose gold', 'magenta', 'hot pink', 'blush'],
  purple: ['purple', 'violet', 'lavender', 'plum', 'mauve', 'lilac']
};

// Mildly confusable colour groups (not identical, but similar under poor lighting)
const SIMILAR_COLOUR_PAIRS = {
  black: ['grey', 'brown'],
  grey: ['black', 'white'],
  blue: ['purple'],
  purple: ['blue', 'pink'],
  red: ['pink', 'orange', 'brown'],
  brown: ['black', 'yellow'],
  yellow: ['orange', 'brown'],
  white: ['grey']
};

// 3. LOCATION HIERARCHY (Campus -> Zone -> Building -> Spot/Alias)
// Each entry also points to its nearest node ID in ai/campusGraph.js.
const LOCATION_HIERARCHY = {
  Campus: {
    'Library Zone': {
      'Central Library': {
        graphNode: 'LIBRARY',
        aliases: ['library', 'central library', 'college library', 'main library', 'lib', 'digital library'],
        spots: ['reading room', 'study hall', 'library entrance', 'second floor study desk', 'book stack']
      }
    },
    'Academic Zone': {
      'Academic Block A': {
        graphNode: 'BLOCK_A',
        aliases: ['block a', 'academic block a', 'main block', 'main building', 'a block', 'cs block', 'cse block'],
        spots: ['lecture hall a', 'room a101', 'room a204', 'block a corridor']
      },
      'Academic Block B': {
        graphNode: 'BLOCK_B',
        aliases: ['block b', 'academic block b', 'b block', 'science block', 'ece block'],
        spots: ['lecture hall b', 'room b102', 'room b205', 'block b corridor']
      },
      'Computer Lab': {
        graphNode: 'COMPUTER_LAB',
        aliases: ['computer lab', 'computer center', 'cse lab', 'it lab', 'coding lab', 'programming lab', 'ai lab', 'lab', 'labs'],
        spots: ['lab 1', 'lab 2', 'workstation 14', 'server room']
      }
    },
    'Student Life Zone': {
      'Student Center': {
        graphNode: 'COLLECTION_DESK',
        aliases: ['student center', 'student union', 'collection desk', 'lost and found desk', 'lost and found office', 'common room', 'activity center', 'club room'],
        spots: ['help desk', 'reception desk', 'notice board']
      },
      Cafeteria: {
        graphNode: 'CAFETERIA',
        aliases: ['cafeteria', 'canteen', 'food court', 'mess', 'coffee shop', 'cafe', 'dining hall'],
        spots: ['canteen counter', 'juice stall', 'outdoor seating']
      },
      Auditorium: {
        graphNode: 'AUDITORIUM',
        aliases: ['auditorium', 'seminar hall', 'main hall', 'assembly hall', 'conference hall', 'audi'],
        spots: ['stage', 'front row', 'auditorium lobby']
      }
    },
    'Residential & Sports Zone': {
      'Hostel Area': {
        graphNode: 'HOSTEL',
        aliases: ['hostel', 'dorm', 'dormitory', 'boys hostel', 'girls hostel', 'hostel block'],
        spots: ['hostel lobby', 'hostel corridor', 'warden office']
      },
      'Sports Complex': {
        graphNode: 'SPORTS',
        aliases: ['sports complex', 'gym', 'gymnasium', 'playground', 'football ground', 'cricket ground', 'basketball court', 'badminton court', 'stadium'],
        spots: ['locker room', 'court bench', 'track']
      }
    },
    'Entry Zone': {
      'Main Gate & Parking': {
        graphNode: 'MAIN_GATE',
        aliases: ['main gate', 'campus gate', 'gate', 'parking', 'parking lot', 'bike parking', 'car parking', 'bus stop', 'shuttle stop'],
        spots: ['security cabin', 'cycle stand', 'two-wheeler bay']
      },
      'Admin Block': {
        graphNode: 'ADMIN_BLOCK',
        aliases: ['admin block', 'administration building', 'dean office', 'registrar', 'office', 'reception'],
        spots: ['accounts counter', 'exam cell', 'waiting lobby']
      }
    }
  }
};

// Flatten the hierarchy once so lookups are fast and easy to read
const FLAT_LOCATIONS = [];
for (const [zone, buildings] of Object.entries(LOCATION_HIERARCHY.Campus)) {
  for (const [building, info] of Object.entries(buildings)) {
    FLAT_LOCATIONS.push({
      zone,
      building,
      graphNode: info.graphNode,
      terms: [...info.aliases, ...info.spots, building.toLowerCase()]
    });
  }
}

const ITEM_CATEGORIES = Object.keys(ITEM_FRAMES);

// Helper: clean up text for safe comparison
function cleanText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Helper: break text into meaningful words
function getTokens(text) {
  const stopWords = new Set(['a', 'an', 'the', 'my', 'in', 'on', 'at', 'near', 'with', 'of', 'and', 'to', 'from']);
  return Array.from(
    new Set(
      cleanText(text)
        .split(/[\s-]+/)
        .filter((w) => w.length > 1 && !stopWords.has(w))
    )
  );
}

/**
 * Turn an item object into a structured Frame instance, filling missing slots with defaults.
 */
function instantiateFrame(item = {}) {
  const category = ITEM_FRAMES[item.category] ? item.category : 'Other';
  const template = ITEM_FRAMES[category];
  const slots = {};

  for (const [slotName, meta] of Object.entries(template.slots)) {
    const provided = item[slotName];
    slots[slotName] = {
      value: provided !== undefined && String(provided).trim() !== '' ? String(provided).trim() : meta.default,
      isDefault: provided === undefined || String(provided).trim() === '',
      note: meta.note
    };
  }

  return {
    category,
    parent: template.parent,
    itemName: item.itemName || item.name || 'Unnamed Item',
    canonicalColour: normalizeColour(item.colour) || 'unknown',
    locationPath: getLocationPath(item.location),
    slots
  };
}

/**
 * Resolve any colour text (e.g. "Navy Blue") to its canonical group ("blue").
 */
function normalizeColour(colourText) {
  const cleaned = cleanText(colourText);
  if (!cleaned) return '';

  let bestGroup = '';
  let bestLen = 0;

  for (const [group, words] of Object.entries(COLOUR_SYNONYMS)) {
    for (const word of words) {
      const normWord = cleanText(word);
      if (cleaned === normWord) return group;
      if (cleaned.includes(normWord) && normWord.length > bestLen) {
        bestGroup = group;
        bestLen = normWord.length;
      }
    }
  }
  return bestGroup;
}

/**
 * Compare two colour strings using the synonym knowledge base.
 * Returns one of: 'exact', 'synonym', 'similar', 'different', 'missing'.
 */
function compareColours(colourA, colourB) {
  const a = cleanText(colourA);
  const b = cleanText(colourB);
  if (!a || !b) return 'missing';
  if (a === b) return 'exact';

  const groupA = normalizeColour(a);
  const groupB = normalizeColour(b);
  if (groupA && groupB && groupA === groupB) return 'synonym';
  if (groupA && groupB && (SIMILAR_COLOUR_PAIRS[groupA] || []).includes(groupB)) return 'similar';
  return 'different';
}

/**
 * Find the hierarchy entry (Campus -> Zone -> Building -> Graph Node) for a location string.
 */
function resolveLocation(locationText) {
  const cleaned = cleanText(locationText);
  if (!cleaned) return null;

  let best = null;
  let bestLen = 0;

  for (const entry of FLAT_LOCATIONS) {
    for (const term of entry.terms) {
      const normTerm = cleanText(term);
      if (cleaned === normTerm) return entry;
      const rx = new RegExp(`(?:^|\\s)${normTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`);
      if (rx.test(cleaned) && normTerm.length > bestLen) {
        best = entry;
        bestLen = normTerm.length;
      }
    }
  }
  return best;
}

function getLocationPath(locationText) {
  const resolved = resolveLocation(locationText);
  if (!resolved) return `Campus > Unknown (${cleanText(locationText) || 'unspecified'})`;
  return `Campus > ${resolved.zone} > ${resolved.building}`;
}

function nearestGraphNode(locationText) {
  const resolved = resolveLocation(locationText);
  return resolved ? resolved.graphNode : 'MAIN_GATE';
}

/**
 * Compare two locations using the Campus -> Zone -> Building hierarchy.
 * Returns: 'exact', 'same_building', 'same_zone', 'different', 'missing'.
 */
function compareLocations(locA, locB) {
  const a = cleanText(locA);
  const b = cleanText(locB);
  if (!a || !b) return 'missing';
  if (a === b) return 'exact';

  const resA = resolveLocation(a);
  const resB = resolveLocation(b);
  if (resA && resB) {
    if (resA.building === resB.building) return 'same_building';
    if (resA.zone === resB.zone) return 'same_zone';
    return 'different';
  }
  return 'different';
}

/**
 * Map an item name to a canonical concept key like "wallet" or "earbuds".
 */
function resolveItemConcept(itemName) {
  const cleaned = cleanText(itemName);
  if (!cleaned) return '';

  let bestKey = '';
  let bestLen = 0;

  for (const [key, aliases] of Object.entries(ITEM_SYNONYM_GROUPS)) {
    for (const alias of aliases) {
      const normAlias = cleanText(alias);
      if (cleaned === normAlias) return key;
      const rx = new RegExp(`(?:^|\\s)${normAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`);
      if (rx.test(cleaned) && normAlias.length > bestLen) {
        bestKey = key;
        bestLen = normAlias.length;
      }
    }
  }
  return bestKey;
}

/**
 * Compare two item names using synonym groups and shared words.
 * Returns: 'exact', 'synonym', 'partial', 'different', 'missing'.
 */
function compareItemNames(nameA, nameB) {
  const a = cleanText(nameA);
  const b = cleanText(nameB);
  if (!a || !b) return 'missing';
  if (a === b) return 'exact';

  const conceptA = resolveItemConcept(a);
  const conceptB = resolveItemConcept(b);
  if (conceptA && conceptB && conceptA === conceptB) return 'synonym';

  if (a.includes(b) || b.includes(a)) return 'partial';

  const tokensA = getTokens(a);
  const tokensB = getTokens(b);
  const overlap = tokensA.filter((t) => tokensB.includes(t));
  if (overlap.length > 0) return 'partial';

  return 'different';
}

/**
 * Compare two categories.
 * Returns: 'exact', 'related', 'different', 'missing'.
 */
function compareCategories(catA, catB) {
  if (!catA || !catB) return 'missing';
  if (catA === catB) return 'exact';
  const rel = ITEM_FRAMES[catA]?.relatedCategories || [];
  if (rel.includes(catB)) return 'related';
  return 'different';
}

/**
 * Compare lost date and found date.
 * Positive daysDiff means found AFTER lost (normal timeline).
 */
function compareDates(lostDate, foundDate) {
  if (!lostDate || !foundDate) return { bucket: 'missing', daysDiff: null };
  const dLost = new Date(lostDate);
  const dFound = new Date(foundDate);
  if (Number.isNaN(dLost.getTime()) || Number.isNaN(dFound.getTime())) {
    return { bucket: 'missing', daysDiff: null };
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const daysDiff = Math.round((dFound.getTime() - dLost.getTime()) / msPerDay);

  if (daysDiff < -1) return { bucket: 'invalid_order', daysDiff };
  if (Math.abs(daysDiff) === 0 || daysDiff === -1) return { bucket: 'same_day', daysDiff };
  if (daysDiff <= 3) return { bucket: 'within_3_days', daysDiff };
  if (daysDiff <= 7) return { bucket: 'within_7_days', daysDiff };
  if (daysDiff <= 30) return { bucket: 'within_30_days', daysDiff };
  return { bucket: 'outside_window', daysDiff };
}

/**
 * Extract clean discrete features used by BOTH Forward Chaining and Naive Bayes.
 */
function extractFeatures(lostItem, foundItem) {
  const lostName = lostItem.itemName || lostItem.name || '';
  const foundName = foundItem.itemName || foundItem.name || '';
  const lostDate = lostItem.dateLost || lostItem.date || null;
  const foundDate = foundItem.dateFound || foundItem.date || null;
  const dateInfo = compareDates(lostDate, foundDate);

  const features = {
    categoryMatch: compareCategories(lostItem.category, foundItem.category),
    nameMatch: compareItemNames(lostName, foundName),
    colourMatch: compareColours(lostItem.colour, foundItem.colour),
    locationMatch: compareLocations(lostItem.location, foundItem.location),
    dateProximity: dateInfo.bucket
  };

  return {
    features,
    meta: {
      daysDiff: dateInfo.daysDiff,
      lostConcept: resolveItemConcept(lostName),
      foundConcept: resolveItemConcept(foundName),
      lostColourGroup: normalizeColour(lostItem.colour),
      foundColourGroup: normalizeColour(foundItem.colour),
      lostLocationPath: getLocationPath(lostItem.location),
      foundLocationPath: getLocationPath(foundItem.location),
      lostGraphNode: nearestGraphNode(lostItem.location),
      foundGraphNode: nearestGraphNode(foundItem.location),
      lostFrame: instantiateFrame(lostItem),
      foundFrame: instantiateFrame(foundItem)
    }
  };
}

/**
 * Returns a clean snapshot of the Knowledge Base for the /kb UI page.
 */
function getKnowledgeBaseSnapshot() {
  return {
    itemCategories: ITEM_CATEGORIES,
    itemFrames: ITEM_FRAMES,
    itemSynonymGroups: ITEM_SYNONYM_GROUPS,
    colourSynonyms: COLOUR_SYNONYMS,
    locationHierarchy: LOCATION_HIERARCHY
  };
}

module.exports = {
  ITEM_CATEGORIES,
  ITEM_FRAMES,
  ITEM_SYNONYM_GROUPS,
  COLOUR_SYNONYMS,
  LOCATION_HIERARCHY,
  cleanText,
  getTokens,
  instantiateFrame,
  normalizeColour,
  compareColours,
  resolveLocation,
  getLocationPath,
  nearestGraphNode,
  compareLocations,
  resolveItemConcept,
  compareItemNames,
  compareCategories,
  compareDates,
  extractFeatures,
  getKnowledgeBaseSnapshot
};
