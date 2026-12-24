import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';

async function debugLoan() {
  const loanId = '0d3e4e86-1cfd-41f1-b53c-9751a1de03ae';
  console.log(`Checking loan: ${loanId}`);

  try {
    const loanRes = await query('SELECT * FROM loans WHERE id = $1', [loanId]);
    console.log('Loan exists?', loanRes.rows.length > 0);
    if (loanRes.rows.length > 0) {
      console.log('Loan row:', loanRes.rows[0]);
    }

    // Let's check columns of loans table
    const cols = await query(`
      SELECT column_name, data_type, column_default, is_nullable
      FROM information_schema.columns 
      WHERE table_name = 'loans'
      ORDER BY ordinal_position;
    `);
    console.log('Loans columns:', cols.rows.map(c => `${c.column_name} (${c.data_type})`));

    // Check loans check constraints
    const constraints = await query(`
      SELECT conname, pg_get_constraintdef(c.oid)
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE conrelid = 'loans'::regclass;
    `);
    console.log('Loans constraints:', constraints.rows);

  } catch (err) {
    console.error('Error during debug:', err);
  } finally {
    await pool.end();
  }
}

debugLoan();
