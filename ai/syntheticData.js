/**
 * ai/syntheticData.js
 * CLEARLY LABELED SYNTHETIC DATA for Naive Bayes Training & Held-Out Testing.
 *
 * Notice:
 * - Every example below is SYNTHETIC (hand-crafted for this college AI project).
 * - SYNTHETIC_TRAINING_SET (28 items) trains the initial Naive Bayes counts.
 * - SYNTHETIC_TEST_SET (32 items) is strictly SEPARATE (never used in initial training).
 *   Items T21-T32 are harder borderline cases (similar items, missing fields, conflicting
 *   clues) labeled by WHAT A HUMAN DESK OFFICER WOULD DECIDE — NOT by model predictions.
 */

'use strict';

// 28 synthetic training examples (balanced 14 match / 14 no_match)
const SYNTHETIC_TRAINING_SET = [
  // Positive match examples (label: true)
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'exact', dateProximity: 'same_day' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'synonym', locationMatch: 'same_building', dateProximity: 'within_3_days' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'exact', locationMatch: 'same_building', dateProximity: 'same_day' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'synonym', locationMatch: 'same_zone', dateProximity: 'within_3_days' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'partial', colourMatch: 'exact', locationMatch: 'same_building', dateProximity: 'same_day' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'missing', locationMatch: 'exact', dateProximity: 'within_3_days' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'missing', dateProximity: 'same_day' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'exact', locationMatch: 'exact', dateProximity: 'within_7_days' }, label: true },
  { features: { categoryMatch: 'related', nameMatch: 'synonym', colourMatch: 'exact', locationMatch: 'same_building', dateProximity: 'within_3_days' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'similar', locationMatch: 'same_building', dateProximity: 'same_day' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'partial', colourMatch: 'synonym', locationMatch: 'exact', dateProximity: 'within_3_days' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'synonym', locationMatch: 'same_zone', dateProximity: 'within_7_days' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'similar', locationMatch: 'exact', dateProximity: 'within_3_days' }, label: true },
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'same_zone', dateProximity: 'within_3_days' }, label: true },

  // Negative non-match examples (label: false)
  { features: { categoryMatch: 'different', nameMatch: 'different', colourMatch: 'different', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },
  { features: { categoryMatch: 'different', nameMatch: 'different', colourMatch: 'exact', locationMatch: 'same_building', dateProximity: 'same_day' }, label: false },
  { features: { categoryMatch: 'exact', nameMatch: 'different', colourMatch: 'different', locationMatch: 'different', dateProximity: 'within_30_days' }, label: false },
  { features: { categoryMatch: 'exact', nameMatch: 'partial', colourMatch: 'different', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },
  { features: { categoryMatch: 'different', nameMatch: 'different', colourMatch: 'synonym', locationMatch: 'different', dateProximity: 'within_7_days' }, label: false },
  { features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'different', locationMatch: 'different', dateProximity: 'invalid_order' }, label: false },
  { features: { categoryMatch: 'related', nameMatch: 'different', colourMatch: 'different', locationMatch: 'same_zone', dateProximity: 'within_30_days' }, label: false },
  { features: { categoryMatch: 'exact', nameMatch: 'partial', colourMatch: 'different', locationMatch: 'different', dateProximity: 'invalid_order' }, label: false },
  { features: { categoryMatch: 'different', nameMatch: 'partial', colourMatch: 'different', locationMatch: 'different', dateProximity: 'within_7_days' }, label: false },
  { features: { categoryMatch: 'exact', nameMatch: 'different', colourMatch: 'similar', locationMatch: 'different', dateProximity: 'within_30_days' }, label: false },
  { features: { categoryMatch: 'different', nameMatch: 'different', colourMatch: 'different', locationMatch: 'same_zone', dateProximity: 'within_3_days' }, label: false },
  { features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'different', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },
  { features: { categoryMatch: 'related', nameMatch: 'different', colourMatch: 'exact', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },
  { features: { categoryMatch: 'exact', nameMatch: 'different', colourMatch: 'different', locationMatch: 'same_building', dateProximity: 'invalid_order' }, label: false }
];

// 32 SEPARATE held-out synthetic test examples (T1-T20 core + T21-T32 harder human-labeled cases)
const SYNTHETIC_TEST_SET = [
  // Core cases (T1-T20)
  { id: 'T1', note: 'Exact wallet match same day', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'same_building', dateProximity: 'same_day' }, label: true },
  { id: 'T2', note: 'Synonym bottle + navy vs blue', features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'synonym', locationMatch: 'exact', dateProximity: 'within_3_days' }, label: true },
  { id: 'T3', note: 'Missing colour but exact name & building', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'missing', locationMatch: 'same_building', dateProximity: 'same_day' }, label: true },
  { id: 'T4', note: 'Missing location & date, exact name/colour/category', features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'exact', locationMatch: 'missing', dateProximity: 'missing' }, label: true },
  { id: 'T5', note: 'Related category charger/electronics same day', features: { categoryMatch: 'related', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'same_building', dateProximity: 'same_day' }, label: true },
  { id: 'T6', note: 'Partial name, exact colour, same zone', features: { categoryMatch: 'exact', nameMatch: 'partial', colourMatch: 'exact', locationMatch: 'same_zone', dateProximity: 'within_3_days' }, label: true },
  { id: 'T7', note: 'Borderline: moved across campus (different zone), still same item', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'different', dateProximity: 'within_3_days' }, label: true },
  { id: 'T8', note: 'Borderline: found 2 weeks later, exact item & colour', features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'synonym', locationMatch: 'same_building', dateProximity: 'within_30_days' }, label: true },
  { id: 'T9', note: 'Borderline: missing category & date, strong name/colour/loc', features: { categoryMatch: 'missing', nameMatch: 'exact', colourMatch: 'synonym', locationMatch: 'same_building', dateProximity: 'missing' }, label: true },
  { id: 'T10', note: 'Borderline: similar colour lighting, exact item & building', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'similar', locationMatch: 'exact', dateProximity: 'within_7_days' }, label: true },

  { id: 'T11', note: 'Unrelated item completely', features: { categoryMatch: 'different', nameMatch: 'different', colourMatch: 'different', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },
  { id: 'T12', note: 'Same colour & place but different item', features: { categoryMatch: 'different', nameMatch: 'different', colourMatch: 'exact', locationMatch: 'exact', dateProximity: 'same_day' }, label: false },
  { id: 'T13', note: 'Same category, wrong name & colour, impossible date', features: { categoryMatch: 'exact', nameMatch: 'different', colourMatch: 'different', locationMatch: 'same_building', dateProximity: 'invalid_order' }, label: false },
  { id: 'T14', note: 'Missing colour & loc, different category/name', features: { categoryMatch: 'different', nameMatch: 'different', colourMatch: 'missing', locationMatch: 'missing', dateProximity: 'within_30_days' }, label: false },
  { id: 'T15', note: 'Wrong item found 2 months later', features: { categoryMatch: 'exact', nameMatch: 'different', colourMatch: 'similar', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },
  { id: 'T16', note: 'Related category but different item & colour', features: { categoryMatch: 'related', nameMatch: 'different', colourMatch: 'different', locationMatch: 'different', dateProximity: 'within_7_days' }, label: false },
  { id: 'T17', note: 'Tricky negative: exact name but wrong colour, diff zone, invalid date', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'different', locationMatch: 'different', dateProximity: 'invalid_order' }, label: false },
  { id: 'T18', note: 'Tricky negative: partial name, same building, different colour, outside window', features: { categoryMatch: 'exact', nameMatch: 'partial', colourMatch: 'different', locationMatch: 'same_building', dateProximity: 'outside_window' }, label: false },
  { id: 'T19', note: 'Tricky negative: synonym name but wrong category & colour & old date', features: { categoryMatch: 'different', nameMatch: 'synonym', colourMatch: 'different', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },
  { id: 'T20', note: 'Borderline negative: same category & colour only, different name/place/old', features: { categoryMatch: 'exact', nameMatch: 'different', colourMatch: 'exact', locationMatch: 'different', dateProximity: 'outside_window' }, label: false },

  // Harder human-labeled edge cases (T21-T32): similar items, missing fields, conflicting clues
  { id: 'T21', note: 'Similar item trap: same category/colour/building/day but DIFFERENT item (e.g. blue diary vs blue textbook)', features: { categoryMatch: 'exact', nameMatch: 'different', colourMatch: 'exact', locationMatch: 'same_building', dateProximity: 'same_day' }, label: false },
  { id: 'T22', note: 'Delayed turn-in: exact item/colour/building found 2 weeks later in lost box', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'exact', dateProximity: 'within_30_days' }, label: true },
  { id: 'T23', note: 'Sparse report: missing category & location, exact name/colour within 3 days', features: { categoryMatch: 'missing', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'missing', dateProximity: 'within_3_days' }, label: true },
  { id: 'T24', note: 'Conflicting colour (poor lighting/misremembered), exact item, same building & same day', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'different', locationMatch: 'same_building', dateProximity: 'same_day' }, label: true },
  { id: 'T25', note: 'Moved item (different building/zone), exact name & colour synonym on same day', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'synonym', locationMatch: 'different', dateProximity: 'same_day' }, label: true },
  { id: 'T26', note: 'Too vague: partial name, similar colour, same zone, 5 days apart (human rejects as coincidence)', features: { categoryMatch: 'exact', nameMatch: 'partial', colourMatch: 'similar', locationMatch: 'same_zone', dateProximity: 'within_7_days' }, label: false },
  { id: 'T27', note: 'Too sparse: missing colour & date, exact name/category but different building', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'missing', locationMatch: 'different', dateProximity: 'missing' }, label: false },
  { id: 'T28', note: 'Almost empty report: only category & name match; colour/location/date all missing', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'missing', locationMatch: 'missing', dateProximity: 'missing' }, label: false },
  { id: 'T29', note: 'Accessory confusion: laptop vs laptop charger (same colour, exact spot, same day)', features: { categoryMatch: 'related', nameMatch: 'partial', colourMatch: 'exact', locationMatch: 'exact', dateProximity: 'same_day' }, label: false },
  { id: 'T30', note: 'Date-entry typo (found before lost date), yet all physical attributes & spot match exactly', features: { categoryMatch: 'exact', nameMatch: 'exact', colourMatch: 'exact', locationMatch: 'exact', dateProximity: 'invalid_order' }, label: true },
  { id: 'T31', note: 'Conflicting colour & weeks apart, only synonym name & same zone match', features: { categoryMatch: 'exact', nameMatch: 'synonym', colourMatch: 'different', locationMatch: 'same_zone', dateProximity: 'within_30_days' }, label: false },
  { id: 'T32', note: 'Minimal report: missing category & colour, partial name at exact desk on same day (e.g. "Charger" vs "USB-C Charger")', features: { categoryMatch: 'missing', nameMatch: 'partial', colourMatch: 'missing', locationMatch: 'exact', dateProximity: 'same_day' }, label: true }
];

module.exports = {
  DATA_LABEL: 'SYNTHETIC (created for academic AI demonstration, not real campus data)',
  SYNTHETIC_TRAINING_SET,
  SYNTHETIC_TEST_SET
};
