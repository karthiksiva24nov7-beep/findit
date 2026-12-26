const express = require('express');
const itemController = require('../controllers/itemController');
const { protect, verifyCsrf } = require('../middleware/authMiddleware');
const { uploadImage, validateUploadedImage } = require('../middleware/uploadMiddleware');
const { itemValidators, itemUpdateValidators, objectIdParam, paginationQuery } = require('../utils/validators');
const { handleValidation } = require('../middleware/validationMiddleware');

const router = express.Router();

router.use(protect);

// Controlled access to uploaded report images
router.get('/uploads/:filename', itemController.serveUploadedImage);

// Lost items
router.post(
  '/lost',
  verifyCsrf,
  uploadImage.single('image'),
  validateUploadedImage,
  itemValidators('lost'),
  handleValidation,
  itemController.createLostItem
);
router.get('/lost', paginationQuery, handleValidation, itemController.listLostItems);
router.get('/lost/:id', objectIdParam('id'), handleValidation, itemController.getLostItem);
router.put(
  '/lost/:id',
  verifyCsrf,
  objectIdParam('id'),
  uploadImage.single('image'),
  validateUploadedImage,
  itemUpdateValidators('lost'),
  handleValidation,
  itemController.updateLostItem
);
router.delete('/lost/:id', verifyCsrf, objectIdParam('id'), handleValidation, itemController.deleteLostItem);

// Found items
router.post(
  '/found',
  verifyCsrf,
  uploadImage.single('image'),
  validateUploadedImage,
  itemValidators('found'),
  handleValidation,
  itemController.createFoundItem
);
router.get('/found', paginationQuery, handleValidation, itemController.listFoundItems);
router.get('/found/:id', objectIdParam('id'), handleValidation, itemController.getFoundItem);
router.put(
  '/found/:id',
  verifyCsrf,
  objectIdParam('id'),
  uploadImage.single('image'),
  validateUploadedImage,
  itemUpdateValidators('found'),
  handleValidation,
  itemController.updateFoundItem
);
router.delete('/found/:id', verifyCsrf, objectIdParam('id'), handleValidation, itemController.deleteFoundItem);

module.exports = router;
