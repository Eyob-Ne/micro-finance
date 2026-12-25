import { query } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { getCache, setCache, invalidateCache } from '../utils/cache.js';

const ROLE_KEY_REGEX = /^[a-z][a-z0-9_]{1,48}$/;

/**
 * 1. List all roles with assigned user counts
 * Admin only
 */
export const getRoles = async (req, res, next) => {
  try {
    const includeInactive = req.query.include_inactive !== 'false';
    const cacheKey = `roles:${includeInactive ? 'all' : 'active'}`;
    const cached = getCache(cacheKey);
    if (cached) {
      return res.status(200).json(cached);
    }

    const where = includeInactive ? '' : 'WHERE r.is_active = true';
    const result = await query(`
      SELECT 
        r.*,
        COUNT(u.id) AS users_count,
        COUNT(u.id) FILTER (WHERE u.is_active = true) AS active_users_count
      FROM roles r
      LEFT JOIN users u ON u.role = r.name
      ${where}
      GROUP BY r.id
      ORDER BY r.is_system DESC, r.display_name ASC;
    `);

    const payload = {
      count: result.rows.length,
      roles: result.rows.map((r) => ({
        ...r,
        users_count: parseInt(r.users_count || 0, 10),
        active_users_count: parseInt(r.active_users_count || 0, 10),
      })),
    };
    setCache(cacheKey, payload, 60_000);

    return res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
};

/**
 * 2. Create a new system role definition
 * Admin only
 */
export const createRole = async (req, res, next) => {
  try {
    const { name, display_name, description } = req.body;

    const cleanName = String(name || '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');

    if (!cleanName || !display_name || !display_name.trim()) {
      return res.status(400).json({
        error: 'Role key (name) and display_name are required.',
      });
    }

    if (!ROLE_KEY_REGEX.test(cleanName)) {
      return res.status(400).json({
        error: 'Role key must start with a letter and contain only lowercase letters, numbers, and underscores.',
      });
    }

    const existing = await query('SELECT id FROM roles WHERE name = $1;', [cleanName]);
    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: `Role '${cleanName}' already exists.`,
      });
    }

    const result = await query(
      `INSERT INTO roles (name, display_name, description, is_system, is_active, created_at)
       VALUES ($1, $2, $3, false, true, NOW())
       RETURNING *;`,
      [cleanName, display_name.trim(), description ? description.trim() : null]
    );
    const role = result.rows[0];
    invalidateCache('roles:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'CREATE_ROLE',
      'roles',
      role.id,
      { name: role.name, display_name: role.display_name },
      clientIp
    );

    return res.status(201).json({
      message: 'Role created successfully.',
      role,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 3. Update role display name, description, or active status
 * Admin only
 */
export const updateRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { display_name, description, is_active } = req.body;

    const existingRes = await query('SELECT * FROM roles WHERE id = $1;', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Role not found.' });
    }
    const existing = existingRes.rows[0];

    if (existing.name === 'admin' && is_active === false) {
      return res.status(400).json({
        error: 'The System Admin role cannot be deactivated.',
      });
    }

    const result = await query(
      `UPDATE roles
       SET display_name = COALESCE($1, display_name),
           description = COALESCE($2, description),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING *;`,
      [
        display_name !== undefined ? display_name.trim() : null,
        description !== undefined ? description.trim() : null,
        is_active !== undefined ? Boolean(is_active) : null,
        id,
      ]
    );
    const updated = result.rows[0];
    invalidateCache('roles:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'UPDATE_ROLE',
      'roles',
      id,
      { display_name, description, is_active },
      clientIp
    );

    return res.status(200).json({
      message: 'Role updated successfully.',
      role: updated,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 4. Delete a custom role (blocks system roles and roles currently assigned to users)
 * Admin only
 */
export const deleteRole = async (req, res, next) => {
  try {
    const { id } = req.params;

    const existingRes = await query('SELECT * FROM roles WHERE id = $1;', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Role not found.' });
    }
    const existing = existingRes.rows[0];

    if (existing.is_system) {
      return res.status(400).json({
        error: `System role '${existing.display_name}' cannot be deleted.`,
      });
    }

    const usageRes = await query('SELECT COUNT(*) FROM users WHERE role = $1;', [existing.name]);
    const usageCount = parseInt(usageRes.rows[0].count, 10);
    if (usageCount > 0) {
      return res.status(400).json({
        error: `Cannot delete role '${existing.display_name}' because ${usageCount} user(s) are assigned to it.`,
      });
    }

    await query('DELETE FROM roles WHERE id = $1;', [id]);
    invalidateCache('roles:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'DELETE_ROLE',
      'roles',
      id,
      { name: existing.name },
      clientIp
    );

    return res.status(200).json({
      message: 'Role deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
};

export default {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
};
