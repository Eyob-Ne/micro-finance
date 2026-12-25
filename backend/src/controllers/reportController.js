import { query } from '../config/db.js';
import { getBranchScope, requireAssignedBranch } from '../middleware/auth.js';

const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

/**
 * 1. Dashboard Executive KPI Stats (branch-scoped for non-admin; optional ?branch_id= for admin)
 */
export const getDashboardStats = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { branchId } = getBranchScope(req);
    const params = branchId ? [branchId] : [];
    const clientBranch = branchId ? 'AND c.branch_id = $1' : '';
    const loanBranch = branchId ? 'AND COALESCE(l.branch_id, c.branch_id) = $1' : '';

    const [disbursedRes, overdueRes, savingsRes, clientsRes, repaymentsRes] = await Promise.all([
      query(
        `SELECT 
          COALESCE(SUM(l.principal), 0) AS total_disbursed_amount,
          COUNT(CASE WHEN l.status = 'disbursed' THEN 1 END) AS active_loans_count,
          COUNT(*) AS total_loans_count
         FROM loans l
         JOIN clients c ON l.client_id = c.id
         WHERE l.status IN ('disbursed', 'closed') ${loanBranch};`,
        params
      ),
      query(
        `SELECT 
          COALESCE(SUM((ls.total_due + ls.penalty_accrued) - ls.amount_paid), 0) AS total_overdue_amount,
          COUNT(DISTINCT l.id) AS overdue_loans_count,
          COUNT(ls.id) AS overdue_schedules_count
         FROM loan_schedules ls
         JOIN loans l ON ls.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         WHERE l.status = 'disbursed'
           AND (ls.status = 'overdue' OR (ls.due_date < CURRENT_DATE AND ls.status != 'paid'))
           ${loanBranch};`,
        params
      ),
      query(
        `SELECT 
          COALESCE(SUM(sa.balance), 0) AS total_savings_balance,
          COUNT(sa.id) AS total_savings_accounts
         FROM savings_accounts sa
         JOIN clients c ON sa.client_id = c.id
         WHERE 1=1 ${clientBranch};`,
        params
      ),
      query(
        `SELECT 
          COUNT(*) AS total_clients,
          COUNT(CASE WHEN c.is_active = true THEN 1 END) AS active_clients
         FROM clients c
         WHERE 1=1 ${clientBranch};`,
        params
      ),
      query(
        `SELECT COALESCE(SUM(r.amount), 0) AS total_repayments_collected
         FROM repayments r
         JOIN loans l ON r.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         WHERE 1=1 ${loanBranch};`,
        params
      ),
    ]);

    return res.status(200).json({
      total_disbursed_amount: round2(disbursedRes.rows[0].total_disbursed_amount),
      active_loans_count: parseInt(disbursedRes.rows[0].active_loans_count, 10),
      total_loans_count: parseInt(disbursedRes.rows[0].total_loans_count, 10),
      total_overdue_amount: round2(overdueRes.rows[0].total_overdue_amount),
      overdue_loans_count: parseInt(overdueRes.rows[0].overdue_loans_count, 10),
      total_savings_balance: round2(savingsRes.rows[0].total_savings_balance),
      total_savings_accounts: parseInt(savingsRes.rows[0].total_savings_accounts, 10),
      total_clients: parseInt(clientsRes.rows[0].total_clients, 10),
      active_clients: parseInt(clientsRes.rows[0].active_clients, 10),
      total_repayments_collected: round2(repaymentsRes.rows[0].total_repayments_collected),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 2. Loan Portfolio Distribution Report
 */
export const getLoanPortfolioReport = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { branchId } = getBranchScope(req);
    const params = branchId ? [branchId] : [];
    const loanBranchWhere = branchId ? 'WHERE COALESCE(l.branch_id, c.branch_id) = $1' : '';
    const loanJoinFilter = branchId ? 'AND COALESCE(l.branch_id, c.branch_id) = $1' : '';

    const [statusRes, productRes] = await Promise.all([
      query(
        `SELECT 
          l.status,
          COUNT(*) AS count,
          COALESCE(SUM(l.principal), 0) AS total_principal,
          COALESCE(SUM(l.interest_amount), 0) AS total_interest,
          COALESCE(SUM(l.total_repayable), 0) AS total_repayable
         FROM loans l
         JOIN clients c ON l.client_id = c.id
         ${loanBranchWhere}
         GROUP BY l.status
         ORDER BY count DESC;`,
        params
      ),
      query(
        `SELECT 
          lp.id AS product_id,
          lp.name AS product_name,
          lp.calculation_method,
          lp.interest_rate,
          COUNT(l.id) AS loans_count,
          COALESCE(SUM(l.principal), 0) AS total_principal,
          COALESCE(SUM(l.total_repayable), 0) AS total_repayable
         FROM loan_products lp
         LEFT JOIN (
           SELECT l.*
           FROM loans l
           JOIN clients c ON l.client_id = c.id
           WHERE 1=1 ${loanJoinFilter}
         ) l ON lp.id = l.product_id
         GROUP BY lp.id
         ORDER BY total_principal DESC;`,
        params
      ),
    ]);

    return res.status(200).json({
      by_status: statusRes.rows.map((r) => ({
        ...r,
        count: parseInt(r.count, 10),
        total_principal: round2(r.total_principal),
        total_interest: round2(r.total_interest),
        total_repayable: round2(r.total_repayable),
      })),
      by_product: productRes.rows.map((r) => ({
        ...r,
        loans_count: parseInt(r.loans_count, 10),
        total_principal: round2(r.total_principal),
        total_repayable: round2(r.total_repayable),
      })),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 3. Repayment Schedule Report (Overdue, Due Today, Upcoming 7 Days)
 */
export const getRepaymentScheduleReport = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { branchId } = getBranchScope(req);
    const params = branchId ? [branchId] : [];
    const loanBranch = branchId ? 'AND COALESCE(l.branch_id, c.branch_id) = $1' : '';

    const [dueTodayRes, upcomingRes, overdueRes] = await Promise.all([
      query(
        `SELECT 
          ls.*,
          c.id AS client_id,
          c.first_name,
          c.last_name,
          c.phone,
          c.national_id,
          c.account_number,
          lp.name AS product_name
         FROM loan_schedules ls
         JOIN loans l ON ls.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         JOIN loan_products lp ON l.product_id = lp.id
         WHERE l.status = 'disbursed'
           AND ls.due_date = CURRENT_DATE
           AND ls.status != 'paid'
           ${loanBranch}
         ORDER BY ls.total_due DESC;`,
        params
      ),
      query(
        `SELECT 
          ls.*,
          c.id AS client_id,
          c.first_name,
          c.last_name,
          c.phone,
          c.national_id,
          c.account_number,
          lp.name AS product_name
         FROM loan_schedules ls
         JOIN loans l ON ls.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         JOIN loan_products lp ON l.product_id = lp.id
         WHERE l.status = 'disbursed'
           AND ls.due_date > CURRENT_DATE
           AND ls.due_date <= (CURRENT_DATE + INTERVAL '7 days')
           AND ls.status != 'paid'
           ${loanBranch}
         ORDER BY ls.due_date ASC;`,
        params
      ),
      query(
        `SELECT 
          ls.*,
          c.id AS client_id,
          c.first_name,
          c.last_name,
          c.phone,
          c.national_id,
          c.account_number,
          lp.name AS product_name,
          (CURRENT_DATE - ls.due_date) AS days_overdue
         FROM loan_schedules ls
         JOIN loans l ON ls.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         JOIN loan_products lp ON l.product_id = lp.id
         WHERE l.status = 'disbursed'
           AND (ls.status = 'overdue' OR ls.due_date < CURRENT_DATE)
           AND ls.status != 'paid'
           ${loanBranch}
         ORDER BY ls.due_date ASC;`,
        params
      ),
    ]);

    return res.status(200).json({
      due_today: {
        count: dueTodayRes.rows.length,
        total_amount: round2(dueTodayRes.rows.reduce((acc, r) => acc + (Number(r.total_due) - Number(r.amount_paid)), 0)),
        items: dueTodayRes.rows,
      },
      upcoming_7_days: {
        count: upcomingRes.rows.length,
        total_amount: round2(upcomingRes.rows.reduce((acc, r) => acc + (Number(r.total_due) - Number(r.amount_paid)), 0)),
        items: upcomingRes.rows,
      },
      overdue: {
        count: overdueRes.rows.length,
        total_amount: round2(overdueRes.rows.reduce((acc, r) => acc + ((Number(r.total_due) + Number(r.penalty_accrued)) - Number(r.amount_paid)), 0)),
        items: overdueRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 4. Collection Performance Report
 */
export const getCollectionReport = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { branchId } = getBranchScope(req);
    const params = branchId ? [branchId] : [];
    const loanBranch = branchId ? 'AND COALESCE(l.branch_id, c.branch_id) = $1' : '';

    const [todayRes, weekRes, monthRes, methodsRes, dailyTrendRes] = await Promise.all([
      query(
        `SELECT COALESCE(SUM(r.amount), 0) AS total, COUNT(*) AS count 
         FROM repayments r
         JOIN loans l ON r.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         WHERE DATE(r.created_at) = CURRENT_DATE ${loanBranch};`,
        params
      ),
      query(
        `SELECT COALESCE(SUM(r.amount), 0) AS total, COUNT(*) AS count 
         FROM repayments r
         JOIN loans l ON r.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         WHERE r.created_at >= date_trunc('week', CURRENT_DATE) ${loanBranch};`,
        params
      ),
      query(
        `SELECT COALESCE(SUM(r.amount), 0) AS total, COUNT(*) AS count 
         FROM repayments r
         JOIN loans l ON r.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         WHERE r.created_at >= date_trunc('month', CURRENT_DATE) ${loanBranch};`,
        params
      ),
      query(
        `SELECT 
          r.payment_method, 
          COUNT(*) AS count, 
          COALESCE(SUM(r.amount), 0) AS total 
         FROM repayments r
         JOIN loans l ON r.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         WHERE 1=1 ${loanBranch}
         GROUP BY r.payment_method 
         ORDER BY total DESC;`,
        params
      ),
      query(
        `SELECT 
          DATE(r.created_at) AS date,
          COUNT(*) AS transactions_count,
          COALESCE(SUM(r.amount), 0) AS total_collected
         FROM repayments r
         JOIN loans l ON r.loan_id = l.id
         JOIN clients c ON l.client_id = c.id
         WHERE r.created_at >= (CURRENT_DATE - INTERVAL '14 days') ${loanBranch}
         GROUP BY DATE(r.created_at)
         ORDER BY DATE(r.created_at) ASC;`,
        params
      ),
    ]);

    return res.status(200).json({
      summary: {
        today: {
          total: round2(todayRes.rows[0].total),
          count: parseInt(todayRes.rows[0].count, 10),
        },
        this_week: {
          total: round2(weekRes.rows[0].total),
          count: parseInt(weekRes.rows[0].count, 10),
        },
        this_month: {
          total: round2(monthRes.rows[0].total),
          count: parseInt(monthRes.rows[0].count, 10),
        },
      },
      by_payment_method: methodsRes.rows.map((r) => ({
        method: r.payment_method || 'other',
        count: parseInt(r.count, 10),
        total: round2(r.total),
      })),
      daily_trend: dailyTrendRes.rows.map((r) => ({
        date: r.date.toISOString().split('T')[0],
        count: parseInt(r.transactions_count, 10),
        total: round2(r.total_collected),
      })),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 5. Loan Officer Performance Report
 */
export const getLoanOfficerPerformance = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;
    const { isAdmin, branchId } = getBranchScope(req);
    const params = branchId ? [branchId] : [];
    const userBranchFilter = branchId
      ? (isAdmin ? 'AND u.branch_id = $1' : `AND u.branch_id = $1 AND u.role != 'admin'`)
      : '';

    const performanceQuery = `
      SELECT 
        u.id AS user_id,
        u.full_name,
        u.email,
        u.role,
        u.branch_id,
        b.branch_name,
        COUNT(l.id) AS total_loans_originated,
        COUNT(CASE WHEN l.status = 'approved' THEN 1 END) AS approved_count,
        COUNT(CASE WHEN l.status IN ('disbursed', 'closed') THEN 1 END) AS disbursed_count,
        COUNT(CASE WHEN l.status = 'rejected' THEN 1 END) AS rejected_count,
        COALESCE(SUM(CASE WHEN l.status IN ('disbursed', 'closed') THEN l.principal ELSE 0 END), 0) AS total_disbursed_principal,
        COALESCE(SUM(CASE WHEN l.status IN ('disbursed', 'closed') THEN l.interest_amount ELSE 0 END), 0) AS total_interest_generated
      FROM users u
      LEFT JOIN branches b ON u.branch_id = b.id
      LEFT JOIN loans l ON l.applied_by = u.id
      WHERE u.role IN ('loan_officer', 'manager', 'admin') ${userBranchFilter}
      GROUP BY u.id, b.branch_name
      ORDER BY total_disbursed_principal DESC;
    `;

    const result = await query(performanceQuery, params);

    return res.status(200).json({
      officers: result.rows.map((r) => ({
        ...r,
        total_loans_originated: parseInt(r.total_loans_originated, 10),
        approved_count: parseInt(r.approved_count, 10),
        disbursed_count: parseInt(r.disbursed_count, 10),
        rejected_count: parseInt(r.rejected_count, 10),
        total_disbursed_principal: round2(r.total_disbursed_principal),
        total_interest_generated: round2(r.total_interest_generated),
      })),
    });
  } catch (err) {
    next(err);
  }
};

export default {
  getDashboardStats,
  getLoanPortfolioReport,
  getRepaymentScheduleReport,
  getCollectionReport,
  getLoanOfficerPerformance,
};
