const LostItem = require('../../models/LostItem');
const FoundItem = require('../../models/FoundItem');
const Match = require('../../models/Match');
const { normalizeText, resolveCanonicalItem, resolveColourGroup, resolveCanonicalLocation } = require('./perceptionAgent');
const kb = require('./knowledgeBase');

/**
 * Rule-based, transparent AI Assistant backed by real MongoDB queries.
 * Applies strict user authorization so normal users never see other users' private contact details
 * or private lost reports. Never invents reports, matches, names, or locations.
 */
async function answerAssistantQuery(message, user) {
  const norm = normalizeText(message);
  const isAdmin = user.role === 'admin';
  const cfg = kb.getAgentConfig();

  const colourGroup = resolveColourGroup(norm);
  const canonicalItem = resolveCanonicalItem(norm);
  const canonicalLocation = resolveCanonicalLocation(norm);

  const fmtDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : 'N/A');

  // Helper: map found item safely (omit other users' contactDetails for regular users)
  const formatFoundSummary = (item) => {
    const isOwner = item.reportedBy && item.reportedBy.toString() === user._id.toString();
    return {
      id: item._id,
      type: 'found',
      itemName: item.itemName,
      category: item.category,
      colour: item.colour,
      location: item.location,
      date: fmtDate(item.dateFound),
      status: item.status,
      ...(isAdmin || isOwner ? { contactDetails: item.contactDetails } : {})
    };
  };

  // Helper: detect intent
  const asksHowItWorks =
    /(how does|explain|algorithm|weight|scoring|threshold|how.*matching|how.*ai.*work|how.*agent)/i.test(norm);
  const asksNextSteps =
    /(what should i do|next step|after finding|how to claim|verify|recover|claim my|procedure)/i.test(norm);
  const asksMatches =
    /(match|matches|possible match|matched|suggestion|did you find a match)/i.test(norm);
  const asksMyReports =
    /(my report|my lost|my found|recent report|reports i submitted|what have i reported)/i.test(norm);
  const asksFoundItems =
    /(are there any found|found.*phone|found.*wallet|found.*bottle|where was my|found item|any found|someone found|did anyone find)/i.test(norm);
  const asksLostHelp =
    /(i lost|lost my|missing my|can t find|cant find|cannot find|help me find|misplaced)/i.test(norm);
  const asksGreeting =
    /^(hi|hello|hey|good morning|good afternoon|good evening|greetings)\b/i.test(norm);

  // 1. Greeting
  if (asksGreeting && norm.split(' ').length <= 4) {
    return {
      intent: 'greeting',
      reply:
        `Hello ${user.name}! I am the FindIt Intelligent Recovery Agent. ` +
        `I query your live campus MongoDB records using transparent, rule-based matching ` +
        `(Item Name 40%, Colour 25%, Location 20%, Date Proximity 15%). ` +
        `You can ask me about your reports, possible matches, found items in the campus database, or next steps after a match.`,
      records: []
    };
  }

  // 2. How the AI matching system works
  if (asksHowItWorks) {
    return {
      intent: 'explain_algorithm',
      reply:
        `FindIt AI uses a transparent, knowledge-based and rule-driven multi-agent pipeline (no paid APIs or black-box neural networks):\n\n` +
        `1. Perception Agent extracts and normalizes item name, category, colour, location, and date.\n` +
        `2. Knowledge Base Agent maintains structured access to MongoDB reports, synonyms, colour families, and nearby campus locations.\n` +
        `3. Search Agent retrieves relevant active opposite-type candidates and flags category mismatches.\n` +
        `4. Matching Agent computes a weighted heuristic score:\n` +
        `   • Item Name similarity: ${cfg.weights.itemName}%\n` +
        `   • Colour similarity: ${cfg.weights.colour}%\n` +
        `   • Location similarity: ${cfg.weights.location}%\n` +
        `   • Date proximity (within ${cfg.maxDateWindowDays} days): ${cfg.weights.dateProximity}%\n` +
        `5. Decision thresholds:\n` +
        `   • ${cfg.highThreshold}–100%: High-confidence possible match\n` +
        `   • ${cfg.moderateThreshold}–${cfg.highThreshold - 1}%: Moderate-confidence possible match\n` +
        `   • Below ${cfg.moderateThreshold}%: Not recommended as a match\n` +
        `6. Reasoning & Recommendation Agents explain matching/non-matching attributes and require human verification before marking any report as resolved.\n\n` +
        `Note: Scores are transparent heuristic scores, not calibrated statistical probabilities.`,
      records: []
    };
  }

  // 3. Next steps after finding a match
  if (asksNextSteps) {
    return {
      intent: 'next_steps',
      reply:
        `After FindIt AI flags a possible match:\n\n` +
        `1. Open "AI Match Results" and review the score breakdown, matching attributes, and any discrepancies.\n` +
        `2. Do NOT assume a high score guarantees ownership—items are never marked recovered automatically.\n` +
        `3. Prepare proof of ownership (unique scratches, serial number, wallet contents, lock-screen proof, or receipt).\n` +
        `4. Coordinate verification through the campus administrator or the authorized handoff process.\n` +
        `5. Once ownership is physically confirmed, use the "Verify Match" action so both reports update to "resolved" in MongoDB.`,
      records: []
    };
  }

  // 4. Show possible matches (authorized strictly to user's own reports, or all for admin)
  if (asksMatches) {
    const query = {};
    let allowedLostIds = null;
    let allowedFoundIds = null;

    if (!isAdmin) {
      const [myLost, myFound] = await Promise.all([
        LostItem.find({ reportedBy: user._id }).select('_id'),
        FoundItem.find({ reportedBy: user._id }).select('_id')
      ]);
      allowedLostIds = myLost.map((d) => d._id);
      allowedFoundIds = myFound.map((d) => d._id);
      query.$or = [
        { lostItemId: { $in: allowedLostIds } },
        { foundItemId: { $in: allowedFoundIds } }
      ];
    }

    const matches = await Match.find(query)
      .populate('lostItemId', 'itemName category colour location dateLost status reportedBy')
      .populate('foundItemId', 'itemName category colour location dateFound status reportedBy')
      .sort({ matchingScore: -1 })
      .limit(8);

    if (matches.length === 0) {
      return {
        intent: 'show_matches',
        reply: isAdmin
          ? 'There are currently no AI-generated possible matches in the database. Try running a full analysis from AI Agent Activity once lost and found reports exist.'
          : 'I checked your reports in MongoDB and found no possible matches yet. Submit a report or click "Run AI Analysis" in AI Match Results when new found items are reported.',
        records: []
      };
    }

    const lines = matches.map((m, idx) => {
      const l = m.lostItemId;
      const f = m.foundItemId;
      return `${idx + 1}. ${l?.itemName || 'Lost item'} ↔ ${f?.itemName || 'Found item'} — Score: ${m.matchingScore}/100 (${m.confidenceLevel}), Verification: ${m.verificationStatus}. Found near: ${f?.location || 'N/A'}.`;
    });

    return {
      intent: 'show_matches',
      reply:
        `I found ${matches.length} possible match${matches.length === 1 ? '' : 'es'} ` +
        `${isAdmin ? 'across the campus database' : 'linked to your reports'}:\n\n${lines.join('\n')}\n\n` +
        `Open "AI Match Results" to inspect the full reasoning breakdown and verify ownership.`,
      records: matches.map((m) => ({
        id: m._id,
        type: 'match',
        itemName: `${m.lostItemId?.itemName || 'Lost'} ↔ ${m.foundItemId?.itemName || 'Found'}`,
        matchingScore: m.matchingScore,
        confidenceLevel: m.confidenceLevel,
        verificationStatus: m.verificationStatus
      }))
    };
  }

  // 5. Show user's recent reports
  if (asksMyReports) {
    const ownerFilter = isAdmin ? {} : { reportedBy: user._id };
    const [lostList, foundList] = await Promise.all([
      LostItem.find(ownerFilter).sort({ createdAt: -1 }).limit(5),
      FoundItem.find(ownerFilter).sort({ createdAt: -1 }).limit(5)
    ]);

    if (lostList.length === 0 && foundList.length === 0) {
      return {
        intent: 'my_reports',
        reply: isAdmin
          ? 'There are no lost or found reports stored in MongoDB yet.'
          : 'You have not submitted any lost or found reports yet. Use "Report Lost Item" or "Report Found Item" in the sidebar to submit one.',
        records: []
      };
    }

    const lines = [];
    if (lostList.length > 0) {
      lines.push(`Lost reports (${lostList.length}):`);
      lostList.forEach((i) =>
        lines.push(`• ${i.itemName} (${i.colour}, ${i.category}) — Last seen: ${i.location} on ${fmtDate(i.dateLost)} [${i.status}]`)
      );
    }
    if (foundList.length > 0) {
      if (lines.length) lines.push('');
      lines.push(`Found reports (${foundList.length}):`);
      foundList.forEach((i) =>
        lines.push(`• ${i.itemName} (${i.colour}, ${i.category}) — Found at: ${i.location} on ${fmtDate(i.dateFound)} [${i.status}]`)
      );
    }

    return {
      intent: 'my_reports',
      reply: `Here are ${isAdmin ? 'the most recent campus' : 'your recent'} reports from MongoDB:\n\n${lines.join('\n')}`,
      records: [
        ...lostList.map((i) => ({ id: i._id, type: 'lost', itemName: i.itemName, colour: i.colour, location: i.location, status: i.status, date: fmtDate(i.dateLost) })),
        ...foundList.map((i) => formatFoundSummary(i))
      ]
    };
  }

  // 6. Search found items / "I lost my black wallet" / "Where was my water bottle found?"
  if (asksFoundItems || asksLostHelp || canonicalItem) {
    const activeFound = await FoundItem.find({
      status: { $in: ['pending', 'matched', 'resolved'] }
    }).sort({ createdAt: -1 }).limit(100);

    const matchedFound = activeFound.filter((item) => {
      const itemCanon = resolveCanonicalItem(item.itemName) || resolveCanonicalItem(item.description);
      const itemColour = resolveColourGroup(item.colour);
      const itemLoc = resolveCanonicalLocation(item.location);
      const text = normalizeText(`${item.itemName} ${item.category} ${item.description} ${item.colour} ${item.location}`);

      let itemHit = false;
      if (canonicalItem) {
        itemHit = itemCanon === canonicalItem || text.includes(canonicalItem.replace(/_/g, ' '));
      } else {
        // Fallback: check meaningful tokens from query against item text
        const tokens = norm.split(' ').filter((w) => w.length >= 4 && !['where', 'found', 'there', 'have', 'been', 'help', 'find', 'lost', 'with', 'near', 'about', 'campus'].includes(w));
        itemHit = tokens.length > 0 && tokens.some((t) => text.includes(t));
      }

      if (!itemHit) return false;
      if (colourGroup && itemColour && itemColour !== colourGroup) return false;
      if (canonicalLocation && itemLoc && itemLoc !== canonicalLocation) {
        const nearby = kb.CAMPUS_LOCATIONS[canonicalLocation]?.nearby || [];
        if (!nearby.includes(itemLoc)) return false;
      }
      return true;
    });

    if (matchedFound.length === 0) {
      const desc = [colourGroup, canonicalItem ? canonicalItem.replace(/_/g, ' ') : null].filter(Boolean).join(' ');
      const locNote = canonicalLocation ? ` near ${kb.CAMPUS_LOCATIONS[canonicalLocation].label}` : '';
      return {
        intent: 'search_found',
        reply:
          `I searched the live MongoDB found-item database${desc ? ` for "${desc}"` : ''}${locNote}, and found no matching found-item reports right now.\n\n` +
          (asksLostHelp
            ? 'Recommended next step: submit a report in "Report Lost Item" with the exact colour, location, date, and unique identifying details so the FindIt agent automatically checks every new found report.'
            : 'Check back later or report your item as lost so you are notified when a possible match appears.'),
        records: []
      };
    }

    const lines = matchedFound.slice(0, 6).map((f, idx) =>
      `${idx + 1}. ${f.itemName} (${f.colour}, ${f.category}) — Found at ${f.location} on ${fmtDate(f.dateFound)} [Status: ${f.status}]`
    );

    const privacyNote = isAdmin
      ? 'As an administrator, you can view reporter contact details inside Found Items.'
      : 'For privacy, other users’ contact details are hidden. Submit a matching lost report or open AI Match Results for verified coordination.';

    return {
      intent: 'search_found',
      reply:
        `I found ${matchedFound.length} matching found-item report${matchedFound.length === 1 ? '' : 's'} in MongoDB:\n\n${lines.join('\n')}\n\n${privacyNote}`,
      records: matchedFound.slice(0, 6).map(formatFoundSummary)
    };
  }

  // 7. Honest limitation response for unsupported/complex queries
  return {
    intent: 'unsupported',
    reply:
      `I am a rule-based, knowledge-driven recovery agent backed directly by MongoDB—I cannot answer general open-ended questions or invent information outside your database.\n\n` +
      `Try asking me:\n` +
      `• "I lost my black wallet. Can you help me find it?"\n` +
      `• "Are there any found mobile phones?"\n` +
      `• "Show possible matches for my reports."\n` +
      `• "Where was my water bottle found?"\n` +
      `• "Show my recent reports."\n` +
      `• "What should I do after finding a possible match?"\n` +
      `• "How does the AI matching system work?"`,
    records: []
  };
}

module.exports = { answerAssistantQuery };
