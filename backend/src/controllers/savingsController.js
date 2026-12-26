import { query, pool } from '../config/db.js';
import { logAudit } from '../utils/audit.js';
import { requireAssignedBranch } from '../middleware/auth.js';

const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

/**
 * 0. Dedicated Backend-Powered Client Search for Savings Transactions
 * - Searches across ALL branches so visiting clients can be served anywhere.
 * - Never returns the entire client table when search is empty.
 * - Uses parameterized SQL with pagination/limit and lightweight projection.
 */
export const searchClientsForSavings = async (req, res, next) => {
  try {
    if (!requireAssignedBranch(req, res)) return;

    const search = req.query.search ? String(req.query.search).trim() : '';
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 25);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const offset = (page - 1) * limit;

    if (!search || search.length < 1) {
      return res.status(200).json({
        total: 0,
        page,
        limit,
        total_pages: 1,
        clients: [],
      });
    }

    const pattern = `%${search}%`;
    const whereClause = `
      WHERE (
        c.account_number ILIKE $1 OR
        c.first_name ILIKE $1 OR
        c.last_name ILIKE $1 OR
        (c.first_name || ' ' || c.last_name) ILIKE $1 OR
        c.phone ILIKE $1 OR
        c.national_id ILIKE $1
      )
    `;

    const [countRes, dataRes] = await Promise.all([
      query(`SELECT COUNT(*) FROM clients c ${whereClause};`, [pattern]),
      query(
        `SELECT 
           c.id,
           c.first_name,
           c.last_name,
           c.phone,
           c.national_id,
           COALESCE(c.account_number, sa.account_number) AS account_number,
           c.is_active,
           c.branch_id,
           b.branch_name,
           b.branch_code,
           sa.id AS savings_account_id,
           COALESCE(sa.balance, 0) AS savings_balance
         FROM clients c
         LEFT JOIN savings_accounts sa ON sa.client_id = c.id
         LEFT JOIN branches b ON c.branch_id = b.id
         ${whereClause}
         ORDER BY
           CASE
             WHEN c.account_number = $2 THEN 0
             WHEN c.national_id = $2 THEN 1
             WHEN c.phone = $2 THEN 2
             ELSE 3
           END,
           c.first_name ASC,
           c.last_name ASC
         LIMIT $3 OFFSET $4;`,
        [pattern, search, limit, offset]
      ),
    ]);

    const total = parseInt(countRes.rows[0].count, 10);

    return res.status(200).json({
      total,
      page,
      limit,
      total_pages: Math.max(1, Math.ceil(total / limit)),
      clients: dataRes.rows,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 1. Open a Savings Account for a Client
 */
export const openAccount = async (req, res, next) => {
  try {
    const { client_id } = req.body;

    if (!client_id) {
      return res.status(400).json({ error: 'client_id is required.' });
    }

    // Check client exists and retrieve unified account_number + branch_id
    const clientRes = await query(
      'SELECT id, first_name, last_name, account_number, branch_id, is_active FROM clients WHERE id = $1',
      [client_id]
    );
    if (clientRes.rows.length === 0) {
      return res.status(404).json({ error: 'Client not found.' });
    }

    const clientRow = clientRes.rows[0];
    if (!requireAssignedBranch(req, res)) return;
    if (!clientRow.is_active) {
      return res.status(400).json({ error: 'Cannot open savings account for an inactive client.' });
    }

    // Check if account already exists
    const existing = await query('SELECT * FROM savings_accounts WHERE client_id = $1', [client_id]);
    if (existing.rows.length > 0) {
      return res.status(200).json({
        message: 'Client already has an active savings account.',
        account: {
          ...existing.rows[0],
          account_number: clientRow.account_number || existing.rows[0].account_number,
        },
      });
    }

    const insertText = `
      INSERT INTO savings_accounts (client_id, account_number, balance, created_at)
      VALUES ($1, $2, 0, NOW())
      RETURNING *;
    `;

    const result = await query(insertText, [client_id, clientRow.account_number]);
    const newAccount = result.rows[0];

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'OPEN_SAVINGS_ACCOUNT',
      'savings_accounts',
      newAccount.id,
      { client_id },
      clientIp
    );

    return res.status(201).json({
      message: 'Savings account opened successfully',
      account: newAccount,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 2. Deposit into Savings Account
 * Constraint: Atomic DB transaction
 */
export const deposit = async (req, res, next) => {
  const dbClient = await pool.connect();

  try {
    const { account_id, amount, payment_method = 'cash' } = req.body;

    if (!account_id || amount === undefined) {
      return res.status(400).json({ error: 'account_id and amount are required.' });
    }

    const depositAmount = round2(amount);
    if (depositAmount <= 0) {
      return res.status(400).json({ error: 'Deposit amount must be greater than zero.' });
    }

    await dbClient.query('BEGIN');

    // Pessimistic lock on savings account and verify branch access
    const accountRes = await dbClient.query(
      `SELECT sa.*, c.branch_id, c.first_name, c.last_name, c.national_id, c.account_number AS client_account_number
       FROM savings_accounts sa
       JOIN clients c ON sa.client_id = c.id
       WHERE sa.id = $1 FOR UPDATE OF sa;`,
      [account_id]
    );

    if (accountRes.rows.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(404).json({ error: 'Savings account not found.' });
    }

    const account = accountRes.rows[0];
    if (!requireAssignedBranch(req, res)) {
      await dbClient.query('ROLLBACK');
      return;
    }
    const newBalance = round2(Number(account.balance) + depositAmount);

    // Update account balance
    const updateRes = await dbClient.query(
      'UPDATE savings_accounts SET balance = $1 WHERE id = $2 RETURNING *;',
      [newBalance, account_id]
    );
    const updatedAccount = updateRes.rows[0];

    const receiptNumber = `SAV-DEP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    // Record transaction
    const txQuery = `
      INSERT INTO savings_transactions (
        account_id, type, amount, payment_method, balance_after, recorded_by, receipt_number, created_at
      )
      VALUES ($1, 'deposit', $2, $3, $4, $5, $6, NOW())
      RETURNING *;
    `;
    const txRes = await dbClient.query(txQuery, [
      account_id,
      depositAmount,
      payment_method,
      newBalance,
      req.user.id,
      receiptNumber,
    ]);
    const transaction = txRes.rows[0];

    // Fetch client details
    const clRes = await dbClient.query(
      `SELECT c.first_name, c.last_name, c.national_id, c.account_number 
       FROM clients c 
       JOIN savings_accounts sa ON sa.client_id = c.id 
       WHERE sa.id = $1`,
      [account_id]
    );
    const clientData = clRes.rows[0];

    await dbClient.query('COMMIT');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'SAVINGS_DEPOSIT',
      'savings_transactions',
      transaction.id,
      {
        account_id,
        account_number: clientData?.account_number || account.account_number,
        amount: depositAmount,
        balance_after: newBalance,
        payment_method,
        receipt_number: receiptNumber,
      },
      clientIp
    );

    return res.status(200).json({
      message: 'Deposit completed successfully',
      account: updatedAccount,
      transaction,
      receipt: {
        receipt_number: receiptNumber,
        transaction_type: 'Savings Cash Deposit',
        client_name: `${clientData?.first_name || ''} ${clientData?.last_name || ''}`,
        national_id: clientData?.national_id || '—',
        account_number: clientData?.account_number || account.account_number || '—',
        account_id: account_id,
        amount: depositAmount,
        balance_before: Number(account.balance),
        balance_after: newBalance,
        payment_method,
        payment_date: new Date().toISOString(),
        teller_name: req.user.full_name || 'Branch Teller',
      },
    });
  } catch (err) {
    await dbClient.query('ROLLBACK');
    next(err);
  } finally {
    dbClient.release();
  }
};

/**
 * 3. Withdraw from Savings Account
 * Constraint: Atomic DB transaction, sufficient balance verification
 */
export const withdraw = async (req, res, next) => {
  const dbClient = await pool.connect();

  try {
    const { account_id, amount, payment_method = 'cash' } = req.body;

    if (!account_id || amount === undefined) {
      return res.status(400).json({ error: 'account_id and amount are required.' });
    }

    const withdrawAmount = round2(amount);
    if (withdrawAmount <= 0) {
      return res.status(400).json({ error: 'Withdrawal amount must be greater than zero.' });
    }

    await dbClient.query('BEGIN');

    // Pessimistic lock on savings account and verify branch access
    const accountRes = await dbClient.query(
      `SELECT sa.*, c.branch_id, c.first_name, c.last_name, c.national_id, c.account_number AS client_account_number
       FROM savings_accounts sa
       JOIN clients c ON sa.client_id = c.id
       WHERE sa.id = $1 FOR UPDATE OF sa;`,
      [account_id]
    );

    if (accountRes.rows.length === 0) {
      await dbClient.query('ROLLBACK');
      return res.status(404).json({ error: 'Savings account not found.' });
    }

    const account = accountRes.rows[0];
    if (!requireAssignedBranch(req, res)) {
      await dbClient.query('ROLLBACK');
      return;
    }
    const currentBalance = round2(Number(account.balance));

    if (currentBalance < withdrawAmount) {
      await dbClient.query('ROLLBACK');
      return res.status(400).json({
        error: `Insufficient savings balance. Available balance: ${currentBalance}, Requested: ${withdrawAmount}`,
      });
    }

    const newBalance = round2(currentBalance - withdrawAmount);

    // Update account balance
    const updateRes = await dbClient.query(
      'UPDATE savings_accounts SET balance = $1 WHERE id = $2 RETURNING *;',
      [newBalance, account_id]
    );
    const updatedAccount = updateRes.rows[0];

    const receiptNumber = `SAV-WTH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    // Record transaction
    const txQuery = `
      INSERT INTO savings_transactions (
        account_id, type, amount, payment_method, balance_after, recorded_by, receipt_number, created_at
      )
      VALUES ($1, 'withdrawal', $2, $3, $4, $5, $6, NOW())
      RETURNING *;
    `;
    const txRes = await dbClient.query(txQuery, [
      account_id,
      withdrawAmount,
      payment_method,
      newBalance,
      req.user.id,
      receiptNumber,
    ]);
    const transaction = txRes.rows[0];

    // Fetch client details
    const clRes = await dbClient.query(
      `SELECT c.first_name, c.last_name, c.national_id, c.account_number 
       FROM clients c 
       JOIN savings_accounts sa ON sa.client_id = c.id 
       WHERE sa.id = $1`,
      [account_id]
    );
    const clientData = clRes.rows[0];

    await dbClient.query('COMMIT');

    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip;
    await logAudit(
      req.user.id,
      'SAVINGS_WITHDRAWAL',
      'savings_transactions',
      transaction.id,
      {
        account_id,
        account_number: clientData?.account_number || account.account_number,
        amount: withdrawAmount,
        balance_after: newBalance,
        payment_method,
        receipt_number: receiptNumber,
      },
      clientIp
    );

    return res.status(200).json({
      message: 'Withdrawal completed successfully',
      account: updatedAccount,
      transaction,
      receipt: {
        receipt_number: receiptNumber,
        transaction_type: 'Savings Cash Withdrawal',
        client_name: `${clientData?.first_name || ''} ${clientData?.last_name || ''}`,
        national_id: clientData?.national_id || '—',
        account_number: clientData?.account_number || account.account_number || '—',
        account_id: account_id,
        amount: withdrawAmount,
        balance_before: currentBalance,
        balance_after: newBalance,
        payment_method,
        payment_date: new Date().toISOString(),
        teller_name: req.user.full_name || 'Branch Teller',
      },
    });
  } catch (err) {
    await dbClient.query('ROLLBACK');
    next(err);
  } finally {
    dbClient.release();
  }
};

/**
 * 4. Get Savings Account and Recent Transactions for a Client
 */
export const getAccountByClient = async (req, res, next) => {
  try {
    const { clientId } = req.params;

    const accountRes = await query(
      `SELECT sa.*, 
              COALESCE(c.account_number, sa.account_number) AS account_number,
              c.account_number AS client_account_number,
              c.branch_id,
              c.first_name, c.last_name, c.national_id, c.phone 
       FROM savings_accounts sa
       JOIN clients c ON sa.client_id = c.id
       WHERE sa.client_id = $1`,
      [clientId]
    );

    if (accountRes.rows.length === 0) {
      return res.status(404).json({ error: 'No savings account found for this client.' });
    }

    const account = accountRes.rows[0];
    if (!requireAssignedBranch(req, res)) return;

    // Fetch recent 20 transactions (supports optional search)
    const search = req.query.search ? req.query.search.trim() : '';
    let txWhere = 'WHERE st.account_id = $1';
    const txParams = [account.id];
    if (search) {
      txWhere += ` AND (st.receipt_number ILIKE $2 OR st.type ILIKE $2 OR st.payment_method ILIKE $2)`;
      txParams.push(`%${search}%`);
    }

    const txRes = await query(
      `SELECT st.*, u.full_name AS recorded_by_name
       FROM savings_transactions st
       LEFT JOIN users u ON st.recorded_by = u.id
       ${txWhere}
       ORDER BY st.created_at DESC
       LIMIT 50;`,
      txParams
    );

    return res.status(200).json({
      account,
      recent_transactions: txRes.rows,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * 5. Get Paginated Transaction History for an Account (with backend search)
 */
export const getTransactionHistory = async (req, res, next) => {
  try {
    const { accountId } = req.params;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 15, 1), 100);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const offset = (page - 1) * limit;
    const search = req.query.search ? req.query.search.trim() : '';
    const txType = req.query.type ? req.query.type.trim() : '';

    // Verify account exists and enforce branch access
    const accountCheck = await query(
      `SELECT sa.id, c.branch_id
       FROM savings_accounts sa
       JOIN clients c ON sa.client_id = c.id
       WHERE sa.id = $1`,
      [accountId]
    );
    if (accountCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Savings account not found.' });
    }
    if (!requireAssignedBranch(req, res)) return;

    let whereClause = 'WHERE st.account_id = $1';
    const params = [accountId];
    let i = 2;

    if (search) {
      whereClause += ` AND (st.receipt_number ILIKE $${i} OR st.type ILIKE $${i} OR st.payment_method ILIKE $${i})`;
      params.push(`%${search}%`);
      i++;
    }
    if (txType) {
      whereClause += ` AND st.type = $${i++}`;
      params.push(txType);
    }

    const [countRes, txRes] = await Promise.all([
      query(`SELECT COUNT(*) FROM savings_transactions st ${whereClause}`, params),
      query(
        `SELECT st.*, u.full_name AS recorded_by_name
         FROM savings_transactions st
         LEFT JOIN users u ON st.recorded_by = u.id
         ${whereClause}
         ORDER BY st.created_at DESC
         LIMIT $${i++} OFFSET $${i++};`,
        [...params, limit, offset]
      ),
    ]);
    const total = parseInt(countRes.rows[0].count, 10);

    return res.status(200).json({
      total,
      page,
      limit,
      total_pages: Math.ceil(total / limit) || 1,
      transactions: txRes.rows,
    });
  } catch (err) {
    next(err);
  }
};

export default {
  searchClientsForSavings,
  openAccount,
  deposit,
  withdraw,
  getAccountByClient,
  getTransactionHistory,
};
