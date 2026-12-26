/**
 * backend/models/ModelState.js
 * Persists the learned Naive Bayes frequency counts & accuracy history in MongoDB
 * so online learning from Admin Confirm/Reject decisions survives server restarts.
 */

'use strict';

const mongoose = require('mongoose');

const modelStateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'naive_bayes_primary'
    },
    dataLabel: {
      type: String,
      default: 'SYNTHETIC'
    },
    // Serialized Naive Bayes counts object from ai/naiveBayes.js
    modelData: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    // Snapshot of accuracy on the held-out synthetic test set BEFORE any admin feedback
    baselineMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    // Latest accuracy on the held-out synthetic test set AFTER admin Confirm/Reject updates
    currentMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    feedbackHistory: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('ModelState', modelStateSchema);
