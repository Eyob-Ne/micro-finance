import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';

async function migratePhase6() {
  console.log('>>> RUNNING PHASE 6 MIGRATION: CLIENT ACCOUNT NUMBERS & DB INDEX OPTIMIZATION <<<\n');

  try {
    // 1. Add account_number column to clients (nullable first for safe backfill)
    console.log('[1/5] Ensuring clients.account_number column exists...');
    await query(`
      ALTER TABLE clients
      ADD COLUMN IF NOT EXISTS account_number VARCHAR(12);
    `);

    // 2. Preserve existing data: backfill any client missing a valid 8-12 digit account_number
    console.log('[2/5] Inspecting existing clients and backfilling missing account numbers...');
    const existingNumsRes = await query(`
      SELECT account_number FROM clients
      WHERE account_number IS NOT NULL AND account_number ~ '^[0-9]{8,12}$';
    `);
    const usedNumbers = new Set(existingNumsRes.rows.map((r) => r.account_number));

    const clientsToBackfill = await query(`
      SELECT id, first_name, last_name, account_number
      FROM clients
      WHERE account_number IS NULL OR account_number !~ '^[0-9]{8,12}$'
      ORDER BY created_at ASC, id ASC;
    `);

    let seq = 10000001;
    let backfilledCount = 0;
    for (const c of clientsToBackfill.rows) {
      while (usedNumbers.has(String(seq))) {
        seq++;
      }
      const nextNum = String(seq);
      usedNumbers.add(nextNum);
      await query(`UPDATE clients SET account_number = $1 WHERE id = $2;`, [nextNum, c.id]);
      backfilledCount++;
      seq++;
    }
    console.log(`  -> Backfilled ${backfilledCount} existing client(s) with 8-digit account numbers.`);

    // 3. Enforce NOT NULL, format check (8-12 digits only), and UNIQUE on clients.account_number
    console.log('[3/5] Applying NOT NULL, format CHECK, and UNIQUE constraint on clients.account_number...');
    await query(`
      ALTER TABLE clients ALTER COLUMN account_number SET NOT NULL;
      ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_account_number_format_check;
      ALTER TABLE clients ADD CONSTRAINT clients_account_number_format_check CHECK (account_number ~ '^[0-9]{8,12}$');
      ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_account_number_key;
      ALTER TABLE clients ADD CONSTRAINT clients_account_number_key UNIQUE (account_number);
    `);

    // 4. Unify savings_accounts.account_number with clients.account_number (single source of truth)
    console.log('[4/5] Synchronizing savings_accounts.account_number with clients.account_number...');
    const syncRes = await query(`
      UPDATE savings_accounts sa
      SET account_number = c.account_number
      FROM clients c
      WHERE sa.client_id = c.id
        AND (sa.account_number IS DISTINCT FROM c.account_number);
    `);
    console.log(`  -> Synchronized ${syncRes.rowCount} savings account(s) to their client's unified account number.`);

    // 5. Add high-priority PostgreSQL indexes for search & query performance
    console.log('[5/5] Creating PostgreSQL performance indexes...');

    let hasTrgm = false;
    try {
      await query(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
      hasTrgm = true;
      console.log('  -> pg_trgm extension enabled for fast ILIKE substring search.');
    } catch (extErr) {
      console.log('  -> pg_trgm unavailable, using standard B-tree indexes:', extErr.message);
    }

    const indexStatements = [
      // Clients
      `CREATE INDEX IF NOT EXISTS idx_clients_account_number ON clients (account_number);`,
      `CREATE INDEX IF NOT EXISTS idx_clients_active_created ON clients (is_active, created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_clients_phone ON clients (phone);`,
      `CREATE INDEX IF NOT EXISTS idx_clients_branch_id ON clients (branch_id);`,
      `CREATE INDEX IF NOT EXISTS idx_clients_user_id ON clients (user_id);`,
      `CREATE INDEX IF NOT EXISTS idx_clients_created_at_desc ON clients (created_at DESC);`,

      // Users
      `CREATE INDEX IF NOT EXISTS idx_users_active_created ON users (is_active, created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);`,
      `CREATE INDEX IF NOT EXISTS idx_users_branch_id ON users (branch_id);`,
      `CREATE INDEX IF NOT EXISTS idx_users_client_id ON users (client_id);`,

      // Loans
      `CREATE INDEX IF NOT EXISTS idx_loans_applied_at_desc ON loans (applied_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_loans_status_applied ON loans (status, applied_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_loans_applied_by ON loans (applied_by);`,
      `CREATE INDEX IF NOT EXISTS idx_loans_product_id ON loans (product_id);`,
      `CREATE INDEX IF NOT EXISTS idx_loans_branch_id ON loans (branch_id);`,
      `CREATE INDEX IF NOT EXISTS idx_loans_loan_code ON loans (loan_code);`,

      // Loan Schedules (critical for overdue, due today, PAR, and FIFO allocation)
      `CREATE INDEX IF NOT EXISTS idx_loan_schedules_loan_installment ON loan_schedules (loan_id, installment_no ASC);`,
      `CREATE INDEX IF NOT EXISTS idx_loan_schedules_status_due ON loan_schedules (status, due_date);`,

      // Repayments
      `CREATE INDEX IF NOT EXISTS idx_repayments_created_at_desc ON repayments (created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_repayments_received_date ON repayments (received_by, created_at);`,
      `CREATE INDEX IF NOT EXISTS idx_repayments_receipt_number ON repayments (receipt_number);`,

      // Savings
      `CREATE INDEX IF NOT EXISTS idx_savings_accounts_number ON savings_accounts (account_number);`,
      `CREATE INDEX IF NOT EXISTS idx_savings_tx_account_created ON savings_transactions (account_id, created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_savings_tx_recorded_created ON savings_transactions (recorded_by, created_at);`,

      // Audit logs
      `CREATE INDEX IF NOT EXISTS idx_audit_logs_created_desc ON audit_logs (created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);`,
      `CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity);`,

      // Reconciliations, Collaterals, Guarantors, Notifications
      `CREATE INDEX IF NOT EXISTS idx_teller_rec_teller_date ON teller_reconciliations (teller_id, reconciliation_date);`,
      `CREATE INDEX IF NOT EXISTS idx_teller_rec_status_date ON teller_reconciliations (status, reconciliation_date DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_collaterals_loan_id ON collaterals (loan_id);`,
      `CREATE INDEX IF NOT EXISTS idx_loan_guarantors_loan_id ON loan_guarantors (loan_id);`,
      `CREATE INDEX IF NOT EXISTS idx_notifications_client_created ON notifications (client_id, created_at DESC);`,
    ];

    if (hasTrgm) {
      indexStatements.push(
        `CREATE INDEX IF NOT EXISTS idx_clients_first_name_trgm ON clients USING gin (first_name gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_clients_last_name_trgm ON clients USING gin (last_name gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_clients_phone_trgm ON clients USING gin (phone gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_clients_national_id_trgm ON clients USING gin (national_id gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_clients_account_num_trgm ON clients USING gin (account_number gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_users_full_name_trgm ON users USING gin (full_name gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_users_email_trgm ON users USING gin (email gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_loans_loan_code_trgm ON loans USING gin (loan_code gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_audit_logs_action_trgm ON audit_logs USING gin (action gin_trgm_ops);`
      );
    }

    for (const stmt of indexStatements) {
      await query(stmt);
    }

    console.log(`  -> Verified/created ${indexStatements.length} database indexes.`);
    console.log('\n>>> PHASE 6 MIGRATION COMPLETED SUCCESSFULLY! <<<');
  } catch (err) {
    console.error('❌ Phase 6 Migration failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migratePhase6();
