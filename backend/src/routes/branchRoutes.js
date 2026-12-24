import express from 'express';
import {
  getBranches,
  createBranch,
  updateBranch,
  toggleBranchStatus,
} from '../controllers/branchController.js';
import { verifyToken, allowRoles } from '../middleware/auth.js';

const router = express.Router();

router.use(verifyToken);

// All authenticated staff can list branches
router.get('/', allowRoles('admin', 'manager', 'loan_officer', 'cashier', 'bcc'), getBranches);

// Admin-only management
router.post('/', allowRoles('admin'), createBranch);
router.put('/:id', allowRoles('admin'), updateBranch);
router.patch('/:id/toggle-status', allowRoles('admin'), toggleBranchStatus);

export default router;
