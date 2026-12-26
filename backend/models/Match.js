/**
 * backend/models/Match.js
 * Stores AI-generated match records including the FULL "Why this match?" data:
 * fired forward-chaining rules, Naive Bayes probability, UCS vs A* route, and state-space plan.
 */

'use strict';

const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema(
  {
    lostItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LostItem',
      required: true,
      index: true
    },
    foundItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FoundItem',
      required: true,
      index: true
    },
    // Combined score (60% Naive Bayes + 40% Forward Chaining rule score)
    matchingScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    confidenceLevel: {
      type: String,
      enum: ['high', 'moderate', 'low'],
      required: true,
      index: true
    },
    // Extracted discrete features used by Forward Chaining & Naive Bayes learning
    features: {
      categoryMatch: { type: String, default: 'missing' },
      nameMatch: { type: String, default: 'missing' },
      colourMatch: { type: String, default: 'missing' },
      locationMatch: { type: String, default: 'missing' },
      dateProximity: { type: String, default: 'missing' }
    },
    // Forward Chaining trace
    ruleScore: { type: Number, default: 0 },
    firedRules: { type: [mongoose.Schema.Types.Mixed], default: [] },
    derivedFacts: { type: [String], default: [] },
    // Naive Bayes uncertainty snapshot at match time
    naiveBayesProbability: { type: Number, default: 0 }, // 0..100 %
    skippedFields: { type: [String], default: [] },
    // Campus Route Search comparison (UCS vs A*)
    routeComparison: { type: mongoose.Schema.Types.Mixed, default: null },
    // State-Space Plan snapshot
    plan: { type: mongoose.Schema.Types.Mixed, default: null },
    summary: { type: String, default: '' },
    // Admin decision & handover lifecycle
    verificationStatus: {
      type: String,
      enum: ['pending', 'confirmed', 'rejected', 'handed_over'],
      default: 'pending',
      index: true
    },
    // Ensures we only feed each match decision into Naive Bayes counts once
    learningApplied: {
      type: Boolean,
      default: false
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    verificationNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
    },
    handover: {
      recorded: { type: Boolean, default: false },
      recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      recordedAt: { type: Date, default: null },
      recipientName: { type: String, trim: true, maxlength: 100, default: '' },
      deskLocation: { type: String, trim: true, maxlength: 120, default: 'Collection Desk (Student Center)' },
      notes: { type: String, trim: true, maxlength: 500, default: '' }
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

matchSchema.index({ lostItemId: 1, foundItemId: 1 }, { unique: true });
matchSchema.index({ matchingScore: -1 });
matchSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Match', matchSchema);
