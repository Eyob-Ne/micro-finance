import express from 'express';
import {
  createLoanProduct,
  getLoanProducts,
  applyForLoan,
  bccReviewLoan,
  bmReviewLoan,
  approveLoan,
  rejectLoan,
  disburseLoan,
  getLoans,
  getLoanById,
  updateLoanProduct,
  deleteLoanProduct,
} from '../controllers/loanController.js';
import { verifyToken, allowRoles } from '../middleware/auth.js';

const router = express.Router();

// All loan routes require a valid authenticated session
router.use(verifyToken);

// Loan Products
router.post('/products', allowRoles('admin'), createLoanProduct);
router.get('/products', getLoanProducts);
router.put('/products/:id', allowRoles('admin'), updateLoanProduct);
router.delete('/products/:id', allowRoles('admin'), deleteLoanProduct);

// Loan Lifecycle
router.post('/apply', allowRoles('admin', 'manager', 'loan_officer'), applyForLoan);

// Multi-Level Approval Routes
router.put('/:id/bcc-review', allowRoles('admin', 'manager', 'bcc'), bccReviewLoan);
router.put('/:id/bm-review', allowRoles('admin', 'manager'), bmReviewLoan);

// Legacy approval/rejection endpoints (backward compatibility)
router.put('/:id/approve', allowRoles('admin', 'manager', 'bcc'), approveLoan);
router.put('/:id/reject', allowRoles('admin', 'manager', 'bcc'), rejectLoan);

// Disbursement
router.put('/:id/disburse', allowRoles('admin', 'cashier'), disburseLoan);

// Queries
router.get('/', getLoans);
router.get('/:id', getLoanById);

export default router;
