/**
 * backend/models/Claim.js
 * Stores student claims submitted against suggested matches.
 * Admins verify claim answers against the hidden privateDetail before approving handover.
 */

'use strict';

const mongoose = require('mongoose');

const claimSchema = new mongoose.Schema(
  {
    matchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      required: true,
      index: true
    },
    lostItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LostItem',
      required: true
    },
    foundItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FoundItem',
      required: true
    },
    claimantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    message: {
      type: String,
      required: [true, 'Claim explanation is required'],
      trim: true,
      minlength: [5, 'Claim message must be at least 5 characters'],
      maxlength: [600, 'Claim message cannot exceed 600 characters']
    },
    // Student's proof describing the private identifying detail (never shared with other students)
    verificationProof: {
      type: String,
      required: [true, 'Verification proof is required'],
      trim: true,
      minlength: [3, 'Please provide a brief proof of ownership'],
      maxlength: [500, 'Verification proof cannot exceed 500 characters'],
      select: false
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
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

claimSchema.index({ matchId: 1, claimantId: 1 }, { unique: true });

module.exports = mongoose.model('Claim', claimSchema);
