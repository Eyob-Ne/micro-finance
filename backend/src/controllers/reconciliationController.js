import { query, pool } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { getBranchScope, requireAssignedBranch, checkRecordBranchAccess } from '../middleware/auth.js';

const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

/**
 * 1. Get Teller Daily Summary for Reconciliation (today or specified date)
 * Accessible by: cashier, manager, admin
 */
export const getDailyTellerSummary = async (req, res, next) => {
  try {
    const targetTellerId = req.query.teller_id || req.user.id;
    const targetDate = req.query.date || new Date().toISOString().split('T')[0];

    // Fetch teller info
    const userRes = await query(
      'SELECT id, full_name, email, role, branch_id FROM users WHERE id = $1',
      [targetTellerId]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Teller user not found.' });
    }
    const teller = userRes.rows[0];
    if (!checkRecordBranchAccess(req, res, teller.branch_id, 'teller')) return;

    // Fetch branch info
    let branch = null;
    if (teller.branch_id) {
      const bRes = await query('SELECT id, branch_code, branch_name FROM branches WHERE id = $1', [teller.branch_id]);
      branch = bRes.rows[0] || null;
    }

    // 1. Total Cash Repayments collected on this date
    const repRes = await query(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
       FROM repayments 
       WHERE received_by = $1 
         AND DATE(created_at) = $2 
         AND LOWER(COALESCE(payment_method, 'cash')) = 'cash'`,
      [targetTellerId, targetDate]
    );
    const totalRepayments = round2(repRes.rows[0].total);
    const repaymentCount = parseInt(repRes.rows[0].count, 10);

    // 2. Total Cash Savings Deposits collected on this date
    const depRes = await query(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
       FROM savings_transactions 
       WHERE recorded_by = $1 
         AND DATE(created_at) = $2 
         AND type = 'deposit' 
         AND LOWER(COALESCE(payment_method, 'cash')) = 'cash'`,
      [targetTellerId, targetDate]
    );
    const totalDeposits = round2(depRes.rows[0].total);
    const depositCount = parseInt(depRes.rows[0].count, 10);

    // Total Cash Inflow
    const totalCashIn = round2(totalRepayments + totalDeposits);

    // 3. Total Cash Loan Disbursements on this date
    const disbRes = await query(
      `SELECT COALESCE(SUM(principal), 0) AS total, COUNT(*) AS count
       FROM loans 
       WHERE disbursed_by = $1 
         AND DATE(disbursed_at) = $2`,
      [targetTellerId, targetDate]
    );
    const totalDisbursements = round2(disbRes.rows[0].total);
    const disbursementCount = parseInt(disbRes.rows[0].count, 10);

    // 4. Total Cash Savings Withdrawals on this date
    const wthRes = await query(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
       FROM savings_transactions 
       WHERE recorded_by = $1 
         AND DATE(created_at) = $2 
         AND type = 'withdrawal' 
         AND LOWER(COALESCE(payment_method, 'cash')) = 'cash'`,
      [targetTellerId, targetDate]
    );
    const totalWithdrawals = round2(wthRes.rows[0].total);
    const withdrawalCount = parseInt(wthRes.rows[0].count, 10);

    // Total Cash Outflow
    const totalCashOut = round2(totalDisbursements + totalWithdrawals);

    // Check if an existing reconciliation was already submitted for this date
    const existingRec = await query(
      `SELECT tr.*, 
              u_bm.full_name AS bm_signed_off_name,
              b.branch_name, b.branch_code
       FROM teller_reconciliations tr
       LEFT JOIN users u_bm ON tr.bm_signed_off_by = u_bm.id
       LEFT JOIN branches b ON tr.branch_id = b.id
       WHERE tr.teller_id = $1 AND tr.reconciliation_date = $2`,
      [targetTellerId, targetDate]
    );

    const reconciliationRecord = existingRec.rows[0] || null;
    const openingCash = reconciliationRecord ? round2(reconciliationRecord.opening_cash) : 0;
    const systemCalculatedCash = round2(openingCash + totalCashIn - totalCashOut);

    return res.status(200).json({
      teller,
      branch,
      reconciliation_date: targetDate,
      opening_cash: openingCash,
      inflows: {
        repayments_cash: totalRepayments,
        repayments_count: repaymentCount,
        deposits_cash: totalDeposits,
        deposits_count: depositCount,
        total_cash_in: totalCashIn,
      },
      outflows: {
        disbursements_cash: totalDisbursements,
        disbursements_count: disbursementCount,
        withdrawals_cash: totalWithdrawals,
        withdrawals_count: withdrawalCount,
        total_cash_out: totalCashOut,
      },
      system_calculated_cash: systemCalculatedCash,
      reconciliation: reconciliationRecord,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 2. Submit Daily Teller Reconciliation
 * Accessible by: cashier, admin
 */
export const submitDailyReconciliation = async (req, res, next) => {
  try {
    const {
      reconciliation_date = new Date().toISOString().split('T')[0],
      opening_cash = 0,
      actual_cash_counted,
      notes,
    } = req.body;

    if (actual_cash_counted === undefined || actual_cash_counted === null) {
      return res.status(400).json({ error: 'actual_cash_counted is required.' });
    }

    const tellerId = req.user.id;
    const openCashNum = round2(opening_cash);
    const countedCashNum = round2(actual_cash_counted);

    // Get user's branch
    const userRes = await query('SELECT branch_id FROM users WHERE id = $1', [tellerId]);
    const branchId = userRes.rows[0]?.branch_id || null;

    // Calculate Inflows
    const repRes = await query(
      `SELECT COALESCE(SUM(amount), 0) AS total 
       FROM repayments 
       WHERE received_by = $1 AND DATE(created_at) = $2 AND LOWER(COALESCE(payment_method, 'cash')) = 'cash'`,
      [tellerId, reconciliation_date]
    );
    const depRes = await query(
      `SELECT COALESCE(SUM(amount), 0) AS total 
       FROM savings_transactions 
       WHERE recorded_by = $1 AND DATE(created_at) = $2 AND type = 'deposit' AND LOWER(COALESCE(payment_method, 'cash')) = 'cash'`,
      [tellerId, reconciliation_date]
    );
    const totalCashIn = round2(Number(repRes.rows[0].total) + Number(depRes.rows[0].total));

    // Calculate Outflows
    const disbRes = await query(
      `SELECT COALESCE(SUM(principal), 0) AS total 
       FROM loans 
       WHERE disbursed_by = $1 AND DATE(disbursed_at) = $2`,
      [tellerId, reconciliation_date]
    );
    const wthRes = await query(
      `SELECT COALESCE(SUM(amount), 0) AS total 
       FROM savings_transactions 
       WHERE recorded_by = $1 AND DATE(created_at) = $2 AND type = 'withdrawal' AND LOWER(COALESCE(payment_method, 'cash')) = 'cash'`,
      [tellerId, reconciliation_date]
    );
    const totalCashOut = round2(Number(disbRes.rows[0].total) + Number(wthRes.rows[0].total));

    // System Calculated Closing = Opening + In - Out
    const systemCalculatedCash = round2(openCashNum + totalCashIn - totalCashOut);
    const difference = round2(countedCashNum - systemCalculatedCash);

    // Upsert into teller_reconciliations
    const existing = await query(
      'SELECT id, status FROM teller_reconciliations WHERE teller_id = $1 AND reconciliation_date = $2',
      [tellerId, reconciliation_date]
    );

    let recRecord = null;
    if (existing.rows.length > 0) {
      if (existing.rows[0].status === 'approved') {
        return res.status(400).json({
          error: 'This reconciliation has already been approved and signed off by the Branch Manager.',
        });
      }

      const updateRes = await query(
        `UPDATE teller_reconciliations
         SET opening_cash = $1,
             total_repayments_cash = $2,
             total_savings_deposits_cash = $3,
             total_disbursements_cash = $4,
             total_savings_withdrawals_cash = $5,
             system_calculated_cash = $6,
             actual_cash_counted = $7,
             difference = $8,
             notes = $9,
             status = 'submitted',
             branch_id = COALESCE($10, branch_id)
         WHERE id = $11
         RETURNING *;`,
        [
          openCashNum,
          Number(repRes.rows[0].total),
          Number(depRes.rows[0].total),
          Number(disbRes.rows[0].total),
          Number(wthRes.rows[0].total),
          systemCalculatedCash,
          countedCashNum,
          difference,
          notes || null,
          branchId,
          existing.rows[0].id,
        ]
      );
      recRecord = updateRes.rows[0];
    } else {
      const insertRes = await query(
        `INSERT INTO teller_reconciliations (
          teller_id, branch_id, reconciliation_date, opening_cash,
          total_repayments_cash, total_savings_deposits_cash,
          total_disbursements_cash, total_savings_withdrawals_cash,
          system_calculated_cash, actual_cash_counted, difference,
          status, notes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'submitted', $12)
        RETURNING *;`,
        [
          tellerId,
          branchId,
          reconciliation_date,
          openCashNum,
          Number(repRes.rows[0].total),
          Number(depRes.rows[0].total),
          Number(disbRes.rows[0].total),
          Number(wthRes.rows[0].total),
          systemCalculatedCash,
          countedCashNum,
          difference,
          notes || null,
        ]
      );
      recRecord = insertRes.rows[0];
    }

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'SUBMIT_TELLER_RECONCILIATION',
      'teller_reconciliations',
      recRecord.id,
      {
        reconciliation_date,
        system_calculated_cash: systemCalculatedCash,
        actual_cash_counted: countedCashNum,
        difference,
      },
      clientIp
    );

    return res.status(200).json({
      message: 'Daily cash reconciliation submitted successfully for Branch Manager sign-off.',
      reconciliation: recRecord,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 3. Get All Reconciliations (for Branch Manager / Admin review)
 * Accessible by: manager, admin
 */
export const getReconciliations = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { isAdmin, branchId } = getBranchScope(req);
    const { status, date } = req.query;
    let whereClause = 'WHERE 1=1';
    const params = [];
    let i = 1;

    if (!isAdmin) {
      whereClause += ` AND COALESCE(tr.branch_id, u_tel.branch_id) = $${i++}`;
      params.push(branchId);
    } else if (branchId) {
      whereClause += ` AND COALESCE(tr.branch_id, u_tel.branch_id) = $${i++}`;
      params.push(branchId);
    }

    if (status) {
      whereClause += ` AND tr.status = $${i++}`;
      params.push(status);
    }
    if (date) {
      whereClause += ` AND tr.reconciliation_date = $${i++}`;
      params.push(date);
    }

    const result = await query(
      `SELECT tr.*,
              u_tel.full_name AS teller_name,
              u_tel.email AS teller_email,
              u_bm.full_name AS bm_signed_off_name,
              b.branch_name, b.branch_code
       FROM teller_reconciliations tr
       JOIN users u_tel ON tr.teller_id = u_tel.id
       LEFT JOIN users u_bm ON tr.bm_signed_off_by = u_bm.id
       LEFT JOIN branches b ON tr.branch_id = b.id
       ${whereClause}
       ORDER BY tr.reconciliation_date DESC, tr.created_at DESC;`,
      params
    );

    return res.status(200).json({
      count: result.rows.length,
      reconciliations: result.rows,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 4. Branch Manager Sign-Off (Approve or Reject Reconciliation)
 * Constraint: Roles: 'manager', 'admin'
 */
export const signOffReconciliation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action, bm_notes } = req.body;

    if (!['approved', 'rejected'].includes(action)) {
      return res.status(400).json({ error: "Action must be 'approved' or 'rejected'." });
    }

    const checkRes = await query(
      `SELECT tr.*, COALESCE(tr.branch_id, u.branch_id) AS effective_branch_id
       FROM teller_reconciliations tr
       JOIN users u ON tr.teller_id = u.id
       WHERE tr.id = $1`,
      [id]
    );
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Reconciliation record not found.' });
    }
    if (!checkRecordBranchAccess(req, res, checkRes.rows[0].effective_branch_id, 'reconciliation')) return;

    const updateRes = await query(
      `UPDATE teller_reconciliations
       SET status = $1,
           bm_signed_off_by = $2,
           bm_signed_off_at = NOW(),
           bm_notes = $3
       WHERE id = $4
       RETURNING *;`,
      [action, req.user.id, bm_notes || null, id]
    );

    const signedRecord = updateRes.rows[0];

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'SIGN_OFF_RECONCILIATION',
      'teller_reconciliations',
      id,
      { action, bm_notes },
      clientIp
    );

    return res.status(200).json({
      message: action === 'approved'
        ? 'Daily teller reconciliation approved and signed off by Branch Manager.'
        : 'Daily teller reconciliation rejected / flagged for audit review.',
      reconciliation: signedRecord,
    });
  } catch (err) {
    next(err);
  }
};

export default {
  getDailyTellerSummary,
  submitDailyReconciliation,
  getReconciliations,
  signOffReconciliation,
};
