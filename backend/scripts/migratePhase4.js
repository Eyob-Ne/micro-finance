import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';

async function migratePhase4() {
  console.log('>>> RUNNING PHASE 4 MIGRATION: PAR AGING & ARREARS MANAGEMENT <<<');

  // 1. Create loan_recovery_actions table
  console.log('1. Creating loan_recovery_actions table...');
  await query(`
    CREATE TABLE IF NOT EXISTS loan_recovery_actions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
      client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      performed_by UUID NOT NULL REFERENCES users(id),
      action_type VARCHAR(50) NOT NULL,
      outcome VARCHAR(50),
      promise_date DATE,
      promise_amount NUMERIC(15,2),
      notes TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Index for fast lookups
  await query(`
    CREATE INDEX IF NOT EXISTS idx_loan_recovery_loan_id ON loan_recovery_actions(loan_id);
    CREATE INDEX IF NOT EXISTS idx_loan_recovery_created_at ON loan_recovery_actions(created_at DESC);
  `);
  console.log('loan_recovery_actions table and indexes verified.');

  // 2. Add restructure tracking columns to loans
  console.log('2. Adding restructure tracking columns to loans...');
  await query(`
    ALTER TABLE loans
      ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS term_months INTEGER,
      ADD COLUMN IF NOT EXISTS is_restructured BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS restructure_reason TEXT,
      ADD COLUMN IF NOT EXISTS restructured_at TIMESTAMP WITH TIME ZONE,
      ADD COLUMN IF NOT EXISTS restructured_by UUID REFERENCES users(id),
      ADD COLUMN IF NOT EXISTS previous_term_months INTEGER;

    UPDATE loans 
    SET term_months = lp.term_months 
    FROM loan_products lp 
    WHERE loans.product_id = lp.id AND loans.term_months IS NULL;
  `);
  console.log('Loans restructure columns verified.');

  console.log('>>> PHASE 4 MIGRATION COMPLETED SUCCESSFULLY! <<<');
  await pool.end();
}

migratePhase4().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
