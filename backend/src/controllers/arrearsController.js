import { query, pool } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { getBranchScope, requireAssignedBranch, checkRecordBranchAccess } from '../middleware/auth.js';

const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

/**
 * 1. Get Portfolio at Risk (PAR) Aging Buckets and Delinquent Loans Report
 * Roles: loan_officer, manager, admin, bcc
 */
export const getParReport = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { branchId } = getBranchScope(req);
    const { bucket } = req.query;

    // Filter by branch strictly for non-admin; optional filter for admin
    let branchClause = '';
    const queryParams = [];
    let pIdx = 1;

    if (branchId) {
      branchClause += ` AND COALESCE(l.branch_id, c.branch_id) = $${pIdx++}`;
      queryParams.push(branchId);
    }

    // 1 & 2. Run GLP and overdue loans queries in parallel
    const glpQuery = `
      SELECT 
         COALESCE(SUM(l.principal), 0) AS total_disbursed_principal,
         COALESCE(SUM(l.total_repayable), 0) AS total_repayable_glp,
         COALESCE(SUM(rep.total_paid), 0) AS total_repaid_glp,
         COUNT(l.id) AS active_loans_count
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       LEFT JOIN (
         SELECT loan_id, SUM(amount) AS total_paid
         FROM repayments
         GROUP BY loan_id
       ) rep ON l.id = rep.loan_id
       WHERE l.status IN ('disbursed', 'active', 'restructured') ${branchClause};
    `;

    // 2. Fetch all disbursed loans that have overdue schedules
    const arrearsQuery = `
      SELECT 
        l.id AS loan_id,
        l.principal,
        lp.interest_rate,
        COALESCE(l.term_months, lp.term_months) AS term_months,
        l.total_repayable,
        l.status AS loan_status,
        l.disbursed_at,
        l.is_restructured,
        l.restructure_reason,
        c.id AS client_id,
        c.first_name,
        c.last_name,
        c.phone,
        c.national_id,
        c.account_number,
        lp.name AS product_name,
        b.branch_name,
        b.branch_code,
        u_off.full_name AS loan_officer_name,
        -- Oldest missed due date
        MIN(ls.due_date) AS oldest_due_date,
        -- Number of days overdue based on oldest unpaid due date
        CURRENT_DATE - MIN(ls.due_date) AS days_overdue,
        -- Total overdue installments count
        COUNT(ls.id) AS overdue_installments_count,
        -- Total amount overdue right now (principal + interest + penalty - amount_paid)
        COALESCE(SUM((ls.total_due + ls.penalty_accrued) - ls.amount_paid), 0) AS total_overdue_amount,
        COALESCE(SUM(ls.penalty_accrued), 0) AS total_penalty_accrued,
        -- Total repayments made on this loan
        COALESCE(rep.total_paid, 0) AS total_repaid,
        -- Outstanding balance on the whole loan (total_repayable - total_repaid)
        ROUND(l.total_repayable - COALESCE(rep.total_paid, 0), 2) AS outstanding_balance
      FROM loans l
      JOIN clients c ON l.client_id = c.id
      JOIN loan_products lp ON l.product_id = lp.id
      JOIN loan_schedules ls ON ls.loan_id = l.id
      LEFT JOIN branches b ON COALESCE(l.branch_id, c.branch_id) = b.id
      LEFT JOIN users u_off ON l.applied_by = u_off.id
      LEFT JOIN (
        SELECT loan_id, SUM(amount) AS total_paid
        FROM repayments
        GROUP BY loan_id
      ) rep ON l.id = rep.loan_id
      WHERE l.status IN ('disbursed', 'active', 'restructured')
        AND (ls.status = 'overdue' OR (ls.due_date < CURRENT_DATE AND ls.status != 'paid'))
        AND ((ls.total_due + ls.penalty_accrued) - ls.amount_paid) > 0
        ${branchClause}
      GROUP BY l.id, c.id, lp.id, b.id, u_off.id, rep.total_paid
      ORDER BY days_overdue DESC;
    `;

    const [glpRes, arrearsRes] = await Promise.all([
      query(glpQuery, queryParams),
      query(arrearsQuery, queryParams),
    ]);

    const totalRepayableGLP = Number(glpRes.rows[0]?.total_repayable_glp || 0);
    const totalRepaidGLP = Number(glpRes.rows[0]?.total_repaid_glp || 0);
    const grossLoanPortfolio = round2(Math.max(0, totalRepayableGLP - totalRepaidGLP));
    const activeLoansCount = parseInt(glpRes.rows[0]?.active_loans_count || 0, 10);
    const allDelinquentLoans = arrearsRes.rows;

    // 3. Classify into Standard Microfinance PAR Aging Buckets:
    // - PAR 1-7 days: Early warning / Grace (Provision: 5%)
    // - PAR 8-30 days: Mild arrears (Provision: 10%)
    // - PAR 31-60 days: Moderate risk (Provision: 25%)
    // - PAR 61-90 days: High risk (Provision: 50%)
    // - PAR > 90 days: Substandard / Default (Provision: 100%)

    const buckets = {
      par_1_7: { label: '1 - 7 Days (Early)', range: '1-7', min: 1, max: 7, count: 0, overdue_amount: 0, outstanding_balance: 0, provision_rate: 0.05, provision_amount: 0, loans: [] },
      par_8_30: { label: '8 - 30 Days (Mild)', range: '8-30', min: 8, max: 30, count: 0, overdue_amount: 0, outstanding_balance: 0, provision_rate: 0.10, provision_amount: 0, loans: [] },
      par_31_60: { label: '31 - 60 Days (Moderate)', range: '31-60', min: 31, max: 60, count: 0, overdue_amount: 0, outstanding_balance: 0, provision_rate: 0.25, provision_amount: 0, loans: [] },
      par_61_90: { label: '61 - 90 Days (High Risk)', range: '61-90', min: 61, max: 90, count: 0, overdue_amount: 0, outstanding_balance: 0, provision_rate: 0.50, provision_amount: 0, loans: [] },
      par_over_90: { label: '> 90 Days (Default/NPL)', range: '90+', min: 91, max: 999999, count: 0, overdue_amount: 0, outstanding_balance: 0, provision_rate: 1.00, provision_amount: 0, loans: [] },
    };

    let totalOverdueAll = 0;
    let totalOutstandingAtRisk = 0;
    let totalRequiredProvision = 0;

    const classifiedLoans = allDelinquentLoans.map((l) => {
      const days = parseInt(l.days_overdue, 10);
      const overdueAmt = round2(l.total_overdue_amount);
      const outstandingBal = round2(Math.max(0, Number(l.outstanding_balance)));
      const penaltyAccrued = round2(l.total_penalty_accrued);

      let bucketKey = 'par_1_7';
      let bucketLabel = '1 - 7 Days';
      let provisionRate = 0.05;

      if (days > 90) {
        bucketKey = 'par_over_90';
        bucketLabel = '> 90 Days';
        provisionRate = 1.00;
      } else if (days > 60) {
        bucketKey = 'par_61_90';
        bucketLabel = '61 - 90 Days';
        provisionRate = 0.50;
      } else if (days > 30) {
        bucketKey = 'par_31_60';
        bucketLabel = '31 - 60 Days';
        provisionRate = 0.25;
      } else if (days > 7) {
        bucketKey = 'par_8_30';
        bucketLabel = '8 - 30 Days';
        provisionRate = 0.10;
      }

      const itemProvision = round2(outstandingBal * provisionRate);

      buckets[bucketKey].count += 1;
      buckets[bucketKey].overdue_amount = round2(buckets[bucketKey].overdue_amount + overdueAmt);
      buckets[bucketKey].outstanding_balance = round2(buckets[bucketKey].outstanding_balance + outstandingBal);
      buckets[bucketKey].provision_amount = round2(buckets[bucketKey].provision_amount + itemProvision);

      totalOverdueAll = round2(totalOverdueAll + overdueAmt);
      totalOutstandingAtRisk = round2(totalOutstandingAtRisk + outstandingBal);
      totalRequiredProvision = round2(totalRequiredProvision + itemProvision);

      const item = {
        ...l,
        days_overdue: days,
        total_overdue_amount: overdueAmt,
        outstanding_balance: outstandingBal,
        total_penalty_accrued: penaltyAccrued,
        bucket_key: bucketKey,
        bucket_label: bucketLabel,
        provision_rate: provisionRate,
        provision_amount: itemProvision,
      };

      buckets[bucketKey].loans.push(item);
      return item;
    });

    // 4. PAR Key Performance Indicators
    // Standard Microfinance PAR30: Total balance past due > 30 days / GLP
    const par30Balance = round2(
      buckets.par_31_60.outstanding_balance +
      buckets.par_61_90.outstanding_balance +
      buckets.par_over_90.outstanding_balance
    );
    const par30Ratio = grossLoanPortfolio > 0 ? round2((par30Balance / grossLoanPortfolio) * 100) : 0;

    // PAR90: Total balance past due > 90 days (Non-performing / default) / GLP
    const par90Balance = buckets.par_over_90.outstanding_balance;
    const par90Ratio = grossLoanPortfolio > 0 ? round2((par90Balance / grossLoanPortfolio) * 100) : 0;

    // Filter by bucket if requested
    let filteredLoans = classifiedLoans;
    if (bucket && buckets[bucket]) {
      filteredLoans = buckets[bucket].loans;
    }

    return res.status(200).json({
      summary: {
        gross_loan_portfolio: grossLoanPortfolio,
        active_loans_count: activeLoansCount,
        delinquent_loans_count: classifiedLoans.length,
        total_overdue_amount: totalOverdueAll,
        total_outstanding_at_risk: totalOutstandingAtRisk,
        total_required_provision: totalRequiredProvision,
        par_30_balance: par30Balance,
        par_30_ratio: par30Ratio, // Standard benchmark: < 5%
        par_90_balance: par90Balance,
        par_90_ratio: par90Ratio, // Standard benchmark: < 2%
      },
      buckets: {
        par_1_7: {
          label: buckets.par_1_7.label,
          count: buckets.par_1_7.count,
          overdue_amount: buckets.par_1_7.overdue_amount,
          outstanding_balance: buckets.par_1_7.outstanding_balance,
          provision_rate: buckets.par_1_7.provision_rate,
          provision_amount: buckets.par_1_7.provision_amount,
        },
        par_8_30: {
          label: buckets.par_8_30.label,
          count: buckets.par_8_30.count,
          overdue_amount: buckets.par_8_30.overdue_amount,
          outstanding_balance: buckets.par_8_30.outstanding_balance,
          provision_rate: buckets.par_8_30.provision_rate,
          provision_amount: buckets.par_8_30.provision_amount,
        },
        par_31_60: {
          label: buckets.par_31_60.label,
          count: buckets.par_31_60.count,
          overdue_amount: buckets.par_31_60.overdue_amount,
          outstanding_balance: buckets.par_31_60.outstanding_balance,
          provision_rate: buckets.par_31_60.provision_rate,
          provision_amount: buckets.par_31_60.provision_amount,
        },
        par_61_90: {
          label: buckets.par_61_90.label,
          count: buckets.par_61_90.count,
          overdue_amount: buckets.par_61_90.overdue_amount,
          outstanding_balance: buckets.par_61_90.outstanding_balance,
          provision_rate: buckets.par_61_90.provision_rate,
          provision_amount: buckets.par_61_90.provision_amount,
        },
        par_over_90: {
          label: buckets.par_over_90.label,
          count: buckets.par_over_90.count,
          overdue_amount: buckets.par_over_90.overdue_amount,
          outstanding_balance: buckets.par_over_90.outstanding_balance,
          provision_rate: buckets.par_over_90.provision_rate,
          provision_amount: buckets.par_over_90.provision_amount,
        },
      },
      loans: filteredLoans,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 2. Log Recovery Action on a Delinquent Loan
 * Roles: loan_officer, manager, admin
 */
export const logRecoveryAction = async (req, res, next) => {
  try {
    const { loanId } = req.params;
    const {
      action_type,
      outcome,
      promise_date,
      promise_amount,
      notes,
    } = req.body;

    if (!action_type) {
      return res.status(400).json({ error: 'action_type is required (e.g., phone_call, field_visit, formal_warning).' });
    }

    // Verify loan exists and enforce branch access
    const loanRes = await query(
      `SELECT l.id, l.client_id, COALESCE(l.branch_id, c.branch_id) AS effective_branch_id
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       WHERE l.id = $1`,
      [loanId]
    );
    if (loanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Loan not found.' });
    }
    if (!checkRecordBranchAccess(req, res, loanRes.rows[0].effective_branch_id, 'loan')) return;
    const clientId = loanRes.rows[0].client_id;

    const insertRes = await query(
      `INSERT INTO loan_recovery_actions (
        loan_id, client_id, performed_by, action_type, outcome, promise_date, promise_amount, notes
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *;`,
      [
        loanId,
        clientId,
        req.user.id,
        action_type,
        outcome || null,
        promise_date || null,
        promise_amount ? Number(promise_amount) : null,
        notes ? notes.trim() : null,
      ]
    );

    const recoveryAction = insertRes.rows[0];

    // Audit log
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'LOG_RECOVERY_ACTION',
      'loan_recovery_actions',
      recoveryAction.id,
      {
        loan_id: loanId,
        action_type,
        outcome,
        promise_date,
      },
      clientIp
    );

    return res.status(201).json({
      message: 'Recovery action logged successfully.',
      action: recoveryAction,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 3. Get Recovery Action History for a Loan
 * Roles: loan_officer, manager, admin, bcc
 */
export const getRecoveryActions = async (req, res, next) => {
  try {
    const { loanId } = req.params;

    const loanCheck = await query(
      `SELECT COALESCE(l.branch_id, c.branch_id) AS effective_branch_id
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       WHERE l.id = $1`,
      [loanId]
    );
    if (loanCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Loan not found.' });
    }
    if (!checkRecordBranchAccess(req, res, loanCheck.rows[0].effective_branch_id, 'loan')) return;

    const actionsRes = await query(
      `SELECT 
         ra.*,
         u.full_name AS performed_by_name,
         u.role AS performed_by_role
       FROM loan_recovery_actions ra
       JOIN users u ON ra.performed_by = u.id
       WHERE ra.loan_id = $1
       ORDER BY ra.created_at DESC;`,
      [loanId]
    );

    return res.status(200).json({
      loan_id: loanId,
      count: actionsRes.rows.length,
      actions: actionsRes.rows,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 4. Generate Formal Overdue Demand Notice (Letter & SMS Content)
 * Vision Fund Microfinance Standard Format
 */
export const getDemandNotice = async (req, res, next) => {
  try {
    const { loanId } = req.params;

    // Fetch loan details, borrower, product, branch
    const loanRes = await query(
      `SELECT 
         l.*,
         COALESCE(l.branch_id, c.branch_id) AS effective_branch_id,
         c.first_name, c.last_name, c.phone, c.national_id, c.account_number, c.region, c.zone, c.woreda, c.kebele, c.house_number, c.business_type,
         lp.name AS product_name,
         b.branch_name, b.branch_code, CONCAT_WS(', ', b.woreda, b.zone, b.region) AS branch_address, b.phone AS branch_phone
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       JOIN loan_products lp ON l.product_id = lp.id
       LEFT JOIN branches b ON COALESCE(l.branch_id, c.branch_id) = b.id
       WHERE l.id = $1;`,
      [loanId]
    );

    if (loanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Loan not found.' });
    }
    const loan = loanRes.rows[0];
    if (!checkRecordBranchAccess(req, res, loan.effective_branch_id, 'loan')) return;

    // Fetch overdue schedules
    const overdueRes = await query(
      `SELECT 
         MIN(due_date) AS oldest_due_date,
         CURRENT_DATE - MIN(due_date) AS days_overdue,
         COUNT(id) AS missed_installments_count,
         COALESCE(SUM(principal_due), 0) AS overdue_principal,
         COALESCE(SUM(interest_due), 0) AS overdue_interest,
         COALESCE(SUM(penalty_accrued), 0) AS accrued_penalty,
         COALESCE(SUM((total_due + penalty_accrued) - amount_paid), 0) AS total_demand_amount
       FROM loan_schedules
       WHERE loan_id = $1 
         AND (status = 'overdue' OR (due_date < CURRENT_DATE AND status != 'paid'))
         AND ((total_due + penalty_accrued) - amount_paid) > 0;`,
      [loanId]
    );

    const overdueStats = overdueRes.rows[0];
    const daysOverdue = parseInt(overdueStats.days_overdue || 0, 10);
    const totalDemandAmount = round2(overdueStats.total_demand_amount || 0);

    // Fetch guarantors
    const guarRes = await query(
      `SELECT guarantor_number, full_name, phone, national_id, relationship 
       FROM loan_guarantors 
       WHERE loan_id = $1 
       ORDER BY guarantor_number ASC;`,
      [loanId]
    );

    // Fetch collateral
    const colRes = await query(
      `SELECT type, description, estimated_value, location 
       FROM collaterals 
       WHERE loan_id = $1;`,
      [loanId]
    );

    // Compute deadline (7 days from today)
    const deadlineDate = new Date();
    deadlineDate.setDate(deadlineDate.getDate() + 7);
    const deadlineStr = deadlineDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const refNumber = `VF-DN-${new Date().getFullYear()}-${loan.id.substring(0, 8).toUpperCase()}`;

    // Standardized SMS reminder text
    const smsContent = `DEAR ${loan.first_name?.toUpperCase()}, YOUR LOAN #${loan.id.substring(0, 8)} IS OVERDUE BY ${daysOverdue} DAYS. TOTAL IMMEDIATE PAYMENT DEMANDED: ETB ${totalDemandAmount.toLocaleString()}. PAY BY ${deadlineStr} TO AVOID COLLATERAL SEIZURE & GUARANTOR ACTION. - VISION FUND`;

    return res.status(200).json({
      notice_number: refNumber,
      issued_date: new Date().toISOString().split('T')[0],
      payment_deadline: deadlineDate.toISOString().split('T')[0],
      payment_deadline_formatted: deadlineStr,
      borrower: {
        id: loan.client_id,
        name: `${loan.first_name} ${loan.last_name}`,
        phone: loan.phone,
        national_id: loan.national_id,
        account_number: loan.account_number,
        address: `${loan.region || ''} ${loan.zone || ''}, Woreda: ${loan.woreda || ''}, Kebele: ${loan.kebele || ''} ${loan.house_number ? 'House: ' + loan.house_number : ''}`.trim(),
        business_type: loan.business_type,
      },
      branch: {
        name: loan.branch_name || 'Mekdela Main Branch',
        code: loan.branch_code || 'MMB-01',
        address: loan.branch_address || 'Mekdela Amba, Ethiopia',
        phone: loan.branch_phone || '+251 33 000 0000',
      },
      loan: {
        id: loan.id,
        product_name: loan.product_name,
        principal: Number(loan.principal),
        disbursed_at: loan.disbursed_at,
        term_months: loan.term_months,
      },
      delinquency: {
        oldest_due_date: overdueStats.oldest_due_date,
        days_overdue: daysOverdue,
        missed_installments_count: parseInt(overdueStats.missed_installments_count || 0, 10),
        overdue_principal: round2(overdueStats.overdue_principal),
        overdue_interest: round2(overdueStats.overdue_interest),
        accrued_penalty: round2(overdueStats.accrued_penalty),
        total_demand_amount: totalDemandAmount,
      },
      guarantors: guarRes.rows,
      collaterals: colRes.rows,
      sms_content: smsContent,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 5. Restructure Loan (Branch Manager / Admin)
 * Re-amortizes the remaining balance over a newly extended term
 */
export const restructureLoan = async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { loanId } = req.params;
    const { new_term_months, reason, grace_days = 0 } = req.body;

    if (!new_term_months || parseInt(new_term_months, 10) < 1) {
      return res.status(400).json({ error: 'Valid new_term_months is required.' });
    }
    if (!reason || reason.trim().length < 5) {
      return res.status(400).json({ error: 'A valid restructuring justification reason is required.' });
    }

    const termNum = parseInt(new_term_months, 10);

    await client.query('BEGIN');

    // 1. Fetch loan and product
    const loanRes = await client.query(
      `SELECT l.*, lp.interest_rate, lp.calculation_method,
              COALESCE(l.branch_id, c.branch_id) AS effective_branch_id
       FROM loans l 
       JOIN clients c ON l.client_id = c.id
       JOIN loan_products lp ON l.product_id = lp.id 
       WHERE l.id = $1 FOR UPDATE OF l;`,
      [loanId]
    );

    if (loanRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Loan not found.' });
    }
    const loan = loanRes.rows[0];
    if (!checkRecordBranchAccess(req, res, loan.effective_branch_id, 'loan')) {
      await client.query('ROLLBACK');
      return;
    }

    if (!['disbursed', 'active', 'restructured'].includes(loan.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Cannot restructure loan in '${loan.status}' status.` });
    }

    // 2. Calculate remaining balance
    const repRes = await client.query(
      'SELECT COALESCE(SUM(amount), 0) AS total_repaid FROM repayments WHERE loan_id = $1;',
      [loanId]
    );
    const totalRepaid = Number(repRes.rows[0].total_repaid || 0);
    const remainingBalance = Math.max(0, Number(loan.total_repayable) - totalRepaid);

    if (remainingBalance <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Loan is already fully repaid.' });
    }

    // 3. Delete unpaid future schedules
    await client.query(
      `DELETE FROM loan_schedules 
       WHERE loan_id = $1 AND (status IN ('overdue', 'pending') OR amount_paid = 0);`,
      [loanId]
    );

    // 4. Generate new restructured schedule for the remaining balance
    const monthlyInstallment = round2(remainingBalance / termNum);
    const startDate = new Date();
    startDate.setDate(startDate.getDate() + Number(grace_days || 0));

    for (let i = 1; i <= termNum; i++) {
      const dueDate = new Date(startDate);
      dueDate.setMonth(dueDate.getMonth() + i);

      // In last installment adjust rounding cents
      const isLast = i === termNum;
      const installmentAmount = isLast
        ? round2(remainingBalance - (monthlyInstallment * (termNum - 1)))
        : monthlyInstallment;

      const pDue = round2(installmentAmount * 0.85); // approximate principal/interest split
      const iDue = round2(installmentAmount - pDue);

      await client.query(
        `INSERT INTO loan_schedules (
          loan_id, installment_no, due_date, principal_due, interest_due, total_due, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'pending');`,
        [loanId, i, dueDate.toISOString().split('T')[0], pDue, iDue, installmentAmount]
      );
    }

    // 5. Update loan record
    const updateRes = await client.query(
      `UPDATE loans
       SET is_restructured = true,
           status = 'restructured',
           previous_term_months = COALESCE(previous_term_months, term_months),
           term_months = $1,
           restructure_reason = $2,
           restructured_at = CURRENT_TIMESTAMP,
           restructured_by = $3
       WHERE id = $4
       RETURNING *;`,
      [termNum, reason.trim(), req.user.id, loanId]
    );

    const restructuredLoan = updateRes.rows[0];

    // Audit log
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'RESTRUCTURE_LOAN',
      'loans',
      loanId,
      {
        previous_term: loan.term_months,
        new_term: termNum,
        remaining_balance: remainingBalance,
        reason: reason.trim(),
      },
      clientIp
    );

    await client.query('COMMIT');

    return res.status(200).json({
      message: `Loan successfully restructured over ${termNum} new months.`,
      loan: restructuredLoan,
      remaining_balance: remainingBalance,
      new_monthly_installment: monthlyInstallment,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
};

export default {
  getParReport,
  logRecoveryAction,
  getRecoveryActions,
  getDemandNotice,
  restructureLoan,
};
