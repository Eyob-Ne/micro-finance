import express from 'express';
import {
  getDailyTellerSummary,
  submitDailyReconciliation,
  getReconciliations,
  signOffReconciliation,
} from '../controllers/reconciliationController.js';
import { verifyToken, allowRoles } from '../middleware/auth.js';

const router = express.Router();

router.use(verifyToken);

// Teller daily summary & submission
router.get('/summary', allowRoles('admin', 'manager', 'cashier'), getDailyTellerSummary);
router.post('/submit', allowRoles('admin', 'cashier'), submitDailyReconciliation);

// Manager / Admin review and sign-off
router.get('/', allowRoles('admin', 'manager'), getReconciliations);
router.put('/:id/sign-off', allowRoles('admin', 'manager'), signOffReconciliation);

export default router;
