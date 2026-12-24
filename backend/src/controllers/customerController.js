import { query } from '../config/db.js';

const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

/**
 * Get Customer Self-Service Portal Overview
 * Role: customer
 */
export const getCustomerPortalData = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const userEmail = req.user.email;

    // 1. Locate the linked client record
    const clientRes = await query(
      `SELECT 
         c.*,
         b.branch_name, b.branch_code, b.phone AS branch_phone, b.email AS branch_email,
         CONCAT_WS(', ', b.woreda, b.zone, b.region) AS branch_address
       FROM clients c
       LEFT JOIN branches b ON c.branch_id = b.id
       WHERE c.user_id = $1 
          OR c.id = (SELECT client_id FROM users WHERE id = $1)
          OR (c.email IS NOT NULL AND LOWER(c.email) = LOWER($2))
       LIMIT 1;`,
      [userId, userEmail]
    );

    if (clientRes.rows.length === 0) {
      return res.status(404).json({
        error: 'No client profile is linked to your user account. Please contact branch staff.',
      });
    }

    const client = clientRes.rows[0];
    const clientId = client.id;
    const unifiedAccountNumber = client.account_number;

    // 2. Run Savings Account, Loans, and Repayment History in parallel
    const [savingsAccRes, loansRes, repaymentsRes] = await Promise.all([
      query(
        `SELECT id, account_number, balance, created_at
         FROM savings_accounts
         WHERE client_id = $1
         LIMIT 1;`,
        [clientId]
      ),
      query(
        `SELECT 
           l.id,
           l.loan_code,
           l.principal,
           l.interest_amount,
           l.total_repayable,
           l.status,
           l.purpose,
           l.applied_at,
           l.approved_at,
           l.disbursed_at,
           l.is_restructured,
           COALESCE(l.term_months, lp.term_months) AS term_months,
           lp.name AS product_name,
           lp.interest_rate,
           lp.calculation_method,
           COALESCE(rep.total_paid, 0) AS total_paid,
           ROUND(l.total_repayable - COALESCE(rep.total_paid, 0), 2) AS remaining_balance
         FROM loans l
         JOIN loan_products lp ON l.product_id = lp.id
         LEFT JOIN (
           SELECT loan_id, SUM(amount) AS total_paid
           FROM repayments
           GROUP BY loan_id
         ) rep ON l.id = rep.loan_id
         WHERE l.client_id = $1
         ORDER BY COALESCE(l.applied_at, l.disbursed_at) DESC;`,
        [clientId]
      ),
      query(
        `SELECT 
           r.id,
           r.loan_id,
           l.loan_code,
           r.amount,
           r.payment_method,
           r.receipt_number,
           r.principal_paid,
           r.interest_paid,
           r.penalty_paid,
           r.created_at,
           lp.name AS product_name
         FROM repayments r
         JOIN loans l ON r.loan_id = l.id
         JOIN loan_products lp ON l.product_id = lp.id
         WHERE l.client_id = $1
         ORDER BY r.created_at DESC
         LIMIT 20;`,
        [clientId]
      ),
    ]);

    let savings = null;
    if (savingsAccRes.rows.length > 0) {
      const acc = savingsAccRes.rows[0];
      const txRes = await query(
        `SELECT id, type, amount, balance_after, receipt_number, payment_method, created_at
         FROM savings_transactions
         WHERE account_id = $1
         ORDER BY created_at DESC
         LIMIT 15;`,
        [acc.id]
      );

      savings = {
        account_id: acc.id,
        account_number: unifiedAccountNumber || acc.account_number || `SAV-${acc.id.substring(0, 8).toUpperCase()}`,
        balance: round2(acc.balance),
        transactions: txRes.rows.map((t) => ({
          ...t,
          amount: round2(t.amount),
          balance_after: round2(t.balance_after),
        })),
      };
    }

    const loansList = loansRes.rows.map((l) => ({
      ...l,
      principal: round2(l.principal),
      total_repayable: round2(l.total_repayable),
      total_paid: round2(l.total_paid),
      remaining_balance: round2(Math.max(0, Number(l.remaining_balance))),
    }));

    // Find the primary active loan
    const activeLoan = loansList.find((l) => ['disbursed', 'active', 'restructured'].includes(l.status)) || null;

    let activeLoanSchedules = [];
    let nextInstallment = null;

    if (activeLoan) {
      const schedRes = await query(
        `SELECT 
           id, installment_no, due_date, principal_due, interest_due, total_due,
           amount_paid, penalty_accrued, status,
           CURRENT_DATE - due_date AS days_overdue
         FROM loan_schedules
         WHERE loan_id = $1
         ORDER BY installment_no ASC;`,
        [activeLoan.id]
      );

      activeLoanSchedules = schedRes.rows.map((s) => ({
        ...s,
        principal_due: round2(s.principal_due),
        interest_due: round2(s.interest_due),
        total_due: round2(s.total_due),
        amount_paid: round2(s.amount_paid),
        penalty_accrued: round2(s.penalty_accrued),
        remaining_due: round2((Number(s.total_due) + Number(s.penalty_accrued)) - Number(s.amount_paid)),
      }));

      // Next pending or overdue installment
      nextInstallment = activeLoanSchedules.find((s) => s.status !== 'paid' && s.remaining_due > 0) || null;
    }

    return res.status(200).json({
      client: {
        id: client.id,
        name: `${client.first_name} ${client.last_name}`,
        account_number: unifiedAccountNumber,
        client_code: client.client_code || `CL-${client.id.substring(0, 6).toUpperCase()}`,
        national_id: client.national_id,
        phone: client.phone,
        email: client.email,
        branch_name: client.branch_name,
        branch_code: client.branch_code,
        branch_phone: client.branch_phone,
        branch_address: client.branch_address,
        business_type: client.business_type,
        address: client.address,
      },
      savings,
      active_loan: activeLoan,
      next_installment: nextInstallment,
      active_loan_schedules: activeLoanSchedules,
      all_loans: loansList,
      repayments_history: repaymentsRes.rows.map((r) => ({
        ...r,
        amount: round2(r.amount),
        principal_paid: round2(r.principal_paid),
        interest_paid: round2(r.interest_paid),
        penalty_paid: round2(r.penalty_paid),
      })),
    });
  } catch (err) {
    next(err);
  }
};

export default {
  getCustomerPortalData,
};
