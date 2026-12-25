import express from 'express';
import {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
} from '../controllers/roleController.js';
import { verifyToken, allowRoles } from '../middleware/auth.js';

const router = express.Router();

// Strictly System Admin only for all role definitions
router.use(verifyToken, allowRoles('admin'));

router.get('/', getRoles);
router.post('/', createRole);
router.put('/:id', updateRole);
router.delete('/:id', deleteRole);

export default router;
