import { query } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { getCache, setCache, invalidateCache } from '../utils/cache.js';

const BRANCH_SELECT = `
  SELECT 
    b.*,
    u_mgr.id AS manager_user_id,
    u_mgr.full_name AS manager_full_name,
    u_mgr.email AS manager_email,
    COUNT(DISTINCT u.id) AS total_staff_count,
    COUNT(DISTINCT c.id) AS total_clients_count
  FROM branches b
  LEFT JOIN users u_mgr ON b.manager_id = u_mgr.id
  LEFT JOIN users u ON b.id = u.branch_id AND u.is_active = true
  LEFT JOIN clients c ON b.id = c.branch_id AND c.is_active = true
`;

const formatBranchRow = (b) => ({
  ...b,
  manager_full_name: b.manager_full_name || b.manager_name || null,
  total_staff_count: parseInt(b.total_staff_count || 0, 10),
  total_clients_count: parseInt(b.total_clients_count || 0, 10),
});

const fetchBranchById = async (id) => {
  const res = await query(
    `${BRANCH_SELECT} WHERE b.id = $1 GROUP BY b.id, u_mgr.id;`,
    [id]
  );
  return res.rows[0] ? formatBranchRow(res.rows[0]) : null;
};

/**
 * 1. Get branches with actual assigned manager account & active staff/client statistics
 * - System Admin: sees all branches (cached)
 * - Non-Admin: strictly sees only their own assigned branch
 */
export const getBranches = async (req, res, next) => {
  try {
    const isAdmin = req.user?.role === 'admin';

    if (isAdmin) {
      const cached = getCache('branches:all');
      if (cached) {
        return res.status(200).json(cached);
      }

      const result = await query(`
        ${BRANCH_SELECT}
        GROUP BY b.id, u_mgr.id
        ORDER BY b.branch_code ASC, b.created_at ASC;
      `);

      const payload = {
        count: result.rows.length,
        branches: result.rows.map(formatBranchRow),
      };
      setCache('branches:all', payload, 60_000);
      return res.status(200).json(payload);
    }

    // Non-admin: strictly return their own assigned branch only
    if (!req.user?.branch_id) {
      return res.status(200).json({ count: 0, branches: [] });
    }

    const result = await query(
      `${BRANCH_SELECT}
       WHERE b.id = $1
       GROUP BY b.id, u_mgr.id;`,
      [req.user.branch_id]
    );

    return res.status(200).json({
      count: result.rows.length,
      branches: result.rows.map(formatBranchRow),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Validate manager_id corresponds to an active user with the 'manager' role.
 */
const resolveManagerUser = async (managerId) => {
  if (!managerId || !String(managerId).trim()) return { user: null, error: null };
  const res = await query(
    'SELECT id, full_name, email, role, branch_id, is_active FROM users WHERE id = $1;',
    [String(managerId).trim()]
  );
  if (res.rows.length === 0) {
    return { user: null, error: 'Selected Branch Manager user does not exist.' };
  }
  const user = res.rows[0];
  if (user.role !== 'manager') {
    return { user: null, error: `Selected user '${user.full_name}' must have the 'manager' role.` };
  }
  if (!user.is_active) {
    return { user: null, error: `Selected manager '${user.full_name}' is inactive.` };
  }
  return { user, error: null };
};

/**
 * 2. Create Branch (Admin only)
 */
export const createBranch = async (req, res, next) => {
  try {
    const {
      branch_code,
      branch_name,
      region,
      zone,
      woreda,
      phone,
      email,
      manager_id,
      manager_name,
      status = 'ACTIVE',
    } = req.body;

    if (!branch_code || !branch_name) {
      return res.status(400).json({ error: 'Branch code and Branch name are required.' });
    }

    const existing = await query('SELECT id FROM branches WHERE UPPER(branch_code) = UPPER($1);', [branch_code.trim()]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: `Branch code '${branch_code}' already exists.` });
    }

    let resolvedManager = null;
    if (manager_id) {
      const check = await resolveManagerUser(manager_id);
      if (check.error) {
        return res.status(400).json({ error: check.error });
      }
      resolvedManager = check.user;
    }

    const insertRes = await query(
      `INSERT INTO branches (
        branch_code, branch_name, region, zone, woreda, phone, email, manager_id, manager_name, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING id;`,
      [
        branch_code.trim().toUpperCase(),
        branch_name.trim(),
        region ? region.trim() : null,
        zone ? zone.trim() : null,
        woreda ? woreda.trim() : null,
        phone ? phone.trim() : null,
        email ? email.trim().toLowerCase() : null,
        resolvedManager ? resolvedManager.id : null,
        resolvedManager ? resolvedManager.full_name : (manager_name ? manager_name.trim() : null),
        status || 'ACTIVE',
      ]
    );

    const newBranchId = insertRes.rows[0].id;

    // Ensure assigned manager belongs to this branch
    if (resolvedManager) {
      await query('UPDATE users SET branch_id = $1 WHERE id = $2;', [newBranchId, resolvedManager.id]);
    }

    const newBranch = await fetchBranchById(newBranchId);
    invalidateCache('branches:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'CREATE_BRANCH',
      'branches',
      newBranchId,
      {
        branch_code: newBranch.branch_code,
        branch_name: newBranch.branch_name,
        manager_id: newBranch.manager_id,
      },
      clientIp
    );

    return res.status(201).json({
      message: 'Branch created successfully.',
      branch: newBranch,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid manager ID format.' });
    }
    next(err);
  }
};

/**
 * 3. Update Branch & optionally assign/change its Branch Manager (Admin only)
 */
export const updateBranch = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      branch_code,
      branch_name,
      region,
      zone,
      woreda,
      phone,
      email,
      manager_id,
      manager_name,
      status,
    } = req.body;

    const checkRes = await query('SELECT * FROM branches WHERE id = $1;', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Branch not found.' });
    }
    const existing = checkRes.rows[0];

    if (branch_code && branch_code.trim().toUpperCase() !== existing.branch_code) {
      const codeCheck = await query(
        'SELECT id FROM branches WHERE UPPER(branch_code) = UPPER($1) AND id != $2;',
        [branch_code.trim(), id]
      );
      if (codeCheck.rows.length > 0) {
        return res.status(409).json({ error: `Branch code '${branch_code}' already exists.` });
      }
    }

    let nextManagerId = existing.manager_id;
    let nextManagerName = existing.manager_name;
    let resolvedManager = null;

    if (manager_id !== undefined) {
      if (manager_id === null || String(manager_id).trim() === '') {
        nextManagerId = null;
        nextManagerName = null;
      } else {
        const mgrCheck = await resolveManagerUser(manager_id);
        if (mgrCheck.error) {
          return res.status(400).json({ error: mgrCheck.error });
        }
        resolvedManager = mgrCheck.user;
        nextManagerId = resolvedManager.id;
        nextManagerName = resolvedManager.full_name;
      }
    } else if (manager_name !== undefined) {
      nextManagerName = manager_name ? manager_name.trim() : null;
    }

    await query(
      `UPDATE branches
       SET branch_code = COALESCE($1, branch_code),
           branch_name = COALESCE($2, branch_name),
           region = COALESCE($3, region),
           zone = COALESCE($4, zone),
           woreda = COALESCE($5, woreda),
           phone = COALESCE($6, phone),
           email = COALESCE($7, email),
           manager_id = $8,
           manager_name = $9,
           status = COALESCE($10, status)
       WHERE id = $11;`,
      [
        branch_code ? branch_code.trim().toUpperCase() : null,
        branch_name ? branch_name.trim() : null,
        region !== undefined ? (region ? region.trim() : null) : null,
        zone !== undefined ? (zone ? zone.trim() : null) : null,
        woreda !== undefined ? (woreda ? woreda.trim() : null) : null,
        phone !== undefined ? (phone ? phone.trim() : null) : null,
        email !== undefined ? (email ? email.trim().toLowerCase() : null) : null,
        nextManagerId,
        nextManagerName,
        status || null,
        id,
      ]
    );

    // Sync assigned manager's branch_id to this branch so they operate strictly inside it
    if (resolvedManager) {
      await query('UPDATE users SET branch_id = $1 WHERE id = $2;', [id, resolvedManager.id]);
    }

    const updated = await fetchBranchById(id);
    invalidateCache('branches:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'UPDATE_BRANCH',
      'branches',
      id,
      { changes: req.body },
      clientIp
    );

    return res.status(200).json({
      message: 'Branch updated successfully.',
      branch: updated,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid ID format.' });
    }
    next(err);
  }
};

/**
 * 4. Toggle Branch Status / Deactivate (Admin only)
 */
export const toggleBranchStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const checkRes = await query('SELECT * FROM branches WHERE id = $1;', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Branch not found.' });
    }

    const currentStatus = checkRes.rows[0].status;
    const newStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';

    await query('UPDATE branches SET status = $1 WHERE id = $2;', [newStatus, id]);
    const updated = await fetchBranchById(id);
    invalidateCache('branches:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'TOGGLE_BRANCH_STATUS',
      'branches',
      id,
      { previous_status: currentStatus, new_status: newStatus },
      clientIp
    );

    return res.status(200).json({
      message: `Branch status changed to ${newStatus}.`,
      branch: updated,
    });
  } catch (err) {
    next(err);
  }
};

export default {
  getBranches,
  createBranch,
  updateBranch,
  toggleBranchStatus,
};
