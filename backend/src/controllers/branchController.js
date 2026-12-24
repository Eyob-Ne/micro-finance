import { query } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { getCache, setCache, invalidateCache } from '../utils/cache.js';

/**
 * 1. Get all branches with active staff & client statistics
 * Accessible by: admin, manager, loan_officer, cashier, bcc
 */
export const getBranches = async (req, res, next) => {
  try {
    const cached = getCache('branches:all');
    if (cached) {
      return res.status(200).json(cached);
    }

    const result = await query(`
      SELECT 
        b.*,
        COUNT(DISTINCT u.id) AS total_staff_count,
        COUNT(DISTINCT c.id) AS total_clients_count
      FROM branches b
      LEFT JOIN users u ON b.id = u.branch_id AND u.is_active = true
      LEFT JOIN clients c ON b.id = c.branch_id AND c.is_active = true
      GROUP BY b.id
      ORDER BY b.branch_code ASC, b.created_at ASC;
    `);

    const payload = {
      count: result.rows.length,
      branches: result.rows.map((b) => ({
        ...b,
        total_staff_count: parseInt(b.total_staff_count || 0, 10),
        total_clients_count: parseInt(b.total_clients_count || 0, 10),
      })),
    };
    setCache('branches:all', payload, 60_000);

    return res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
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
      manager_name,
      status = 'ACTIVE',
    } = req.body;

    if (!branch_code || !branch_name) {
      return res.status(400).json({ error: 'Branch code and Branch name are required.' });
    }

    // Check duplicate code
    const existing = await query('SELECT id FROM branches WHERE UPPER(branch_code) = UPPER($1);', [branch_code.trim()]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: `Branch code '${branch_code}' already exists.` });
    }

    const insertRes = await query(
      `INSERT INTO branches (
        branch_code, branch_name, region, zone, woreda, phone, email, manager_name, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *;`,
      [
        branch_code.trim().toUpperCase(),
        branch_name.trim(),
        region ? region.trim() : null,
        zone ? zone.trim() : null,
        woreda ? woreda.trim() : null,
        phone ? phone.trim() : null,
        email ? email.trim().toLowerCase() : null,
        manager_name ? manager_name.trim() : null,
        status || 'ACTIVE',
      ]
    );

    const newBranch = insertRes.rows[0];
    invalidateCache('branches:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'CREATE_BRANCH',
      'branches',
      newBranch.id,
      { branch_code: newBranch.branch_code, branch_name: newBranch.branch_name },
      clientIp
    );

    return res.status(201).json({
      message: 'Branch created successfully.',
      branch: newBranch,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 3. Update Branch (Admin only)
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
      manager_name,
      status,
    } = req.body;

    const checkRes = await query('SELECT * FROM branches WHERE id = $1;', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Branch not found.' });
    }

    // If changing code, check collision
    if (branch_code && branch_code.trim().toUpperCase() !== checkRes.rows[0].branch_code) {
      const codeCheck = await query(
        'SELECT id FROM branches WHERE UPPER(branch_code) = UPPER($1) AND id != $2;',
        [branch_code.trim(), id]
      );
      if (codeCheck.rows.length > 0) {
        return res.status(409).json({ error: `Branch code '${branch_code}' already exists.` });
      }
    }

    const updateRes = await query(
      `UPDATE branches
       SET branch_code = COALESCE($1, branch_code),
           branch_name = COALESCE($2, branch_name),
           region = COALESCE($3, region),
           zone = COALESCE($4, zone),
           woreda = COALESCE($5, woreda),
           phone = COALESCE($6, phone),
           email = COALESCE($7, email),
           manager_name = COALESCE($8, manager_name),
           status = COALESCE($9, status)
       WHERE id = $10
       RETURNING *;`,
      [
        branch_code ? branch_code.trim().toUpperCase() : null,
        branch_name ? branch_name.trim() : null,
        region ? region.trim() : null,
        zone ? zone.trim() : null,
        woreda ? woreda.trim() : null,
        phone ? phone.trim() : null,
        email ? email.trim().toLowerCase() : null,
        manager_name ? manager_name.trim() : null,
        status || null,
        id,
      ]
    );

    const updated = updateRes.rows[0];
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

    const updateRes = await query(
      'UPDATE branches SET status = $1 WHERE id = $2 RETURNING *;',
      [newStatus, id]
    );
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
      branch: updateRes.rows[0],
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
