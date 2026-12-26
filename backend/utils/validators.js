/**
 * backend/utils/validators.js
 * Strict server-side input validation using express-validator.
 */

'use strict';

const { body, param, query } = require('express-validator');
const mongoose = require('mongoose');
const LostItem = require('../models/LostItem');

const registerValidator = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Full name must be between 2 and 80 characters.'),
  body('username')
    .trim()
    .toLowerCase()
    .isLength({ min: 3, max: 32 })
    .withMessage('Username must be between 3 and 32 characters.')
    .matches(/^[a-z0-9_.-]+$/)
    .withMessage('Username may only contain letters, numbers, underscores, dots, and hyphens.'),
  body('email')
    .trim()
    .toLowerCase()
    .isEmail()
    .withMessage('Please enter a valid email address.')
    .normalizeEmail({ gmail_remove_dots: false }),
  body('password')
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be at least 8 characters long.')
    .matches(/[A-Z]/)
    .withMessage('Password must contain at least one uppercase letter.')
    .matches(/[a-z]/)
    .withMessage('Password must contain at least one lowercase letter.')
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number.'),
  body('confirmPassword')
    .custom((value, { req }) => value === req.body.password)
    .withMessage('Password confirmation does not match.')
];

const loginValidator = [
  body('identifier').optional().trim(),
  body('username').optional().trim(),
  body('email').optional().trim(),
  body('password').notEmpty().withMessage('Password is required.')
];

const profileUpdateValidator = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Full name must be between 2 and 80 characters.'),
  body('username')
    .optional()
    .trim()
    .toLowerCase()
    .isLength({ min: 3, max: 32 })
    .withMessage('Username must be between 3 and 32 characters.')
    .matches(/^[a-z0-9_.-]+$/)
    .withMessage('Username may only contain letters, numbers, underscores, dots, and hyphens.'),
  body('email')
    .optional()
    .trim()
    .toLowerCase()
    .isEmail()
    .withMessage('Please enter a valid email address.')
];

function itemValidators(type) {
  const dateField = type === 'lost' ? 'dateLost' : 'dateFound';
  const dateLabel = type === 'lost' ? 'Date lost' : 'Date found';

  return [
    body('itemName')
      .trim()
      .isLength({ min: 2, max: 100 })
      .withMessage('Item name must be between 2 and 100 characters.'),
    body('category')
      .trim()
      .isIn(LostItem.ITEM_CATEGORIES)
      .withMessage('Please select a valid item category.'),
    // Colour may be blank so Naive Bayes missing-field handling can be demonstrated!
    body('colour')
      .optional({ values: 'falsy' })
      .trim()
      .isLength({ max: 50 })
      .withMessage('Colour cannot exceed 50 characters.'),
    body('location')
      .trim()
      .isLength({ min: 2, max: 120 })
      .withMessage('Location must be between 2 and 120 characters.'),
    body(dateField)
      .notEmpty()
      .withMessage(`${dateLabel} is required.`)
      .isISO8601()
      .withMessage(`Please provide a valid ${dateLabel.toLowerCase()}.`)
      .custom((value) => {
        const d = new Date(value);
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        if (d > tomorrow) {
          throw new Error(`${dateLabel} cannot be in the future.`);
        }
        return true;
      }),
    body('description')
      .optional({ values: 'falsy' })
      .trim()
      .isLength({ max: 1000 })
      .withMessage('Description cannot exceed 1000 characters.'),
    body('privateDetail')
      .optional({ values: 'falsy' })
      .trim()
      .isLength({ max: 500 })
      .withMessage('Private identifying detail cannot exceed 500 characters.'),
    body('contactDetails')
      .optional({ values: 'falsy' })
      .trim()
      .isLength({ max: 120 })
      .withMessage('Contact details cannot exceed 120 characters.')
  ];
}

function itemUpdateValidators(type) {
  const dateField = type === 'lost' ? 'dateLost' : 'dateFound';
  const dateLabel = type === 'lost' ? 'Date lost' : 'Date found';

  return [
    body('itemName').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Item name must be 2–100 characters.'),
    body('category').optional().trim().isIn(LostItem.ITEM_CATEGORIES).withMessage('Invalid item category.'),
    body('colour').optional().trim().isLength({ max: 50 }).withMessage('Colour cannot exceed 50 characters.'),
    body('location').optional().trim().isLength({ min: 2, max: 120 }).withMessage('Location must be 2–120 characters.'),
    body(dateField).optional().isISO8601().withMessage(`Please provide a valid ${dateLabel.toLowerCase()}.`),
    body('description').optional().trim().isLength({ max: 1000 }),
    body('privateDetail').optional().trim().isLength({ max: 500 }),
    body('contactDetails').optional().trim().isLength({ max: 120 }),
    body('status').optional().trim().isIn(LostItem.ITEM_STATUSES).withMessage('Invalid report status.')
  ];
}

const claimValidator = [
  body('message')
    .trim()
    .isLength({ min: 5, max: 600 })
    .withMessage('Claim message must be between 5 and 600 characters.'),
  body('verificationProof')
    .trim()
    .isLength({ min: 3, max: 500 })
    .withMessage('Please provide your private identifying detail as proof (3–500 characters).')
];

const claimDecisionValidator = [
  body('decision')
    .trim()
    .isIn(['approved', 'rejected'])
    .withMessage('Decision must be "approved" or "rejected".'),
  body('notes').optional({ values: 'falsy' }).trim().isLength({ max: 500 })
];

const matchDecisionValidator = [
  body('decision')
    .trim()
    .isIn(['confirmed', 'rejected', 'verified'])
    .withMessage('Decision must be "confirmed" or "rejected".'),
  body('notes').optional({ values: 'falsy' }).trim().isLength({ max: 500 })
];

const handoverValidator = [
  body('recipientName')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Recipient name must be between 2 and 100 characters.'),
  body('deskLocation')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 120 }),
  body('notes').optional({ values: 'falsy' }).trim().isLength({ max: 500 })
];

const objectIdParam = (name = 'id') =>
  param(name)
    .custom((val) => mongoose.Types.ObjectId.isValid(val))
    .withMessage('Invalid record ID.');

const statusUpdateValidator = [
  body('type').optional().trim().isIn(['lost', 'found']).withMessage('Report type must be "lost" or "found".'),
  body('status').trim().isIn(LostItem.ITEM_STATUSES).withMessage('Invalid status value.')
];

const paginationQuery = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt()
];

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  registerValidator,
  loginValidator,
  profileUpdateValidator,
  itemValidators,
  itemUpdateValidators,
  claimValidator,
  claimDecisionValidator,
  matchDecisionValidator,
  handoverValidator,
  objectIdParam,
  statusUpdateValidator,
  paginationQuery,
  escapeRegex
};
