import dotenv from 'dotenv';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

import { query, pool } from '../src/config/db.js';

async function runMigration() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('   DMMS — PHASE 1: DATABASE & MODEL EXTENSIONS MIGRATION');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // 1. Enable UUID extension if needed
    console.log('[1/8] Ensuring UUID extension...');
    await query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);

    // 2. Create branches table
    console.log('[2/8] Creating branches table...');
    await query(`
      CREATE TABLE IF NOT EXISTS branches (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        branch_code VARCHAR(20) NOT NULL UNIQUE,
        branch_name VARCHAR(100) NOT NULL,
        region VARCHAR(50),
        zone VARCHAR(50),
        woreda VARCHAR(50),
        phone VARCHAR(20),
        email VARCHAR(100),
        manager_name VARCHAR(100),
        status VARCHAR(20) DEFAULT 'ACTIVE',
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // 3. Update users role check and add branch_id, phone, username
    console.log('[3/8] Updating users table & role constraints...');
    await query(`
      ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS username VARCHAR(50),
      ADD COLUMN IF NOT EXISTS phone VARCHAR(20),
      ADD COLUMN IF NOT EXISTS last_login TIMESTAMP;
    `);

    // Update users_role_check constraint to include 'bcc' and 'customer'
    await query(`
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
      ALTER TABLE users ADD CONSTRAINT users_role_check 
        CHECK (role IN ('admin', 'manager', 'loan_officer', 'cashier', 'bcc', 'customer'));
    `);

    // 4. Update clients table with Ethiopian KYC fields and branch_id
    console.log('[4/8] Extending clients table with Ethiopian KYC fields...');
    await query(`
      ALTER TABLE clients 
      ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS client_code VARCHAR(30),
      ADD COLUMN IF NOT EXISTS father_name VARCHAR(100),
      ADD COLUMN IF NOT EXISTS grandfather_name VARCHAR(100),
      ADD COLUMN IF NOT EXISTS region VARCHAR(50),
      ADD COLUMN IF NOT EXISTS zone VARCHAR(50),
      ADD COLUMN IF NOT EXISTS woreda VARCHAR(50),
      ADD COLUMN IF NOT EXISTS kebele VARCHAR(50),
      ADD COLUMN IF NOT EXISTS house_number VARCHAR(50),
      ADD COLUMN IF NOT EXISTS occupation VARCHAR(100),
      ADD COLUMN IF NOT EXISTS monthly_income NUMERIC(12, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS business_type VARCHAR(100),
      ADD COLUMN IF NOT EXISTS dependents_count INTEGER DEFAULT 0;
    `);

    // 5. Update loans table for Credit Appraisal, DTI, and Multi-Level Approval
    console.log('[5/8] Extending loans table with Appraisal, DTI, & BCC/BM Review fields...');
    await query(`
      ALTER TABLE loans 
      ADD COLUMN IF NOT EXISTS loan_code VARCHAR(30),
      ADD COLUMN IF NOT EXISTS purpose TEXT,
      ADD COLUMN IF NOT EXISTS business_description TEXT,
      ADD COLUMN IF NOT EXISTS monthly_business_income NUMERIC(12, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS monthly_other_income NUMERIC(12, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS monthly_expenses NUMERIC(12, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS existing_loan_obligations NUMERIC(12, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS dti_ratio NUMERIC(5, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS requires_bm_approval BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS bcc_reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS bcc_reviewed_at TIMESTAMP,
      ADD COLUMN IF NOT EXISTS bcc_status VARCHAR(30),
      ADD COLUMN IF NOT EXISTS bcc_remarks TEXT,
      ADD COLUMN IF NOT EXISTS bm_reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS bm_reviewed_at TIMESTAMP,
      ADD COLUMN IF NOT EXISTS bm_status VARCHAR(30),
      ADD COLUMN IF NOT EXISTS bm_remarks TEXT;
    `);

    // Update loans_status_check to support complete workflow states
    await query(`
      ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_status_check;
      ALTER TABLE loans ADD CONSTRAINT loans_status_check 
        CHECK (status IN (
          'draft',
          'submitted',
          'pending',
          'more_info_required',
          'approved',
          'rejected',
          'disbursed',
          'active',
          'past_due',
          'restructured',
          'written_off',
          'closed'
        ));
    `);

    // 6. Create collaterals and loan_guarantors tables
    console.log('[6/8] Creating collaterals and loan_guarantors tables...');
    await query(`
      CREATE TABLE IF NOT EXISTS collaterals (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
        type VARCHAR(50) NOT NULL,
        description TEXT,
        estimated_value NUMERIC(12, 2) NOT NULL DEFAULT 0,
        location TEXT,
        photo_url TEXT,
        verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
        verified_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS loan_guarantors (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
        guarantor_number INTEGER NOT NULL DEFAULT 1,
        full_name VARCHAR(100) NOT NULL,
        phone VARCHAR(20) NOT NULL,
        national_id VARCHAR(50) NOT NULL,
        monthly_income NUMERIC(12, 2) NOT NULL DEFAULT 0,
        relationship VARCHAR(50) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // 7. Create teller_reconciliations and notifications tables
    console.log('[7/8] Creating teller_reconciliations and notifications tables...');
    await query(`
      CREATE TABLE IF NOT EXISTS teller_reconciliations (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        teller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
        reconciliation_date DATE NOT NULL,
        opening_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
        total_repayments_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
        total_savings_deposits_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
        total_disbursements_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
        total_savings_withdrawals_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
        system_calculated_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
        actual_cash_counted NUMERIC(12, 2) NOT NULL DEFAULT 0,
        difference NUMERIC(12, 2) NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'rejected')),
        bm_signed_off_by UUID REFERENCES users(id) ON DELETE SET NULL,
        bm_signed_off_at TIMESTAMP,
        bm_notes TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
        recipient_phone VARCHAR(20),
        type VARCHAR(50) NOT NULL,
        message TEXT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'sent' CHECK (status IN ('pending', 'sent', 'failed')),
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // 8. Seed Default Branches and Initial Role Users (BCC and Customer)
    console.log('[8/8] Seeding initial Branches and BCC / Customer demo users...');

    // Seed default Vision Fund branches
    const branchRes = await query(`
      INSERT INTO branches (branch_code, branch_name, region, zone, woreda, phone, email, manager_name, status)
      VALUES 
        ('VF-AA-01', 'Addis Ababa Central Branch', 'Addis Ababa', 'Kirkos', 'Woreda 04', '0115512345', 'addis.central@visionfund.et', 'Kebede Tadesse', 'ACTIVE'),
        ('VF-HW-02', 'Hawassa Main Branch', 'Sidama', 'Hawassa City', 'Menehariya', '0462201122', 'hawassa@visionfund.et', 'Almaz Bekele', 'ACTIVE'),
        ('VF-BD-03', 'Bahir Dar Branch', 'Amhara', 'West Gojjam', 'Bahir Dar', '0582203344', 'bahirdar@visionfund.et', 'Dawit Fikru', 'ACTIVE')
      ON CONFLICT (branch_code) DO UPDATE 
      SET branch_name = EXCLUDED.branch_name
      RETURNING id, branch_code, branch_name;
    `);

    const mainBranchId = branchRes.rows[0]?.id;

    // Attach existing users to main branch if they don't have one
    if (mainBranchId) {
      await query(`UPDATE users SET branch_id = $1 WHERE branch_id IS NULL;`, [mainBranchId]);
      await query(`UPDATE clients SET branch_id = $1 WHERE branch_id IS NULL;`, [mainBranchId]);
    }

    // Seed BCC user (bcc@dmms.com / Bcc@123)
    const existingBcc = await query(`SELECT id FROM users WHERE email = $1`, ['bcc@dmms.com']);
    if (existingBcc.rows.length === 0) {
      const bccHash = await bcrypt.hash('Bcc@123', 10);
      await query(`
        INSERT INTO users (full_name, email, password_hash, role, branch_id, is_active, created_at)
        VALUES ('Branch Credit Committee Chair', 'bcc@dmms.com', $1, 'bcc', $2, true, NOW());
      `, [bccHash, mainBranchId]);
      console.log('  -> Seeded BCC User: bcc@dmms.com (Password: Bcc@123)');
    }

    // Seed Customer user (customer@dmms.com / Customer@123)
    const existingCust = await query(`SELECT id FROM users WHERE email = $1`, ['customer@dmms.com']);
    if (existingCust.rows.length === 0) {
      const custHash = await bcrypt.hash('Customer@123', 10);
      await query(`
        INSERT INTO users (full_name, email, password_hash, role, branch_id, is_active, created_at)
        VALUES ('Demo Client Account', 'customer@dmms.com', $1, 'customer', $2, true, NOW());
      `, [custHash, mainBranchId]);
      console.log('  -> Seeded Customer User: customer@dmms.com (Password: Customer@123)');
    }

    console.log('\n✅ PHASE 1 MIGRATION SUCCESSFULLY COMPLETED!\n');
  } catch (err) {
    console.error('❌ Migration failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

runMigration();
