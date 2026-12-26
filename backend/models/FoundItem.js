/**
 * backend/models/FoundItem.js
 * Stores student found-item reports, including a PRIVATE identifying detail
 * that must NEVER be shown to other students.
 */

'use strict';

const mongoose = require('mongoose');
const LostItem = require('./LostItem');

const ITEM_CATEGORIES = LostItem.ITEM_CATEGORIES;
const ITEM_STATUSES = LostItem.ITEM_STATUSES;

const foundItemSchema = new mongoose.Schema(
  {
    itemName: {
      type: String,
      required: [true, 'Item name is required'],
      trim: true,
      minlength: [2, 'Item name must be at least 2 characters'],
      maxlength: [100, 'Item name cannot exceed 100 characters']
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: ITEM_CATEGORIES,
      trim: true
    },
    colour: {
      type: String,
      trim: true,
      maxlength: [50, 'Colour cannot exceed 50 characters'],
      default: ''
    },
    location: {
      type: String,
      required: [true, 'Found location is required'],
      trim: true,
      maxlength: [120, 'Location cannot exceed 120 characters']
    },
    dateFound: {
      type: Date,
      required: [true, 'Date found is required']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: ''
    },
    // Private identifying detail: ONLY visible to report owner and admins!
    privateDetail: {
      type: String,
      trim: true,
      maxlength: [500, 'Private identifying detail cannot exceed 500 characters'],
      default: '',
      select: false
    },
    contactDetails: {
      type: String,
      trim: true,
      maxlength: [120, 'Contact details cannot exceed 120 characters'],
      default: ''
    },
    imageReference: {
      type: String,
      default: null,
      trim: true
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ITEM_STATUSES,
      default: 'pending',
      index: true
    },
    isSynthetic: {
      type: Boolean,
      default: false
    },
    normalizedMeta: {
      canonicalName: { type: String, default: '' },
      colourGroup: { type: String, default: '' },
      locationPath: { type: String, default: '' },
      graphNode: { type: String, default: 'MAIN_GATE' }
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

foundItemSchema.index({ category: 1, status: 1 });
foundItemSchema.index({ dateFound: -1 });
foundItemSchema.index({ createdAt: -1 });

const FoundItem = mongoose.model('FoundItem', foundItemSchema);
FoundItem.ITEM_CATEGORIES = ITEM_CATEGORIES;
FoundItem.ITEM_STATUSES = ITEM_STATUSES;

module.exports = FoundItem;
