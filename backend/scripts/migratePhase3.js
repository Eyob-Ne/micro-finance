import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

import { query, pool } from '../src/config/db.js';

async function migratePhase3() {
  console.log('Running Phase 3 DB schema updates (Receipts & Reconciliation)...');

  try {
    await query(`
      ALTER TABLE repayments 
      ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(50),
      ADD COLUMN IF NOT EXISTS principal_paid NUMERIC(12, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS interest_paid NUMERIC(12, 2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS penalty_paid NUMERIC(12, 2) DEFAULT 0;

      ALTER TABLE savings_transactions 
      ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(50);
    `);

    // Backfill any existing repayments that lack a receipt_number
    await query(`
      UPDATE repayments 
      SET receipt_number = 'RCP-' || TO_CHAR(created_at, 'YYYYMMDD') || '-' || SUBSTRING(id::text FROM 1 FOR 6)
      WHERE receipt_number IS NULL;
    `);

    // Backfill any savings transactions that lack a receipt_number
    await query(`
      UPDATE savings_transactions 
      SET receipt_number = 'SAV-' || TO_CHAR(created_at, 'YYYYMMDD') || '-' || SUBSTRING(id::text FROM 1 FOR 6)
      WHERE receipt_number IS NULL;
    `);

    console.log('✅ Phase 3 DB schema update successful!');
  } catch (err) {
    console.error('Migration error:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migratePhase3();
