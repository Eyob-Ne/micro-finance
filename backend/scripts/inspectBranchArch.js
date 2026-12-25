import dotenv from 'dotenv';
dotenv.config();
import { query, pool } from '../src/config/db.js';

async function inspect() {
  try {
    console.log('=== BRANCHES ===');
    const branches = await query('SELECT id, branch_code, branch_name, manager_name, status FROM branches ORDER BY branch_code;');
    console.table(branches.rows);

    console.log('\n=== USERS ===');
    const users = await query(`
      SELECT u.id, u.full_name, u.email, u.role, u.branch_id, b.branch_code, u.is_active
      FROM users u
      LEFT JOIN branches b ON b.id = u.branch_id
      ORDER BY u.role, u.email;
    `);
    console.table(users.rows);

    console.log('\n=== USERS CONSTRAINTS ===');
    const uCons = await query(`
      SELECT conname, pg_get_constraintdef(c.oid) AS def
      FROM pg_constraint c
      WHERE conrelid = 'users'::regclass;
    `);
    console.table(uCons.rows);

    console.log('\n=== CLIENTS BRANCH DISTRIBUTION ===');
    const cDist = await query(`
      SELECT c.branch_id, b.branch_code, COUNT(*) AS clients_count
      FROM clients c
      LEFT JOIN branches b ON b.id = c.branch_id
      GROUP BY c.branch_id, b.branch_code;
    `);
    console.table(cDist.rows);

    console.log('\n=== LOANS BRANCH DISTRIBUTION ===');
    const lDist = await query(`
      SELECT l.branch_id AS loan_branch, c.branch_id AS client_branch, COUNT(*) AS loans_count
      FROM loans l
      JOIN clients c ON c.id = l.client_id
      GROUP BY l.branch_id, c.branch_id;
    `);
    console.table(lDist.rows);

    console.log('\n=== BRANCHES COLUMNS ===');
    const bCols = await query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'branches'
      ORDER BY ordinal_position;
    `);
    console.table(bCols.rows);

    console.log('\n=== CHECK IF ROLES TABLE EXISTS ===');
    const rTable = await query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name LIKE '%role%';
    `);
    console.log('Role-related tables:', rTable.rows);
  } catch (err) {
    console.error('Inspect failed:', err);
  } finally {
    await pool.end();
  }
}

inspect();
