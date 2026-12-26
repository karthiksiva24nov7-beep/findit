const LostItem = require('../../models/LostItem');
const FoundItem = require('../../models/FoundItem');
const Match = require('../../models/Match');
const Activity = require('../../models/Activity');

/**
 * Domain ontology for transparent knowledge-based reasoning.
 * Maps synonyms and closely related terms to canonical concepts.
 */
const ITEM_SYNONYM_GROUPS = {
  wallet: ['wallet', 'billfold', 'purse', 'cardholder', 'card holder', 'coin purse', 'leather wallet', 'pocketbook'],
  phone: ['phone', 'mobile', 'mobile phone', 'smartphone', 'cell phone', 'cellphone', 'iphone', 'android', 'galaxy', 'pixel', 'oneplus'],
  water_bottle: ['bottle', 'water bottle', 'flask', 'thermos', 'hydroflask', 'hydro flask', 'tumbler', 'sipper', 'milton', 'canteen bottle'],
  id_card: ['id card', 'college id', 'college id card', 'student id', 'student id card', 'identity card', 'campus card', 'access card', 'badge', 'smart card', 'library card'],
  earbuds: ['earbuds', 'wireless earbuds', 'earphones', 'airpods', 'buds', 'tws', 'headphones', 'headset', 'neckband', 'bluetooth earphones'],
  charger: ['charger', 'laptop charger', 'power adapter', 'adapter', 'power brick', 'charging cable', 'usb cable', 'type c charger', 'type-c charger', 'macbook charger', 'phone charger'],
  backpack: ['backpack', 'bag', 'rucksack', 'school bag', 'college bag', 'laptop bag', 'knapsack', 'daypack', 'tote bag', 'handbag'],
  keys: ['keys', 'key', 'keychain', 'key ring', 'keyring', 'bike key', 'car key', 'room key', 'hostel key', 'locker key'],
  watch: ['watch', 'wristwatch', 'smartwatch', 'smart watch', 'fitness band', 'apple watch'],
  glasses: ['glasses', 'spectacles', 'eyeglasses', 'sunglasses', 'shades', 'specs'],
  notebook: ['notebook', 'diary', 'journal', 'binder', 'register', 'notes', 'textbook', 'book', 'workbook'],
  calculator: ['calculator', 'scientific calculator', 'casio calculator', 'calc'],
  laptop: ['laptop', 'macbook', 'notebook pc', 'ultrabook', 'chromebook'],
  umbrella: ['umbrella', 'parasol'],
  jewelry: ['ring', 'bracelet', 'necklace', 'chain', 'pendant', 'earring', 'earrings', 'bangle'],
  jacket: ['jacket', 'hoodie', 'coat', 'sweater', 'blazer', 'sweatshirt', 'cardigan', 'windcheater']
};

/**
 * Related item concept links (weaker than synonym match).
 */
const RELATED_ITEM_GROUPS = {
  charger: ['laptop', 'phone', 'earbuds'],
  laptop: ['charger', 'backpack'],
  earbuds: ['phone', 'charger'],
  notebook: ['backpack'],
  id_card: ['wallet'],
  wallet: ['id_card', 'keys']
};

/**
 * Colour family taxonomy so basic variations match moderately while unrelated colours score 0.
 */
const COLOUR_FAMILIES = {
  black: ['black', 'matte black', 'jet black', 'charcoal', 'obsidian', 'onyx', 'graphite', 'dark grey', 'dark gray'],
  white: ['white', 'off white', 'off-white', 'ivory', 'cream', 'pearl', 'snow'],
  grey: ['grey', 'gray', 'silver', 'slate', 'ash', 'metallic', 'space grey', 'space gray'],
  blue: ['blue', 'navy', 'navy blue', 'dark blue', 'light blue', 'sky blue', 'royal blue', 'teal', 'cyan', 'turquoise', 'azure', 'indigo'],
  red: ['red', 'crimson', 'maroon', 'burgundy', 'wine', 'scarlet', 'coral'],
  green: ['green', 'dark green', 'light green', 'olive', 'emerald', 'mint', 'forest green', 'lime', 'sage'],
  yellow: ['yellow', 'gold', 'golden', 'mustard', 'amber', 'beige', 'tan', 'camel', 'khaki'],
  brown: ['brown', 'dark brown', 'light brown', 'chocolate', 'tan', 'coffee', 'espresso', 'chestnut', 'walnut'],
  orange: ['orange', 'peach', 'rust', 'copper'],
  pink: ['pink', 'rose', 'rose gold', 'magenta', 'hot pink', 'blush'],
  purple: ['purple', 'violet', 'lavender', 'plum', 'mauve', 'lilac']
};

/**
 * Pairs of colour families that people occasionally confuse slightly (partial credit only).
 */
const SIMILAR_COLOUR_FAMILIES = {
  black: ['grey', 'brown'],
  grey: ['black', 'white'],
  blue: ['purple'],
  purple: ['blue', 'pink'],
  red: ['pink', 'orange', 'brown'],
  brown: ['black', 'yellow'],
  yellow: ['orange', 'brown'],
  white: ['grey']
};

/**
 * Campus location ontology with canonical names, aliases, and nearby adjacency links.
 */
const CAMPUS_LOCATIONS = {
  central_library: {
    label: 'Central Library',
    aliases: ['library', 'central library', 'college library', 'main library', 'lib', 'reading room', 'study hall', 'digital library'],
    nearby: ['academic_block_a', 'computer_center', 'auditorium']
  },
  cafeteria: {
    label: 'Cafeteria',
    aliases: ['cafeteria', 'canteen', 'food court', 'mess', 'coffee shop', 'cafe', 'student cafe', 'dining hall'],
    nearby: ['student_center', 'quad', 'hostel_block']
  },
  academic_block_a: {
    label: 'Academic Block A',
    aliases: ['block a', 'academic block a', 'main block', 'main building', 'a block', 'lecture hall a', 'cs block', 'cse block'],
    nearby: ['central_library', 'academic_block_b', 'computer_center', 'quad']
  },
  academic_block_b: {
    label: 'Academic Block B',
    aliases: ['block b', 'academic block b', 'b block', 'lecture hall b', 'science block', 'ece block'],
    nearby: ['academic_block_a', 'lab_complex', 'quad']
  },
  computer_center: {
    label: 'Computer Center / Labs',
    aliases: ['computer center', 'computer lab', 'cse lab', 'it lab', 'coding lab', 'programming lab', 'lab', 'labs', 'ai lab', 'server lab'],
    nearby: ['central_library', 'academic_block_a', 'lab_complex']
  },
  lab_complex: {
    label: 'Lab Complex',
    aliases: ['lab complex', 'electronics lab', 'physics lab', 'workshop', 'robotics lab', 'innovation lab'],
    nearby: ['academic_block_b', 'computer_center']
  },
  auditorium: {
    label: 'Auditorium',
    aliases: ['auditorium', 'seminar hall', 'main hall', 'assembly hall', 'conference hall', 'audi'],
    nearby: ['central_library', 'student_center', 'quad']
  },
  sports_complex: {
    label: 'Sports Complex',
    aliases: ['sports complex', 'gym', 'gymnasium', 'playground', 'football ground', 'cricket ground', 'basketball court', 'badminton court', 'stadium'],
    nearby: ['parking_lot', 'hostel_block']
  },
  hostel_block: {
    label: 'Hostel Area',
    aliases: ['hostel', 'dorm', 'dormitory', 'boys hostel', 'girls hostel', 'hostel lobby', 'hostel corridor', 'hostel block'],
    nearby: ['cafeteria', 'sports_complex', 'parking_lot']
  },
  parking_lot: {
    label: 'Parking Lot',
    aliases: ['parking', 'parking lot', 'bike parking', 'car parking', 'main gate', 'campus gate', 'gate', 'bus stop', 'shuttle stop'],
    nearby: ['sports_complex', 'hostel_block', 'admin_block']
  },
  student_center: {
    label: 'Student Center',
    aliases: ['student center', 'student union', 'common room', 'activity center', 'club room', 'placement cell'],
    nearby: ['cafeteria', 'auditorium', 'quad']
  },
  admin_block: {
    label: 'Admin Block',
    aliases: ['admin block', 'administration building', 'office', 'dean office', 'registrar', 'reception', 'lost and found office'],
    nearby: ['parking_lot', 'academic_block_a', 'quad']
  },
  quad: {
    label: 'Central Quad',
    aliases: ['quad', 'central quad', 'lawn', 'campus lawn', 'courtyard', 'fountain area', 'garden'],
    nearby: ['academic_block_a', 'academic_block_b', 'cafeteria', 'student_center', 'auditorium', 'admin_block']
  }
};

/**
 * Category compatibility map for flagging vs permitting cross-category checks.
 */
const RELATED_CATEGORIES = {
  'Electronics': ['Mobile Phone', 'Charger / Cable'],
  'Mobile Phone': ['Electronics', 'Charger / Cable'],
  'Charger / Cable': ['Electronics', 'Mobile Phone'],
  'Wallet / Purse': ['ID Card / Documents', 'Bag / Backpack'],
  'ID Card / Documents': ['Wallet / Purse', 'Books / Stationery'],
  'Bag / Backpack': ['Books / Stationery', 'Clothing']
};

/**
 * Returns configurable agent parameters from environment variables.
 */
function getAgentConfig() {
  const maxDateWindowDays = Math.max(1, parseInt(process.env.MAX_DATE_WINDOW_DAYS || '30', 10) || 30);
  const highThreshold = Math.min(100, Math.max(70, parseInt(process.env.MATCH_HIGH_THRESHOLD || '85', 10) || 85));
  const moderateThreshold = Math.min(highThreshold - 1, Math.max(50, parseInt(process.env.MATCH_MODERATE_THRESHOLD || '65', 10) || 65));

  return {
    weights: {
      itemName: 40,
      colour: 25,
      location: 20,
      dateProximity: 15
    },
    maxDateWindowDays,
    highThreshold,
    moderateThreshold
  };
}

/**
 * Knowledge Base Agent: structured repository interface over MongoDB + domain ontology.
 */
const knowledgeBase = {
  ITEM_SYNONYM_GROUPS,
  RELATED_ITEM_GROUPS,
  COLOUR_FAMILIES,
  SIMILAR_COLOUR_FAMILIES,
  CAMPUS_LOCATIONS,
  RELATED_CATEGORIES,
  getAgentConfig,

  getCategories() {
    return LostItem.ITEM_CATEGORIES;
  },

  async getLostReports(filter = {}) {
    return LostItem.find(filter).sort({ createdAt: -1 });
  },

  async getFoundReports(filter = {}) {
    return FoundItem.find(filter).sort({ createdAt: -1 });
  },

  async getExistingMatches(filter = {}) {
    return Match.find(filter);
  },

  async getMatchPairSet(lostId, foundId) {
    const query = {};
    if (lostId) query.lostItemId = lostId;
    if (foundId) query.foundItemId = foundId;
    const rows = await Match.find(query).select('lostItemId foundItemId verificationStatus');
    const map = new Map();
    for (const r of rows) {
      map.set(`${r.lostItemId.toString()}:${r.foundItemId.toString()}`, r);
    }
    return map;
  },

  async getAgentActivityStats() {
    const [
      totalMatches,
      highMatches,
      moderateMatches,
      verifiedMatches,
      rejectedMatches,
      agentRuns,
      recentDecisions
    ] = await Promise.all([
      Match.countDocuments(),
      Match.countDocuments({ confidenceLevel: 'high' }),
      Match.countDocuments({ confidenceLevel: 'moderate' }),
      Match.countDocuments({ verificationStatus: 'verified' }),
      Match.countDocuments({ verificationStatus: 'rejected' }),
      Activity.find({ action: { $in: ['AGENT_ANALYSIS', 'AGENT_AUTO_ANALYSIS'] } })
        .sort({ timestamp: -1 })
        .limit(50),
      Match.find()
        .populate('lostItemId', 'itemName category colour location dateLost status')
        .populate('foundItemId', 'itemName category colour location dateFound status')
        .sort({ createdAt: -1 })
        .limit(12)
    ]);

    let totalReportsAnalyzed = 0;
    let totalCandidateComparisons = 0;
    for (const run of agentRuns) {
      if (run.metadata) {
        totalReportsAnalyzed += Number(run.metadata.reportsAnalyzed || 0);
        totalCandidateComparisons += Number(run.metadata.comparisonsPerformed || 0);
      }
    }

    return {
      totalReportsAnalyzed,
      totalCandidateComparisons,
      totalPossibleMatches: totalMatches,
      highConfidenceMatches: highMatches,
      moderateConfidenceMatches: moderateMatches,
      verifiedMatches,
      rejectedMatches,
      recentRuns: agentRuns.slice(0, 10),
      recentDecisions
    };
  },

  areCategoriesConsistent(catA, catB) {
    if (!catA || !catB) return false;
    return catA === catB;
  },

  areCategoriesRelated(catA, catB) {
    if (!catA || !catB) return false;
    if (catA === catB) return true;
    const rel = RELATED_CATEGORIES[catA] || [];
    return rel.includes(catB);
  }
};

module.exports = knowledgeBase;
