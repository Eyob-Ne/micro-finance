import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { getBranchScope, requireAssignedBranch } from '../middleware/auth.js';

const USER_SELECT_FIELDS = `
  u.id,
  u.full_name,
  u.email,
  u.role,
  r.display_name AS role_display_name,
  u.branch_id,
  b.branch_name,
  b.branch_code,
  b.status AS branch_status,
  u.is_active,
  u.created_at
`;

const USER_JOINS = `
  FROM users u
  LEFT JOIN branches b ON u.branch_id = b.id
  LEFT JOIN roles r ON u.role = r.name
`;

const fetchUserWithRelations = async (userId) => {
  const res = await query(
    `SELECT ${USER_SELECT_FIELDS} ${USER_JOINS} WHERE u.id = $1;`,
    [userId]
  );
  return res.rows[0] || null;
};

/**
 * List staff users (excludes password hashes)
 * - System Admin: sees all users across all branches (optional ?branch_id= filter, supports 'unassigned')
 * - Branch Manager: strictly sees only non-admin employees in their own assigned branch
 */
export const getUsers = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;

    const { isAdmin, branchId } = getBranchScope(req);
    const search = req.query.search ? req.query.search.trim() : '';
    const roleFilter = req.query.role ? req.query.role.trim() : '';
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE 1=1';
    const params = [];
    let i = 1;

    // Enforce strict branch scoping
    let summaryWhere = 'WHERE 1=1';
    const summaryParams = [];
    if (!isAdmin) {
      whereClause += ` AND u.branch_id = $${i++} AND u.role != 'admin'`;
      params.push(branchId);
      summaryWhere += ` AND u.branch_id = $1 AND u.role != 'admin'`;
      summaryParams.push(branchId);
    } else if (branchId === 'unassigned') {
      whereClause += ` AND u.branch_id IS NULL AND u.role != 'admin'`;
    } else if (branchId) {
      whereClause += ` AND u.branch_id = $${i++}`;
      params.push(branchId);
    }

    if (search) {
      whereClause += ` AND (u.full_name ILIKE $${i} OR u.email ILIKE $${i} OR u.role ILIKE $${i} OR b.branch_name ILIKE $${i})`;
      params.push(`%${search}%`);
      i++;
    }

    if (roleFilter) {
      whereClause += ` AND u.role = $${i++}`;
      params.push(roleFilter);
    }

    if (req.query.is_active !== undefined && req.query.is_active !== '') {
      whereClause += ` AND u.is_active = $${i++}`;
      params.push(req.query.is_active === 'true');
    }

    const summaryPromise = query(
      `SELECT 
         COUNT(*) AS total_all,
         COUNT(*) FILTER (WHERE u.is_active = true) AS active_count,
         COUNT(*) FILTER (WHERE u.is_active = false) AS inactive_count
       FROM users u
       ${summaryWhere};`,
      summaryParams
    );

    if (hasPagination) {
      const countPromise = query(`SELECT COUNT(*) ${USER_JOINS} ${whereClause};`, params);
      const dataParams = [...params, limit, offset];
      const dataPromise = query(
        `SELECT ${USER_SELECT_FIELDS}
         ${USER_JOINS}
         ${whereClause}
         ORDER BY u.created_at DESC
         LIMIT $${i++} OFFSET $${i++};`,
        dataParams
      );

      const [summaryRes, countRes, dataRes] = await Promise.all([summaryPromise, countPromise, dataPromise]);
      const total = parseInt(countRes.rows[0].count, 10);
      const s = summaryRes.rows[0];

      return res.status(200).json({
        count: dataRes.rows.length,
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit) || 1,
        active_count: parseInt(s.active_count, 10),
        inactive_count: parseInt(s.inactive_count, 10),
        users: dataRes.rows,
      });
    }

    const dataPromise = query(
      `SELECT ${USER_SELECT_FIELDS}
       ${USER_JOINS}
       ${whereClause}
       ORDER BY u.created_at DESC;`,
      params
    );
    const [summaryRes, result] = await Promise.all([summaryPromise, dataPromise]);
    const s = summaryRes.rows[0];

    return res.status(200).json({
      count: result.rows.length,
      total: result.rows.length,
      active_count: parseInt(s.active_count, 10),
      inactive_count: parseInt(s.inactive_count, 10),
      users: result.rows,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Create a new staff user with validated role & branch assignment
 * Constraint: Admin only, parameterized queries, password hashed, audit log recorded
 */
export const createUser = async (req, res, next) => {
  try {
    const { full_name, email, password, role, branch_id } = req.body;

    if (!full_name || !email || !password || !role) {
      return res.status(400).json({
        error: 'full_name, email, password, and role are required',
      });
    }

    // Validate role against dynamic roles table
    const normalizedRole = String(role).trim().toLowerCase();
    const roleCheck = await query(
      'SELECT name, display_name, is_active FROM roles WHERE name = $1;',
      [normalizedRole]
    );
    if (roleCheck.rows.length === 0) {
      return res.status(400).json({
        error: `Invalid role '${normalizedRole}'. Role does not exist.`,
      });
    }
    if (!roleCheck.rows[0].is_active) {
      return res.status(400).json({
        error: `Role '${roleCheck.rows[0].display_name}' is currently inactive and cannot be assigned.`,
      });
    }

    // Enforce branch assignment rules:
    // - System Admin has organization-wide access (branch_id = NULL)
    // - Every non-admin employee MUST be assigned to an ACTIVE branch
    let assignedBranchId = null;
    if (normalizedRole !== 'admin') {
      if (!branch_id || !String(branch_id).trim()) {
        return res.status(400).json({
          error: 'A branch assignment is required for all non-admin users.',
        });
      }
      const branchCheck = await query(
        'SELECT id, branch_name, status FROM branches WHERE id = $1;',
        [String(branch_id).trim()]
      );
      if (branchCheck.rows.length === 0) {
        return res.status(400).json({
          error: 'Selected branch does not exist.',
        });
      }
      if (branchCheck.rows[0].status !== 'ACTIVE') {
        return res.status(400).json({
          error: `Branch '${branchCheck.rows[0].branch_name}' is inactive and cannot accept new users.`,
        });
      }
      assignedBranchId = branchCheck.rows[0].id;
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters long',
      });
    }

    // Check if email is already registered
    const existing = await query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
      [email.trim()]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: 'A user with this email address already exists',
      });
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const insertRes = await query(
      `INSERT INTO users (full_name, email, password_hash, role, branch_id, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, true, NOW())
       RETURNING id;`,
      [
        full_name.trim(),
        email.trim().toLowerCase(),
        passwordHash,
        normalizedRole,
        assignedBranchId,
      ]
    );

    const newUser = await fetchUserWithRelations(insertRes.rows[0].id);

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'CREATE_USER',
      'users',
      newUser.id,
      {
        full_name: newUser.full_name,
        email: newUser.email,
        role: newUser.role,
        branch_id: newUser.branch_id,
      },
      clientIp
    );

    return res.status(201).json({
      message: 'Staff user created successfully',
      user: newUser,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid branch ID format.' });
    }
    next(err);
  }
};

/**
 * Update staff user name, role, branch assignment, or active status
 * Constraint: Admin only, parameterized queries, audit log recorded
 */
export const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role, branch_id, is_active, full_name } = req.body;

    const existingRes = await query('SELECT * FROM users WHERE id = $1;', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const existing = existingRes.rows[0];

    let nextRole = existing.role;
    if (role !== undefined && role !== null && role !== '') {
      const normalizedRole = String(role).trim().toLowerCase();
      const roleCheck = await query(
        'SELECT name, display_name, is_active FROM roles WHERE name = $1;',
        [normalizedRole]
      );
      if (roleCheck.rows.length === 0) {
        return res.status(400).json({
          error: `Invalid role '${normalizedRole}'. Role does not exist.`,
        });
      }
      if (!roleCheck.rows[0].is_active && normalizedRole !== existing.role) {
        return res.status(400).json({
          error: `Role '${roleCheck.rows[0].display_name}' is inactive and cannot be assigned.`,
        });
      }
      nextRole = normalizedRole;
    }

    // Determine next branch_id safely
    let nextBranchId = existing.branch_id;
    if (nextRole === 'admin') {
      nextBranchId = null;
    } else if (branch_id !== undefined) {
      if (!branch_id || !String(branch_id).trim()) {
        return res.status(400).json({
          error: 'A branch assignment is required for all non-admin users.',
        });
      }
      const branchCheck = await query(
        'SELECT id, branch_name, status FROM branches WHERE id = $1;',
        [String(branch_id).trim()]
      );
      if (branchCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Selected branch does not exist.' });
      }
      if (branchCheck.rows[0].status !== 'ACTIVE' && branchCheck.rows[0].id !== existing.branch_id) {
        return res.status(400).json({
          error: `Branch '${branchCheck.rows[0].branch_name}' is inactive and cannot accept reassigned users.`,
        });
      }
      nextBranchId = branchCheck.rows[0].id;
    } else if (existing.role === 'admin' && nextRole !== 'admin' && !existing.branch_id) {
      return res.status(400).json({
        error: 'Please select a branch when changing an Admin account to a branch employee role.',
      });
    }

    // Safety check: prevent admin from removing their own admin role or deactivating themselves
    if (req.user.id === id) {
      if (nextRole !== 'admin') {
        return res.status(400).json({
          error: 'Safety restriction: You cannot change your own System Admin role.',
        });
      }
      if (is_active === false) {
        return res.status(400).json({
          error: 'Safety restriction: You cannot deactivate your own administrative account.',
        });
      }
    }

    await query(
      `UPDATE users
       SET role = $1,
           branch_id = $2,
           is_active = COALESCE($3, is_active),
           full_name = COALESCE($4, full_name)
       WHERE id = $5;`,
      [
        nextRole,
        nextBranchId,
        is_active !== undefined ? is_active : null,
        full_name !== undefined && String(full_name).trim() ? String(full_name).trim() : null,
        id,
      ]
    );

    const updatedUser = await fetchUserWithRelations(id);

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'UPDATE_USER',
      'users',
      id,
      {
        role: nextRole,
        branch_id: nextBranchId,
        is_active,
        full_name,
      },
      clientIp
    );

    return res.status(200).json({
      message: 'User updated successfully',
      user: updatedUser,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid ID format.' });
    }
    next(err);
  }
};

/**
 * Soft delete staff user by setting is_active = false
 * Constraint: Admin only, audit log recorded
 */
export const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (req.user.id === id) {
      return res.status(400).json({
        error: 'Safety restriction: You cannot deactivate your own administrative account.',
      });
    }

    const result = await query(
      `UPDATE users SET is_active = false WHERE id = $1 RETURNING id;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const deactivatedUser = await fetchUserWithRelations(id);

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'DELETE_USER',
      'users',
      id,
      { is_active: false },
      clientIp
    );

    return res.status(200).json({
      message: 'User deactivated successfully',
      user: deactivatedUser,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Reactivate a previously deactivated staff user by setting is_active = true
 * Constraint: Admin only, audit log recorded
 */
export const reactivateUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await query(
      `UPDATE users SET is_active = true WHERE id = $1 RETURNING id;`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const reactivatedUser = await fetchUserWithRelations(id);

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'REACTIVATE_USER',
      'users',
      id,
      { is_active: true },
      clientIp
    );

    return res.status(200).json({
      message: 'User reactivated successfully',
      user: reactivatedUser,
    });
  } catch (err) {
    next(err);
  }
};

export default {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  reactivateUser,
};
