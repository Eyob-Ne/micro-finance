import dotenv from 'dotenv';
dotenv.config();
import { query, pool } from '../src/config/db.js';

async function migratePhase7() {
  console.log('>>> RUNNING PHASE 7 MIGRATION: BRANCH-BASED USER & ROLE MANAGEMENT <<<\n');

  try {
    // 1. Create roles table
    console.log('[1/6] Creating roles table...');
    await query(`
      CREATE TABLE IF NOT EXISTS roles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(50) NOT NULL UNIQUE,
        display_name VARCHAR(100) NOT NULL,
        description TEXT,
        is_system BOOLEAN NOT NULL DEFAULT false,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // 2. Seed existing 6 system roles (idempotent)
    console.log('[2/6] Seeding existing system roles...');
    const seedRoles = [
      ['admin', 'System Admin', 'Full organization-wide control over branches, roles, users, and audit logs', true],
      ['manager', 'Branch Manager', 'Manages daily operations, high-value approvals, and reports for one assigned branch', true],
      ['loan_officer', 'Loan Officer', 'Registers clients, submits loan applications, and tracks arrears for one assigned branch', true],
      ['cashier', 'Cashier / Teller', 'Processes repayments, disbursements, savings, and EOD reconciliation for one assigned branch', true],
      ['bcc', 'Branch Credit Committee', 'Reviews and approves loans within limit for one assigned branch', true],
      ['customer', 'Customer / Borrower', 'Self-service portal access to own accounts, loans, and receipts', true],
    ];

    for (const [name, displayName, description, isSystem] of seedRoles) {
      await query(
        `INSERT INTO roles (name, display_name, description, is_system, is_active)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (name) DO NOTHING;`,
        [name, displayName, description, isSystem]
      );
    }

    // 3. Ensure every existing users.role exists in roles table, then replace CHECK with FK
    console.log('[3/6] Linking users.role to roles(name) foreign key...');
    const unknownRoles = await query(`
      SELECT DISTINCT role FROM users WHERE role NOT IN (SELECT name FROM roles);
    `);
    for (const row of unknownRoles.rows) {
      await query(
        `INSERT INTO roles (name, display_name, description, is_system, is_active)
         VALUES ($1, $2, 'Legacy migrated role', false, true)
         ON CONFLICT (name) DO NOTHING;`,
        [row.role, row.role]
      );
    }

    await query(`
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_fkey;
      ALTER TABLE users ADD CONSTRAINT users_role_fkey
        FOREIGN KEY (role) REFERENCES roles(name) ON UPDATE CASCADE ON DELETE RESTRICT;
    `);

    // 4. Add branches.manager_id FK referencing users(id)
    console.log('[4/6] Adding branches.manager_id foreign key...');
    await query(`
      ALTER TABLE branches
      ADD COLUMN IF NOT EXISTS manager_id UUID REFERENCES users(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_branches_manager_id ON branches (manager_id);
      CREATE INDEX IF NOT EXISTS idx_branches_status ON branches (status);
    `);

    // Sync manager_id for any branch that already has a single active manager user assigned to it
    await query(`
      UPDATE branches b
      SET manager_id = sub.user_id,
          manager_name = sub.full_name
      FROM (
        SELECT DISTINCT ON (branch_id) branch_id, id AS user_id, full_name
        FROM users
        WHERE role = 'manager' AND is_active = true AND branch_id IS NOT NULL
        ORDER BY branch_id, created_at ASC
      ) sub
      WHERE b.id = sub.branch_id AND b.manager_id IS NULL;
    `);

    // 5. Clear branch_id on System Admin accounts (organization-wide access)
    console.log('[5/6] Setting organization-wide scope (branch_id = NULL) for System Admin accounts...');
    const adminUpdate = await query(`
      UPDATE users SET branch_id = NULL WHERE role = 'admin' AND branch_id IS NOT NULL;
    `);
    console.log(`  -> Updated ${adminUpdate.rowCount} admin account(s) to organization-wide scope.`);

    // 6. Safely backfill loans.branch_id from client.branch_id where missing
    console.log('[6/6] Backfilling missing loans.branch_id from clients.branch_id...');
    const loanBackfill = await query(`
      UPDATE loans l
      SET branch_id = c.branch_id
      FROM clients c
      WHERE l.client_id = c.id
        AND l.branch_id IS NULL
        AND c.branch_id IS NOT NULL;
    `);
    console.log(`  -> Backfilled ${loanBackfill.rowCount} loan(s) with their client's branch_id.`);

    // Report any records that require manual branch assignment
    const unassignedStaff = await query(`
      SELECT id, full_name, email, role FROM users WHERE role != 'admin' AND branch_id IS NULL;
    `);
    if (unassignedStaff.rows.length > 0) {
      console.log('\n[ACTION REQUIRED] Non-admin user(s) without a branch assignment (preserved safely):');
      console.table(unassignedStaff.rows);
    }

    const unassignedClients = await query(`
      SELECT id, first_name, last_name, account_number FROM clients WHERE branch_id IS NULL;
    `);
    if (unassignedClients.rows.length > 0) {
      console.log('\n[ACTION REQUIRED] Client(s) without a branch assignment (preserved safely):');
      console.table(unassignedClients.rows);
    }

    console.log('\n>>> PHASE 7 MIGRATION COMPLETED SUCCESSFULLY! <<<');
  } catch (err) {
    console.error('❌ Phase 7 Migration failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migratePhase7();
