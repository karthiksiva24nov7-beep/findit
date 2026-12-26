/**
 * backend/utils/seedData.js
 * Creates:
 *  1. Demo ADMIN account from .env (ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_USERNAME, ADMIN_NAME).
 *     Public admin registration is NEVER allowed.
 *  2. Demo student accounts (labeled synthetic).
 *  3. 24 SYNTHETIC sample items (12 lost + 12 found), including privateDetail examples
 *     and one item with a blank colour so Naive Bayes missing-field handling is visible!
 *  4. Initial Naive Bayes counts trained on the separate SYNTHETIC training set.
 *  5. Runs the real /ai matchEngine over all active items to populate suggested matches.
 *
 * Safe to re-run: skips records that already exist.
 */

'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const LostItem = require('../models/LostItem');
const FoundItem = require('../models/FoundItem');
const { ensureModelState } = require('../services/modelService');
const { buildNormalizedMeta, matchAllReports } = require('../services/matchingService');

function daysAgo(n) {
  const d = new Date();
  d.setHours(10, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}

async function seedDatabase() {
  try {
    await connectDB();

    // 1. Seed Demo Admin ONLY from .env (never hardcoded!)
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || '';
    const adminUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const adminName = (process.env.ADMIN_NAME || 'FindIt Administrator').trim();

    if (adminEmail && adminPassword && !adminPassword.includes('replace_with') && adminPassword.length >= 8) {
      const existingAdmin = await User.findOne({ $or: [{ username: adminUsername }, { email: adminEmail }] });
      if (!existingAdmin) {
        const hash = await bcrypt.hash(adminPassword, 12);
        await User.create({
          name: adminName,
          username: adminUsername,
          email: adminEmail,
          passwordHash: hash,
          role: 'admin'
        });
        console.log(`[SEED] Created admin account from .env: ${adminUsername} (${adminEmail})`);
      } else {
        console.log(`[SEED] Skipped existing admin account: ${existingAdmin.username}`);
      }
    } else {
      console.warn('[SEED] Skipped admin creation: set ADMIN_EMAIL and a strong ADMIN_PASSWORD (8+ chars) in backend/.env.');
    }

    // 2. Seed synthetic student accounts
    const studentPassword = process.env.SEED_USER_PASSWORD || 'Student@1234';
    const studentHash = await bcrypt.hash(studentPassword, 12);

    const demoStudents = [
      { name: 'Aarav Sharma (Synthetic)', username: 'aarav', email: 'aarav@campus.edu' },
      { name: 'Priya Nair (Synthetic)', username: 'priya', email: 'priya@campus.edu' },
      { name: 'Rohan Verma (Synthetic)', username: 'rohan', email: 'rohan@campus.edu' },
      { name: 'Meera Iyer (Synthetic)', username: 'meera', email: 'meera@campus.edu' }
    ];

    const userMap = new Map();
    for (const s of demoStudents) {
      let user = await User.findOne({ $or: [{ username: s.username }, { email: s.email }] });
      if (!user) {
        user = await User.create({
          name: s.name,
          username: s.username,
          email: s.email,
          passwordHash: studentHash,
          role: 'user'
        });
        console.log(`[SEED] Created synthetic student: ${user.username}`);
      } else {
        console.log(`[SEED] Skipped existing student: ${user.username}`);
      }
      userMap.set(s.username, user);
    }

    // 3. 12 SYNTHETIC Lost Items + 12 SYNTHETIC Found Items = 24 sample items
    const lostItems = [
      { itemName: 'Black Wallet', category: 'Wallet / Purse', colour: 'Black', location: 'Central Library', dateLost: daysAgo(2), description: 'Bi-fold leather wallet left near study table.', privateDetail: 'Contains blue metro card ending 4821 and brass zipper coin pouch.', owner: 'aarav' },
      { itemName: 'Blue Water Bottle', category: 'Bottle / Flask', colour: 'Blue', location: 'Academic Block A', dateLost: daysAgo(3), description: 'Insulated steel flask.', privateDetail: 'Small yellow robot sticker near bottom edge.', owner: 'priya' },
      { itemName: 'College ID Card', category: 'ID Card / Documents', colour: 'White', location: 'Cafeteria', dateLost: daysAgo(4), description: 'Student identity card on lanyard.', privateDetail: 'Roll number ending 042, CSE batch.', owner: 'rohan' },
      { itemName: 'Wireless Earbuds', category: 'Electronics', colour: 'White', location: 'Computer Lab', dateLost: daysAgo(1), description: 'Charging case with earbuds inside.', privateDetail: 'Tiny scratch shaped like an X behind hinge.', owner: 'meera' },
      { itemName: 'Laptop Charger', category: 'Charger / Cable', colour: 'Black', location: 'Reading Room', dateLost: daysAgo(5), description: '65W USB-C power adapter.', privateDetail: 'Red velcro strap tied near the plug.', owner: 'aarav' },
      { itemName: 'Backpack', category: 'Bag / Backpack', colour: 'Grey', location: 'Sports Complex', dateLost: daysAgo(3), description: 'Campus daypack with two zips.', privateDetail: 'Green parrot keychain inside front pocket.', owner: 'rohan' },
      { itemName: 'Smartphone', category: 'Mobile Phone', colour: 'Black', location: 'Auditorium', dateLost: daysAgo(2), description: 'Phone inside slim case.', privateDetail: 'Lock screen wallpaper shows a snow mountain.', owner: 'priya' },
      { itemName: 'Room Keys', category: 'Keys', colour: 'Silver', location: 'Hostel Area', dateLost: daysAgo(4), description: 'Set of two keys on ring.', privateDetail: 'Blue plastic tag labeled H-207.', owner: 'meera' },
      { itemName: 'Scientific Calculator', category: 'Electronics', colour: 'Grey', location: 'Academic Block B', dateLost: daysAgo(6), description: 'Casio calculator used in exams.', privateDetail: 'Initials AS scratched faintly on back cover.', owner: 'aarav' },
      { itemName: 'Spectacles', category: 'Accessories / Jewelry', colour: 'Brown', location: 'Admin Block', dateLost: daysAgo(2), description: 'Prescription glasses in hard case.', privateDetail: 'Checkered cloth with initials PN inside case.', owner: 'priya' },
      { itemName: 'Denim Jacket', category: 'Clothing', colour: '', location: 'Main Gate', dateLost: daysAgo(5), description: 'Medium jacket (colour intentionally omitted to test missing-field Naive Bayes).', privateDetail: 'Button missing on left cuff.', owner: 'rohan' },
      { itemName: 'Algorithms Textbook', category: 'Books / Stationery', colour: 'Green', location: 'Central Library', dateLost: daysAgo(7), description: 'Hardcover textbook with bookmarks.', privateDetail: 'Name written in pencil on page 19.', owner: 'meera' }
    ];

    const foundItems = [
      { itemName: 'Leather Billfold', category: 'Wallet / Purse', colour: 'Matte Black', location: 'Reading Room', dateFound: daysAgo(2), description: 'Dark wallet turned in from second floor desk.', privateDetail: 'Metro card and zipper pouch verified by desk staff.', owner: 'priya' },
      { itemName: 'Water Flask', category: 'Bottle / Flask', colour: 'Navy Blue', location: 'Main Block', dateFound: daysAgo(2), description: 'Metal insulated bottle found under bench.', privateDetail: 'Has cartoon sticker near the base.', owner: 'rohan' },
      { itemName: 'Student ID Card', category: 'ID Card / Documents', colour: 'White', location: 'Canteen', dateFound: daysAgo(3), description: 'Identity badge with blue lanyard.', privateDetail: 'CSE roll ending 042.', owner: 'meera' },
      { itemName: 'AirPods', category: 'Electronics', colour: 'White', location: 'CSE Lab', dateFound: daysAgo(1), description: 'White wireless earphones near workstation 14.', privateDetail: 'Visible X-shaped scratch on back hinge.', owner: 'aarav' },
      { itemName: 'Power Adapter', category: 'Charger / Cable', colour: 'Black', location: 'Central Library', dateFound: daysAgo(4), description: 'USB-C laptop brick near power socket.', privateDetail: 'Wrapped with a red velcro cable tie.', owner: 'meera' },
      { itemName: 'Rucksack', category: 'Bag / Backpack', colour: 'Slate Grey', location: 'Sports Complex', dateFound: daysAgo(2), description: 'Two-pocket grey bag left near court bench.', privateDetail: 'Contains green keychain charm in front pocket.', owner: 'aarav' },
      { itemName: 'Mobile Phone', category: 'Mobile Phone', colour: 'Charcoal', location: 'Seminar Hall', dateFound: daysAgo(2), description: 'Smartphone found on front-row chair.', privateDetail: 'Mountain lock screen photo.', owner: 'rohan' },
      { itemName: 'Hostel Keychain', category: 'Keys', colour: 'Metallic', location: 'Hostel Lobby', dateFound: daysAgo(3), description: 'Two silver keys with plastic tag.', privateDetail: 'Tag reads H-207.', owner: 'priya' },
      { itemName: 'Black Wallet', category: 'Wallet / Purse', colour: 'Black', location: 'Academic Block A', dateFound: daysAgo(2), description: 'Second similar black wallet (demonstrates CSP all-different matching).', privateDetail: 'Empty cardholder with gym stamp.', owner: 'meera' },
      { itemName: 'Eyeglasses', category: 'Accessories / Jewelry', colour: 'Dark Brown', location: 'Admin Block', dateFound: daysAgo(1), description: 'Hard case with reading glasses.', privateDetail: 'Checkered cleaning cloth inside.', owner: 'aarav' },
      { itemName: 'Spiral Notebook', category: 'Books / Stationery', colour: 'Yellow', location: 'Cafeteria', dateFound: daysAgo(3), description: 'Math notes notebook (unmatched sample).', privateDetail: 'Doodle of a rocket on back page.', owner: 'priya' },
      { itemName: 'Green Umbrella', category: 'Other', colour: 'Forest Green', location: 'Parking Lot', dateFound: daysAgo(2), description: 'Folding umbrella near cycle stand (unmatched sample).', privateDetail: 'Wooden curved handle tip.', owner: 'rohan' }
    ];

    let createdLost = 0;
    for (const item of lostItems) {
      const owner = userMap.get(item.owner);
      const exists = await LostItem.findOne({ itemName: item.itemName, location: item.location, reportedBy: owner._id });
      if (exists) continue;
      await LostItem.create({
        itemName: item.itemName,
        category: item.category,
        colour: item.colour,
        location: item.location,
        dateLost: item.dateLost,
        description: item.description,
        privateDetail: item.privateDetail,
        contactDetails: owner.email,
        reportedBy: owner._id,
        status: 'pending',
        isSynthetic: true,
        normalizedMeta: buildNormalizedMeta(item)
      });
      createdLost++;
    }

    let createdFound = 0;
    for (const item of foundItems) {
      const owner = userMap.get(item.owner);
      const exists = await FoundItem.findOne({ itemName: item.itemName, location: item.location, reportedBy: owner._id });
      if (exists) continue;
      await FoundItem.create({
        itemName: item.itemName,
        category: item.category,
        colour: item.colour,
        location: item.location,
        dateFound: item.dateFound,
        description: item.description,
        privateDetail: item.privateDetail,
        contactDetails: owner.email,
        reportedBy: owner._id,
        status: 'pending',
        isSynthetic: true,
        normalizedMeta: buildNormalizedMeta(item)
      });
      createdFound++;
    }

    // 4. Ensure Naive Bayes model state is seeded from SYNTHETIC training set
    const modelState = await ensureModelState();

    // 5. Run real /ai match engine across all items
    const scan = await matchAllReports(null);

    console.log('====================================================');
    console.log('  FindIt AI Synthetic Seed Complete                 ');
    console.log('====================================================');
    console.log(`  Lost items added    : ${createdLost} (SYNTHETIC)`);
    console.log(`  Found items added   : ${createdFound} (SYNTHETIC)`);
    console.log(`  Matches created     : ${scan.newMatches}`);
    console.log(`  CSP pairs assigned  : ${scan.csp.assignedCount} (score ${scan.csp.totalScore})`);
    console.log(`  NB baseline accuracy: ${modelState.baselineMetrics.accuracy}% (synthetic test set)`);
    console.log(`  Demo students       : aarav, priya, rohan, meera`);
    console.log(`  Student password    : ${studentPassword}`);
    console.log('====================================================');
  } catch (err) {
    console.error('[SEED ERROR]', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}

seedDatabase();
