import { query, pool } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { getCache, setCache, invalidateCache } from '../utils/cache.js';
import { getBranchScope, requireAssignedBranch, checkRecordBranchAccess } from '../middleware/auth.js';

/**
 * Utility to round numbers safely to 2 decimal places
 */
const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

/**
 * Helper to compute installment due dates (1 month apart starting from today)
 */
const getDueDate = (startDate, monthIndex) => {
  const d = new Date(startDate);
  d.setMonth(d.getMonth() + monthIndex);
  return d.toISOString().split('T')[0];
};

/**
 * 1. Create a new Loan Product
 * Constraint: Admin only
 */
export const createLoanProduct = async (req, res, next) => {
  try {
    const {
      name,
      description,
      interest_rate,
      calculation_method,
      term_months,
      min_amount,
      max_amount,
      penalty_rate = 2.0,
      grace_period_days = 3,
    } = req.body;

    if (!name || interest_rate === undefined || !calculation_method || !term_months || !min_amount || !max_amount) {
      return res.status(400).json({
        error: 'name, interest_rate, calculation_method, term_months, min_amount, and max_amount are required.',
      });
    }

    if (!['flat', 'declining'].includes(calculation_method)) {
      return res.status(400).json({
        error: "calculation_method must be either 'flat' or 'declining'.",
      });
    }

    if (Number(min_amount) > Number(max_amount)) {
      return res.status(400).json({
        error: 'min_amount cannot be greater than max_amount.',
      });
    }

    const insertText = `
      INSERT INTO loan_products (
        name, description, interest_rate, calculation_method, term_months,
        min_amount, max_amount, penalty_rate, grace_period_days, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
      RETURNING *;
    `;

    const values = [
      name.trim(),
      description ? description.trim() : null,
      Number(interest_rate),
      calculation_method,
      parseInt(term_months, 10),
      Number(min_amount),
      Number(max_amount),
      Number(penalty_rate),
      parseInt(grace_period_days, 10),
    ];

    const result = await query(insertText, values);
    const newProduct = result.rows[0];
    invalidateCache('products:');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'CREATE_LOAN_PRODUCT',
      'loan_products',
      newProduct.id,
      { name: newProduct.name, method: newProduct.calculation_method },
      clientIp
    );

    return res.status(201).json({
      message: 'Loan product created successfully',
      product: newProduct,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 2. Get all Loan Products
 */
export const getLoanProducts = async (req, res, next) => {
  try {
    const cached = getCache('products:active');
    if (cached) {
      return res.status(200).json({ products: cached });
    }
    const result = await query(
      'SELECT * FROM loan_products WHERE is_active = true ORDER BY name ASC'
    );
    setCache('products:active', result.rows, 60_000);
    return res.status(200).json({ products: result.rows });
  } catch (err) {
    next(err);
  }
};

/**
 * 3. Apply for a Loan with Financial Appraisal, DTI, Collateral & Guarantors
 * Constraint: Atomic DB transaction (BEGIN/COMMIT)
 */
export const applyForLoan = async (req, res, next) => {
  const dbClient = await pool.connect();

  try {
    const {
      client_id,
      product_id,
      principal,
      purpose,
      business_description,
      monthly_business_income = 0,
      monthly_other_income = 0,
      monthly_expenses = 0,
      existing_loan_obligations = 0,
      collateral, // { type, description, estimated_value, location, photo_url }
      guarantors = [], // [ { guarantor_number, full_name, phone, national_id, monthly_income, relationship } ]
    } = req.body;

    if (!client_id || !product_id || !principal) {
      return res.status(400).json({
        error: 'client_id, product_id, and principal amount are required.',
      });
    }

    const principalNum = round2(principal);
    if (principalNum <= 0) {
      return res.status(400).json({ error: 'Principal amount must be greater than zero.' });
    }

    // Check client and enforce branch access
    const clientCheck = await dbClient.query(
      'SELECT id, first_name, last_name, is_active, branch_id FROM clients WHERE id = $1',
      [client_id]
    );

    if (clientCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }
    const borrower = clientCheck.rows[0];
    if (!checkRecordBranchAccess(req, res, borrower.branch_id, 'client')) return;
    if (!borrower.is_active) {
      return res.status(400).json({ error: 'Client account is inactive.' });
    }

    // Check loan product
    const productCheck = await dbClient.query(
      'SELECT * FROM loan_products WHERE id = $1 AND is_active = true',
      [product_id]
    );

    if (productCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Active loan product not found.' });
    }

    const product = productCheck.rows[0];

    // Validate principal limits
    if (principalNum < Number(product.min_amount) || principalNum > Number(product.max_amount)) {
      return res.status(400).json({
        error: `Principal amount must be between ${product.min_amount} and ${product.max_amount}.`,
      });
    }

    const rate = Number(product.interest_rate);
    const n = parseInt(product.term_months, 10);
    const method = product.calculation_method;

    let totalInterest = 0;
    let totalRepayable = 0;
    const scheduleItems = [];
    const today = new Date();

    if (method === 'flat') {
      // Flat Rate: interest = principal * (rate / 100) * term_months
      totalInterest = round2(principalNum * (rate / 100) * n);
      totalRepayable = round2(principalNum + totalInterest);

      const baseMonthlyPrincipal = round2(principalNum / n);
      const baseMonthlyInterest = round2(totalInterest / n);

      let accumulatedPrincipal = 0;
      let accumulatedInterest = 0;

      for (let i = 1; i <= n; i++) {
        let principalDue = baseMonthlyPrincipal;
        let interestDue = baseMonthlyInterest;

        if (i === n) {
          principalDue = round2(principalNum - accumulatedPrincipal);
          interestDue = round2(totalInterest - accumulatedInterest);
        } else {
          accumulatedPrincipal = round2(accumulatedPrincipal + principalDue);
          accumulatedInterest = round2(accumulatedInterest + interestDue);
        }

        const totalDue = round2(principalDue + interestDue);
        const dueDate = getDueDate(today, i);

        scheduleItems.push({
          installment_no: i,
          due_date: dueDate,
          principal_due: principalDue,
          interest_due: interestDue,
          total_due: totalDue,
        });
      }
    } else if (method === 'declining') {
      const r = (rate / 100) / 12;

      let emi = 0;
      if (r === 0) {
        emi = principalNum / n;
      } else {
        const factor = Math.pow(1 + r, n);
        emi = round2((principalNum * r * factor) / (factor - 1));
      }

      let remainingPrincipal = principalNum;
      let calculatedTotalInterest = 0;

      for (let i = 1; i <= n; i++) {
        const interestDue = round2(remainingPrincipal * r);
        let principalDue = round2(emi - interestDue);

        if (i === n || principalDue > remainingPrincipal) {
          principalDue = remainingPrincipal;
        }

        const totalDue = round2(principalDue + interestDue);
        calculatedTotalInterest = round2(calculatedTotalInterest + interestDue);
        remainingPrincipal = round2(remainingPrincipal - principalDue);

        const dueDate = getDueDate(today, i);

        scheduleItems.push({
          installment_no: i,
          due_date: dueDate,
          principal_due: principalDue,
          interest_due: interestDue,
          total_due: totalDue,
        });
      }

      totalInterest = calculatedTotalInterest;
      totalRepayable = round2(principalNum + totalInterest);
    }

    // Auto-calculate Debt-to-Income (DTI) ratio
    const busIncome = Number(monthly_business_income) || 0;
    const othIncome = Number(monthly_other_income) || 0;
    const totalIncome = busIncome + othIncome;

    const monthlyExp = Number(monthly_expenses) || 0;
    const existOblig = Number(existing_loan_obligations) || 0;
    const estInstallment = scheduleItems[0]?.total_due || round2(totalRepayable / n);
    const totalMonthlyDebt = monthlyExp + existOblig + estInstallment;

    let dtiRatio = 0;
    if (totalIncome > 0) {
      dtiRatio = round2((totalMonthlyDebt / totalIncome) * 100);
    }

    // High-value check: Vision Fund business rules mandate BM approval for loans > 50,000 ETB
    const requiresBmApproval = principalNum > 50000;
    const loanCode = `LN-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    // Begin Database Transaction
    await dbClient.query('BEGIN');

    // 1. Insert into loans table (inherit client's branch_id)
    const insertLoanQuery = `
      INSERT INTO loans (
        client_id, branch_id, product_id, loan_code, principal, interest_amount, total_repayable,
        status, purpose, business_description, monthly_business_income, monthly_other_income,
        monthly_expenses, existing_loan_obligations, dti_ratio, requires_bm_approval,
        applied_by, applied_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, $10, $11, $12, $13, $14, $15, $16, NOW())
      RETURNING *;
    `;

    const loanResult = await dbClient.query(insertLoanQuery, [
      client_id,
      borrower.branch_id || null,
      product_id,
      loanCode,
      principalNum,
      totalInterest,
      totalRepayable,
      purpose || 'Business Loan',
      business_description || null,
      busIncome,
      othIncome,
      monthlyExp,
      existOblig,
      dtiRatio,
      requiresBmApproval,
      req.user.id,
    ]);

    const newLoan = loanResult.rows[0];

    // 2. Insert schedule rows
    const insertedSchedules = [];
    for (const item of scheduleItems) {
      const scheduleQuery = `
        INSERT INTO loan_schedules (
          loan_id, installment_no, due_date, principal_due, interest_due,
          total_due, amount_paid, penalty_accrued, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, 0, 0, 'pending')
        RETURNING *;
      `;

      const scheduleRes = await dbClient.query(scheduleQuery, [
        newLoan.id,
        item.installment_no,
        item.due_date,
        item.principal_due,
        item.interest_due,
        item.total_due,
      ]);

      insertedSchedules.push(scheduleRes.rows[0]);
    }

    // 3. Insert Collateral if provided
    let insertedCollateral = null;
    if (collateral && collateral.type) {
      const colRes = await dbClient.query(
        `INSERT INTO collaterals (
          loan_id, type, description, estimated_value, location, photo_url, verified_by, verified_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
        RETURNING *;`,
        [
          newLoan.id,
          collateral.type,
          collateral.description || null,
          Number(collateral.estimated_value) || 0,
          collateral.location || null,
          collateral.photo_url || null,
          req.user.id,
        ]
      );
      insertedCollateral = colRes.rows[0];
    }

    // 4. Insert Guarantors if provided
    const insertedGuarantors = [];
    if (Array.isArray(guarantors)) {
      for (let idx = 0; idx < guarantors.length; idx++) {
        const g = guarantors[idx];
        if (g.full_name && g.phone) {
          const gRes = await dbClient.query(
            `INSERT INTO loan_guarantors (
              loan_id, guarantor_number, full_name, phone, national_id, monthly_income, relationship
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *;`,
            [
              newLoan.id,
              g.guarantor_number || (idx + 1),
              g.full_name,
              g.phone,
              g.national_id || 'N/A',
              Number(g.monthly_income) || 0,
              g.relationship || 'Relative',
            ]
          );
          insertedGuarantors.push(gRes.rows[0]);
        }
      }
    }

    // 5. Insert notification
    await dbClient.query(
      `INSERT INTO notifications (client_id, type, message, status)
       VALUES ($1, 'LOAN_APPLICATION', $2, 'sent')`,
      [
        client_id,
        `Your loan application ${loanCode} for ETB ${principalNum.toLocaleString()} has been submitted for review.`,
      ]
    );

    // Commit Transaction
    await dbClient.query('COMMIT');

    // Record audit event
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'APPLY_LOAN',
      'loans',
      newLoan.id,
      {
        loan_code: loanCode,
        client_id,
        principal: principalNum,
        dti_ratio: dtiRatio,
        requires_bm_approval: requiresBmApproval,
      },
      clientIp
    );

    return res.status(201).json({
      message: 'Loan application submitted successfully and sent to Branch Credit Committee (BCC)',
      loan: newLoan,
      collateral: insertedCollateral,
      guarantors: insertedGuarantors,
      schedules: insertedSchedules,
    });
  } catch (err) {
    await dbClient.query('ROLLBACK');
    next(err);
  } finally {
    dbClient.release();
  }
};

/**
 * 4. BCC Review Loan (Approve <= 50,000 ETB, Escalate > 50,000 ETB, Request Info, Reject)
 * Constraint: Roles: 'bcc', 'admin', 'manager'
 */

export const bccReviewLoan = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action, remarks } = req.body;

    // Validate action
    if (!['approve', 'reject', 'more_info_required'].includes(action)) {
      return res.status(400).json({
        error: "Action must be 'approve', 'reject', or 'more_info_required'.",
      });
    }

    // Find loan with effective branch_id
    const checkRes = await query(
      `SELECT l.*, COALESCE(l.branch_id, c.branch_id) AS effective_branch_id
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       WHERE l.id = $1`,
      [id]
    );

    if (checkRes.rows.length === 0) {
      return res.status(404).json({
        error: 'Loan not found.',
      });
    }

    const currentLoan = checkRes.rows[0];
    if (!checkRecordBranchAccess(req, res, currentLoan.effective_branch_id, 'loan')) return;

    // Validate current loan status
    if (
      currentLoan.status !== 'pending' &&
      currentLoan.status !== 'more_info_required'
    ) {
      return res.status(400).json({
        error: `Cannot review loan in '${currentLoan.status}' status.`,
      });
    }

    let nextStatus = currentLoan.status;
    let bccStatus = action;
    let message = '';

    // Determine review outcome
    if (action === 'approve') {
      if (currentLoan.requires_bm_approval) {
        // High-value loan: BCC endorses and forwards to Branch Manager
        nextStatus = 'pending';
        bccStatus = 'approved';

        message =
          'Loan endorsed by BCC and escalated to Branch Manager for high-value approval.';
      } else {
        // Standard loan: BCC approves
        nextStatus = 'approved';
        bccStatus = 'approved';

        message =
          'Loan approved by Branch Credit Committee and ready for disbursement.';
      }
    } else if (action === 'reject') {
      nextStatus = 'rejected';
      bccStatus = 'rejected';

      message = 'Loan rejected by Branch Credit Committee.';
    } else if (action === 'more_info_required') {
      nextStatus = 'more_info_required';
      bccStatus = 'more_info_required';

      message = 'Loan returned to Loan Officer for additional information.';
    }

    // Update loan
    const updateQuery = `
      UPDATE loans
      SET
        status = $1,
        bcc_status = $2,
        bcc_reviewed_by = $3,
        bcc_reviewed_at = NOW(),
        bcc_remarks = $4,
        approved_by = CASE
          WHEN $1::text = 'approved' THEN $3
          ELSE approved_by
        END,
        approved_at = CASE
          WHEN $1::text = 'approved' THEN NOW()
          ELSE approved_at
        END
      WHERE id = $5
      RETURNING *;
    `;

  
const result = await query(
  `
    UPDATE loans
    SET
      status = $1,
      bcc_status = $2,
      bcc_reviewed_by = $3,
      bcc_reviewed_at = NOW(),
      bcc_remarks = $4,
      approved_by = $5,
      approved_at = $6
    WHERE id = $7
    RETURNING *;
  `,
  [
    nextStatus,
    bccStatus,
    req.user.id,
    remarks || null,
    nextStatus === 'approved' ? req.user.id : currentLoan.approved_by,
    nextStatus === 'approved' ? new Date() : currentLoan.approved_at,
    id,
  ]
);

const updatedLoan = result.rows[0];


    // Notify client
    await query(
      `INSERT INTO notifications
        (client_id, type, message, status)
       VALUES ($1, 'LOAN_BCC_REVIEW', $2, 'sent')`,
      [
        updatedLoan.client_id,
        `Update on loan application: ${message}`,
      ]
    );

    // Audit log
    const clientIp =
      req.headers['x-forwarded-for'] ||
      req.socket.remoteAddress ||
      req.ip;

    await logAudit(
      req.user.id,
      'BCC_REVIEW_LOAN',
      'loans',
      id,
      {
        action,
        remarks,
        next_status: nextStatus,
      },
      clientIp
    );

    return res.status(200).json({
      message,
      loan: updatedLoan,
    });

  } catch (err) {
    next(err);
  }
};


/**
 * 5. Branch Manager Review (High-Value Approval, Restructure, Write-off)
 * Constraint: Roles: 'manager', 'admin'
 */
export const bmReviewLoan = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action, remarks } = req.body;

    if (!['approve', 'reject', 'more_info_required', 'restructure', 'write_off'].includes(action)) {
      return res.status(400).json({
        error: "Action must be 'approve', 'reject', 'more_info_required', 'restructure', or 'write_off'.",
      });
    }

    const checkRes = await query(
      `SELECT l.*, COALESCE(l.branch_id, c.branch_id) AS effective_branch_id
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       WHERE l.id = $1`,
      [id]
    );
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Loan not found.' });
    }

    const currentLoan = checkRes.rows[0];
    if (!checkRecordBranchAccess(req, res, currentLoan.effective_branch_id, 'loan')) return;
    let nextStatus = currentLoan.status;
    let bmStatus = action;
    let message = '';

    if (action === 'approve') {
      nextStatus = 'approved';
      bmStatus = 'approved';
      message = 'High-value loan approved by Branch Manager. Ready for disbursement.';
    } else if (action === 'reject') {
      nextStatus = 'rejected';
      bmStatus = 'rejected';
      message = 'Loan rejected by Branch Manager.';
    } else if (action === 'more_info_required') {
      nextStatus = 'more_info_required';
      bmStatus = 'more_info_required';
      message = 'Loan returned to Loan Officer by Branch Manager for additional documentation.';
    } else if (action === 'restructure') {
      nextStatus = 'restructured';
      bmStatus = 'restructured';
      message = 'Loan terms restructured by Branch Manager.';
    } else if (action === 'write_off') {
      nextStatus = 'written_off';
      bmStatus = 'written_off';
      message = 'Loan written off by Branch Manager.';
    }

    const updateQuery = `
      UPDATE loans
      SET status = $1,
          bm_status = $2,
          bm_reviewed_by = $3,
          bm_reviewed_at = NOW(),
          bm_remarks = $4,
          approved_by = CASE WHEN $1 = 'approved' THEN $3 ELSE approved_by END,
          approved_at = CASE WHEN $1 = 'approved' THEN NOW() ELSE approved_at END
      WHERE id = $5
      RETURNING *;
    `;

    const result = await query(updateQuery, [
      nextStatus,
      bmStatus,
      req.user.id,
      remarks || null,
      id,
    ]);

    const updatedLoan = result.rows[0];

    // Notification
    await query(
      `INSERT INTO notifications (client_id, type, message, status)
       VALUES ($1, 'LOAN_BM_REVIEW', $2, 'sent')`,
      [
        updatedLoan.client_id,
        `Branch Manager decision on loan: ${message}`,
      ]
    );

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'BM_REVIEW_LOAN',
      'loans',
      id,
      { action, remarks, next_status: nextStatus },
      clientIp
    );

    return res.status(200).json({
      message,
      loan: updatedLoan,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 6. Disburse Loan
 * Constraint: Cashier or Admin
 */
export const disburseLoan = async (req, res, next) => {
  try {
    const { id } = req.params;

    const checkRes = await query(
      `SELECT l.*, COALESCE(l.branch_id, c.branch_id) AS effective_branch_id
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       WHERE l.id = $1`,
      [id]
    );
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Loan not found.' });
    }

    const currentLoan = checkRes.rows[0];
    if (!checkRecordBranchAccess(req, res, currentLoan.effective_branch_id, 'loan')) return;
    if (currentLoan.status !== 'approved') {
      return res.status(400).json({
        error: `Cannot disburse loan with status '${currentLoan.status}'. Must be 'approved'.`,
      });
    }

    const updateQuery = `
      UPDATE loans
      SET status = 'disbursed',
          disbursed_by = $1,
          disbursed_at = NOW()
      WHERE id = $2
      RETURNING *;
    `;

    const result = await query(updateQuery, [req.user.id, id]);
    const disbursedLoan = result.rows[0];

    // Fetch client and product name for receipt
    const extraRes = await query(
      `SELECT c.first_name, c.last_name, c.national_id, c.account_number, lp.name AS product_name
       FROM clients c
       JOIN loans l ON l.client_id = c.id
       JOIN loan_products lp ON l.product_id = lp.id
       WHERE l.id = $1`,
      [id]
    );
    const clientData = extraRes.rows[0];
    const receiptNumber = `DISB-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    // Generate disbursement notification
    await query(
      `INSERT INTO notifications (client_id, type, message, status)
       VALUES ($1, 'DISBURSEMENT', $2, 'sent')`,
      [
        disbursedLoan.client_id,
        `Your loan of ETB ${Number(disbursedLoan.principal).toLocaleString()} has been disbursed in cash. Receipt: ${receiptNumber}. Thank you!`,
      ]
    );

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'DISBURSE_LOAN',
      'loans',
      id,
      { status: 'disbursed', amount: disbursedLoan.principal, receipt_number: receiptNumber },
      clientIp
    );

    return res.status(200).json({
      message: 'Loan disbursed successfully in cash',
      loan: disbursedLoan,
      receipt: {
        receipt_number: receiptNumber,
        transaction_type: 'Loan Cash Disbursement',
        client_name: `${clientData?.first_name || ''} ${clientData?.last_name || ''}`,
        national_id: clientData?.national_id || '—',
        account_number: clientData?.account_number || '—',
        loan_id: disbursedLoan.id,
        loan_code: disbursedLoan.loan_code || `LN-${disbursedLoan.id.slice(0, 8)}`,
        product_name: clientData?.product_name || 'Loan',
        amount_disbursed: Number(disbursedLoan.principal),
        total_repayable: Number(disbursedLoan.total_repayable),
        payment_method: 'Cash',
        payment_date: new Date().toISOString(),
        disbursed_by_name: req.user.full_name || 'Branch Cashier',
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 7. Get Loans with filters
 */
export const getLoans = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { isAdmin, branchId } = getBranchScope(req);
    const { status, client_id, product_id, applied_by, search } = req.query;

    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (!isAdmin) {
      whereClause += ` AND COALESCE(l.branch_id, c.branch_id) = $${paramIndex++}`;
      params.push(branchId);
    } else if (branchId) {
      whereClause += ` AND COALESCE(l.branch_id, c.branch_id) = $${paramIndex++}`;
      params.push(branchId);
    }

    if (status) {
      whereClause += ` AND l.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (client_id) {
      whereClause += ` AND l.client_id = $${paramIndex}`;
      params.push(client_id);
      paramIndex++;
    }

    if (product_id) {
      whereClause += ` AND l.product_id = $${paramIndex}`;
      params.push(product_id);
      paramIndex++;
    }

    if (applied_by) {
      whereClause += ` AND l.applied_by = $${paramIndex}`;
      params.push(applied_by);
      paramIndex++;
    }

    if (search) {
      whereClause += ` AND (
        c.first_name ILIKE $${paramIndex} OR 
        c.last_name ILIKE $${paramIndex} OR 
        c.national_id ILIKE $${paramIndex} OR
        c.account_number ILIKE $${paramIndex} OR
        l.loan_code ILIKE $${paramIndex}
      )`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const offset = (page - 1) * limit;

    const baseJoins = `
      FROM loans l
      JOIN clients c ON l.client_id = c.id
      JOIN loan_products lp ON l.product_id = lp.id
      LEFT JOIN users u_app ON l.applied_by = u_app.id
      LEFT JOIN users u_apr ON l.approved_by = u_apr.id
      LEFT JOIN users u_dis ON l.disbursed_by = u_dis.id
      LEFT JOIN users u_bcc ON l.bcc_reviewed_by = u_bcc.id
      LEFT JOIN users u_bm ON l.bm_reviewed_by = u_bm.id
      ${whereClause}
    `;

    const selectFields = `
      SELECT 
        l.*,
        c.first_name,
        c.last_name,
        c.national_id,
        c.account_number,
        c.phone,
        lp.name AS product_name,
        lp.calculation_method,
        lp.interest_rate,
        u_app.full_name AS applied_by_name,
        u_apr.full_name AS approved_by_name,
        u_dis.full_name AS disbursed_by_name,
        u_bcc.full_name AS bcc_reviewed_by_name,
        u_bm.full_name AS bm_reviewed_by_name
    `;

    if (hasPagination) {
      const countQuery = `SELECT COUNT(*) FROM loans l JOIN clients c ON l.client_id = c.id ${whereClause};`;
      const dataQuery = `
        ${selectFields}
        ${baseJoins}
        ORDER BY l.applied_at DESC
        LIMIT $${paramIndex} OFFSET $${paramIndex + 1};
      `;
      const [countRes, dataRes] = await Promise.all([
        query(countQuery, params),
        query(dataQuery, [...params, limit, offset]),
      ]);
      const total = parseInt(countRes.rows[0].count, 10);
      return res.status(200).json({
        count: dataRes.rows.length,
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit) || 1,
        loans: dataRes.rows,
      });
    }

    const selectQuery = `
      ${selectFields}
      ${baseJoins}
      ORDER BY l.applied_at DESC;
    `;

    const result = await query(selectQuery, params);

    return res.status(200).json({
      count: result.rows.length,
      loans: result.rows,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 8. Get Loan by ID (including schedule array, repayments, collaterals, and guarantors)
 */
export const getLoanById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const loanRes = await query(
      `SELECT 
        l.*,
        c.first_name,
        c.last_name,
        c.national_id,
        c.account_number,
        c.phone,
        c.email,
        COALESCE(l.branch_id, c.branch_id) AS effective_branch_id,
        lp.name AS product_name,
        lp.calculation_method,
        lp.interest_rate,
        lp.term_months,
        lp.penalty_rate,
        lp.grace_period_days,
        u_app.full_name AS applied_by_name,
        u_apr.full_name AS approved_by_name,
        u_dis.full_name AS disbursed_by_name,
        u_bcc.full_name AS bcc_reviewed_by_name,
        u_bm.full_name AS bm_reviewed_by_name
       FROM loans l
       JOIN clients c ON l.client_id = c.id
       JOIN loan_products lp ON l.product_id = lp.id
       LEFT JOIN users u_app ON l.applied_by = u_app.id
       LEFT JOIN users u_apr ON l.approved_by = u_apr.id
       LEFT JOIN users u_dis ON l.disbursed_by = u_dis.id
       LEFT JOIN users u_bcc ON l.bcc_reviewed_by = u_bcc.id
       LEFT JOIN users u_bm ON l.bm_reviewed_by = u_bm.id
       WHERE l.id = $1`,
      [id]
    );

    if (loanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Loan not found.' });
    }

    const loan = loanRes.rows[0];
    if (!checkRecordBranchAccess(req, res, loan.effective_branch_id, 'loan')) return;

    // Fetch schedules, repayments, collaterals, and guarantors in parallel
    const [scheduleRes, repaymentsRes, collateralRes, guarantorRes] = await Promise.all([
      query(
        `SELECT * FROM loan_schedules 
         WHERE loan_id = $1 
         ORDER BY installment_no ASC`,
        [id]
      ),
      query(
        `SELECT r.*, u.full_name AS received_by_name 
         FROM repayments r
         LEFT JOIN users u ON r.received_by = u.id
         WHERE r.loan_id = $1 
         ORDER BY r.created_at DESC`,
        [id]
      ),
      query(
        `SELECT * FROM collaterals WHERE loan_id = $1 ORDER BY created_at ASC`,
        [id]
      ),
      query(
        `SELECT * FROM loan_guarantors WHERE loan_id = $1 ORDER BY guarantor_number ASC`,
        [id]
      ),
    ]);

    return res.status(200).json({
      loan,
      schedules: scheduleRes.rows,
      repayments: repaymentsRes.rows,
      collaterals: collateralRes.rows,
      guarantors: guarantorRes.rows,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 9. Legacy Loan Approval & Rejection aliases for backward compatibility
 */
export const approveLoan = bccReviewLoan;
export const rejectLoan = async (req, res, next) => {
  req.body.action = 'reject';
  return bccReviewLoan(req, res, next);
};

export const updateLoanProduct = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, interest_rate, calculation_method, term_months, min_amount, max_amount, penalty_rate, grace_period_days } = req.body;

    const result = await query(
      `UPDATE loan_products 
       SET name = $1, interest_rate = $2, calculation_method = $3, term_months = $4, min_amount = $5, max_amount = $6, penalty_rate = $7, grace_period_days = $8
       WHERE id = $9 RETURNING *`,
      [name, Number(interest_rate), calculation_method, parseInt(term_months), Number(min_amount), Number(max_amount), Number(penalty_rate), parseInt(grace_period_days), id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Product not found.' });
    invalidateCache('products:');
    res.status(200).json({ message: 'Product updated', product: result.rows[0] });
  } catch (err) { next(err); }
};

export const deleteLoanProduct = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE loan_products SET is_active = false WHERE id = $1 RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Product not found.' });
    invalidateCache('products:');
    res.status(200).json({ message: 'Product deactivated', product: result.rows[0] });
  } catch (err) { next(err); }
};

export default {
  createLoanProduct,
  getLoanProducts,
  applyForLoan,
  bccReviewLoan,
  bmReviewLoan,
  approveLoan,
  rejectLoan,
  disburseLoan,
  getLoans,
  getLoanById,
  updateLoanProduct,
  deleteLoanProduct,
};
