import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { logAudit } from '../utils/audit.js';

/**
 * List all staff users (excludes password hashes)
 * Supports backend search, status/role filtering, and pagination
 * Constraint: Admin only
 */
export const getUsers = async (req, res, next) => {
  try {
    const search = req.query.search ? req.query.search.trim() : '';
    const roleFilter = req.query.role ? req.query.role.trim() : '';
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE 1=1';
    const params = [];
    let i = 1;

    if (search) {
      whereClause += ` AND (full_name ILIKE $${i} OR email ILIKE $${i} OR role ILIKE $${i})`;
      params.push(`%${search}%`);
      i++;
    }

    if (roleFilter) {
      whereClause += ` AND role = $${i++}`;
      params.push(roleFilter);
    }

    if (req.query.is_active !== undefined && req.query.is_active !== '') {
      whereClause += ` AND is_active = $${i++}`;
      params.push(req.query.is_active === 'true');
    }

    const summaryPromise = query(`
      SELECT 
        COUNT(*) AS total_all,
        COUNT(*) FILTER (WHERE is_active = true) AS active_count,
        COUNT(*) FILTER (WHERE is_active = false) AS inactive_count
      FROM users;
    `);

    if (hasPagination) {
      const countPromise = query(`SELECT COUNT(*) FROM users ${whereClause};`, params);
      const dataParams = [...params, limit, offset];
      const dataPromise = query(
        `SELECT id, full_name, email, role, is_active, created_at
         FROM users
         ${whereClause}
         ORDER BY created_at DESC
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
      `SELECT id, full_name, email, role, is_active, created_at 
       FROM users 
       ${whereClause}
       ORDER BY created_at DESC;`,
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
 * Create a new staff user
 * Constraint: Admin only, parameterized queries, password hashed, audit log recorded
 */
export const createUser = async (req, res, next) => {
  try {
    const { full_name, email, password, role } = req.body;

    if (!full_name || !email || !password || !role) {
      return res.status(400).json({
        error: 'full_name, email, password, and role are required',
      });
    }

    const validRoles = ['admin', 'manager', 'loan_officer', 'cashier', 'bcc', 'customer'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({
        error: `Invalid role. Must be one of: ${validRoles.join(', ')}`,
      });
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

    const insertText = `
      INSERT INTO users (full_name, email, password_hash, role, is_active, created_at)
      VALUES ($1, $2, $3, $4, true, NOW())
      RETURNING id, full_name, email, role, is_active, created_at
    `;

    const result = await query(insertText, [
      full_name.trim(),
      email.trim().toLowerCase(),
      passwordHash,
      role,
    ]);

    const newUser = result.rows[0];

    // Record audit log
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'CREATE_USER',
      'users',
      newUser.id,
      { full_name: newUser.full_name, email: newUser.email, role: newUser.role },
      clientIp
    );

    return res.status(201).json({
      message: 'Staff user created successfully',
      user: newUser,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Update staff user role or active status
 * Constraint: Admin only, parameterized queries, audit log recorded
 */
export const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role, is_active, full_name } = req.body;

    if (role) {
      const validRoles = ['admin', 'manager', 'loan_officer', 'cashier', 'bcc', 'customer'];
      if (!validRoles.includes(role)) {
        return res.status(400).json({
          error: `Invalid role. Must be one of: ${validRoles.join(', ')}`,
        });
      }
    }

    const updateText = `
      UPDATE users
      SET role = COALESCE($1, role),
          is_active = COALESCE($2, is_active),
          full_name = COALESCE($3, full_name)
      WHERE id = $4
      RETURNING id, full_name, email, role, is_active, created_at
    `;

    const result = await query(updateText, [
      role !== undefined ? role : null,
      is_active !== undefined ? is_active : null,
      full_name !== undefined ? full_name : null,
      id,
    ]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const updatedUser = result.rows[0];

    // Record audit log
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'UPDATE_USER',
      'users',
      id,
      { role, is_active, full_name },
      clientIp
    );

    return res.status(200).json({
      message: 'User updated successfully',
      user: updatedUser,
    });
  } catch (err) {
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

    // Safety constraint: Prevent admins from deactivating their own account
    if (req.user.id === id) {
      return res.status(400).json({
        error: 'Safety restriction: You cannot deactivate your own administrative account.',
      });
    }

    const deleteText = `
      UPDATE users
      SET is_active = false
      WHERE id = $1
      RETURNING id, full_name, email, role, is_active, created_at
    `;

    const result = await query(deleteText, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const deactivatedUser = result.rows[0];

    // Record audit log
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
      `UPDATE users
       SET is_active = true
       WHERE id = $1
       RETURNING id, full_name, email, role, is_active, created_at`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const reactivatedUser = result.rows[0];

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
