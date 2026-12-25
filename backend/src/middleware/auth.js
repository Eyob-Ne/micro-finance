import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';

/**
 * Middleware to verify JWT token on protected routes and hydrate live role/branch scope from DB.
 * Constraint: All routes except /api/auth/login must use verifyToken middleware.
 */
export const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Access denied. No token provided or invalid format.',
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback_secret');

    // Hydrate current role, branch_id, and active state from DB by primary key
    // so role/branch changes and deactivations take effect immediately.
    const userRes = await query(
      `SELECT id, full_name, email, role, branch_id, is_active
       FROM users
       WHERE id = $1`,
      [decoded.id]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({
        error: 'Account no longer exists.',
      });
    }

    const dbUser = userRes.rows[0];
    if (!dbUser.is_active) {
      return res.status(403).json({
        error: 'Account is deactivated. Please contact an administrator.',
      });
    }

    req.user = {
      ...decoded,
      id: dbUser.id,
      full_name: dbUser.full_name,
      email: dbUser.email,
      role: dbUser.role,
      branch_id: dbUser.role === 'admin' ? null : dbUser.branch_id,
    };

    next();
  } catch (error) {
    return res.status(401).json({
      error: 'Invalid or expired token.',
    });
  }
};

/**
 * Middleware to restrict route access by role(s).
 * @param  {...string} roles Allowed roles (e.g. 'admin', 'manager', 'loan_officer', 'cashier')
 */
export const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(401).json({
        error: 'Unauthorized: User authentication required.',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: Access requires one of the following roles: [${roles.join(', ')}]. Current role: ${req.user.role}`,
      });
    }

    next();
  };
};

/**
 * Resolve effective branch filter for list/report endpoints.
 * - System Admin: organization-wide unless an explicit query branch_id is provided.
 * - Non-Admin: strictly locked to authenticated req.user.branch_id (ignores client-submitted branch_id).
 */
export const getBranchScope = (req) => {
  const isAdmin = req.user?.role === 'admin';
  if (isAdmin) {
    const requested = req.query?.branch_id ? String(req.query.branch_id).trim() : null;
    return { isAdmin: true, branchId: requested || null };
  }
  return { isAdmin: false, branchId: req.user?.branch_id || null };
};

/**
 * Ensure non-admin user belongs to an assigned branch before accessing branch-scoped endpoints.
 */
export const requireAssignedBranch = (req, res) => {
  if (req.user?.role === 'admin') return true;
  if (!req.user?.branch_id) {
    res.status(403).json({
      error: 'Your account is not assigned to any branch. Please contact the System Admin.',
    });
    return false;
  }
  return true;
};

/**
 * Check whether the authenticated user can access a specific record belonging to recordBranchId.
 * Returns true if allowed; sends HTTP 403 and returns false otherwise.
 */
export const checkRecordBranchAccess = (req, res, recordBranchId, label = 'resource') => {
  if (req.user?.role === 'admin') return true;
  if (!req.user?.branch_id) {
    res.status(403).json({
      error: 'Your account is not assigned to any branch. Please contact the System Admin.',
    });
    return false;
  }
  if (!recordBranchId || recordBranchId !== req.user.branch_id) {
    res.status(403).json({
      error: `Forbidden: You do not have access to this ${label} from another branch.`,
    });
    return false;
  }
  return true;
};

export default {
  verifyToken,
  allowRoles,
  getBranchScope,
  requireAssignedBranch,
  checkRecordBranchAccess,
};
