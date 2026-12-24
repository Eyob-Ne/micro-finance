import express from 'express';
import {
  getParReport,
  logRecoveryAction,
  getRecoveryActions,
  getDemandNotice,
  restructureLoan,
} from '../controllers/arrearsController.js';
import { verifyToken, allowRoles } from '../middleware/auth.js';

const router = express.Router();

router.use(verifyToken);

// 1. Get Portfolio at Risk (PAR) Aging Buckets and Delinquent Loans Report
router.get('/par', allowRoles('admin', 'manager', 'loan_officer', 'bcc'), getParReport);

// 2. Recovery Action Logs
router.post('/:loanId/actions', allowRoles('admin', 'manager', 'loan_officer'), logRecoveryAction);
router.get('/:loanId/actions', allowRoles('admin', 'manager', 'loan_officer', 'bcc'), getRecoveryActions);

// 3. Official Demand Notice (Vision Fund letterhead format)
router.get('/:loanId/demand-notice', allowRoles('admin', 'manager', 'loan_officer'), getDemandNotice);

// 4. Restructure Loan (BM / Admin only)
router.post('/:loanId/restructure', allowRoles('admin', 'manager'), restructureLoan);

export default router;
