import express from 'express';
import {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  reactivateUser,
} from '../controllers/userController.js';
import { verifyToken, allowRoles } from '../middleware/auth.js';

const router = express.Router();

// Enforce authentication across all user management routes
router.use(verifyToken);

// Admin views all branches; Branch Manager views only their own branch (read-only)
router.get('/', allowRoles('admin', 'manager'), getUsers);

// Strictly System Admin only for account creation, role/branch assignment, and status changes
router.post('/', allowRoles('admin'), createUser);
router.put('/:id', allowRoles('admin'), updateUser);
router.put('/:id/reactivate', allowRoles('admin'), reactivateUser);
router.delete('/:id', allowRoles('admin'), deleteUser);

export default router;
