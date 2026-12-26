const kb = require('./knowledgeBase');
const { perceiveReport } = require('./perceptionAgent');

/**
 * Search Agent: queries the Knowledge Base for relevant opposite-type candidate reports.
 * Filters out resolved/closed reports and checks category/keyword/attribute relevance.
 */
async function findCandidatesForReport(targetPerceived, options = {}) {
  const { includeResolved = false, limit = 100 } = options;
  const targetType = targetPerceived.type;
  const searchType = targetType === 'lost' ? 'found' : 'lost';

  const statusFilter = includeResolved
    ? {}
    : { status: { $in: ['pending', 'matched'] } };

  // Fetch active pool from the knowledge base
  const allActive =
    searchType === 'found'
      ? await kb.getFoundReports(statusFilter)
      : await kb.getLostReports(statusFilter);

  const candidates = [];
  const skippedCategoryMismatch = [];

  for (const record of allActive) {
    const candidatePerceived = perceiveReport(record, searchType);

    const sameCategory = kb.areCategoriesConsistent(
      targetPerceived.category,
      candidatePerceived.category
    );
    const relatedCategory = kb.areCategoriesRelated(
      targetPerceived.category,
      candidatePerceived.category
    );

    const sameCanonicalName =
      targetPerceived.normalized.canonicalName &&
      candidatePerceived.normalized.canonicalName &&
      targetPerceived.normalized.canonicalName === candidatePerceived.normalized.canonicalName;

    const sharedTokens = targetPerceived.normalized.nameTokens.filter((t) =>
      candidatePerceived.normalized.nameTokens.includes(t)
    );

    const sharedDescTokens = targetPerceived.normalized.allTokens.filter((t) =>
      candidatePerceived.normalized.allTokens.includes(t)
    );

    // Retrieve candidates that are:
    // 1. Same category, OR
    // 2. Related category with matching canonical name or keyword, OR
    // 3. Exact canonical concept match (so category typos by users are caught & explained!)
    if (sameCategory || sameCanonicalName || (relatedCategory && (sharedTokens.length > 0 || sharedDescTokens.length >= 2))) {
      candidates.push({
        record,
        perceived: candidatePerceived,
        sameCategory,
        relatedCategory
      });
    } else {
      skippedCategoryMismatch.push(candidatePerceived.id);
    }
  }

  return {
    searchType,
    totalPoolScanned: allActive.length,
    candidates: candidates.slice(0, limit),
    skippedCount: skippedCategoryMismatch.length
  };
}

/**
 * Performs a keyword-based search for the AI Assistant over real MongoDB records.
 */
async function searchReportsByAttributes({ type = 'both', keyword = '', colour = '', category = '', location = '', limit = 10 }) {
  const regexFilter = (val) => new RegExp(String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const buildQuery = () => {
    const clauses = [];
    if (category) clauses.push({ category });
    if (colour) clauses.push({ colour: regexFilter(colour) });
    if (location) clauses.push({ location: regexFilter(location) });
    if (keyword) {
      const rx = regexFilter(keyword);
      clauses.push({
        $or: [
          { itemName: rx },
          { description: rx },
          { category: rx }
        ]
      });
    }
    return clauses.length > 0 ? { $and: clauses } : {};
  };

  const query = buildQuery();
  const [lost, found] = await Promise.all([
    type === 'found' ? Promise.resolve([]) : kb.getLostReports(query),
    type === 'lost' ? Promise.resolve([]) : kb.getFoundReports(query)
  ]);

  return {
    lost: lost.slice(0, limit),
    found: found.slice(0, limit)
  };
}

module.exports = {
  findCandidatesForReport,
  searchReportsByAttributes
};
