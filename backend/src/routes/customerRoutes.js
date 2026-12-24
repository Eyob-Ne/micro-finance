import express from 'express';
import { getCustomerPortalData } from '../controllers/customerController.js';
import { verifyToken, allowRoles } from '../middleware/auth.js';

const router = express.Router();

router.use(verifyToken);

// Customer self-service dashboard
router.get('/portal', allowRoles('customer', 'admin'), getCustomerPortalData);

export default router;
