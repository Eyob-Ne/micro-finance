import dotenv from 'dotenv';
dotenv.config();
import { query, pool } from '../src/config/db.js';

async function inspectDb() {
  try {
    console.log('=== TABLES ===');
    const tables = await query(`
      SELECT table_name FROM information_schema.tables 
      WHERE table_schema = 'public' ORDER BY table_name;
    `);
    console.log(tables.rows.map(r => r.table_name));

    console.log('\n=== CLIENTS COLUMNS ===');
    const clientCols = await query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns WHERE table_name = 'clients' ORDER BY ordinal_position;
    `);
    console.table(clientCols.rows);

    console.log('\n=== SAVINGS_ACCOUNTS COLUMNS ===');
    const savCols = await query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns WHERE table_name = 'savings_accounts' ORDER BY ordinal_position;
    `);
    console.table(savCols.rows);

    console.log('\n=== EXISTING CLIENTS COUNT & SAMPLE ===');
    const cCount = await query('SELECT COUNT(*) FROM clients;');
    console.log('Total clients:', cCount.rows[0].count);
    const cSample = await query(`
      SELECT c.id, c.first_name, c.last_name, c.national_id, c.client_code, sa.account_number AS sav_acc_no
      FROM clients c
      LEFT JOIN savings_accounts sa ON sa.client_id = c.id
      ORDER BY c.created_at ASC
      LIMIT 10;
    `);
    console.table(cSample.rows);

    console.log('\n=== EXISTING CONSTRAINTS & INDEXES ===');
    const indexes = await query(`
      SELECT tablename, indexname, indexdef 
      FROM pg_indexes 
      WHERE schemaname = 'public' 
      ORDER BY tablename, indexname;
    `);
    console.table(indexes.rows);

    console.log('\n=== CHECK pg_trgm EXTENSION ===');
    const ext = await query(`SELECT extname FROM pg_extension;`);
    console.log('Installed extensions:', ext.rows.map(r => r.extname));
  } catch (err) {
    console.error('Inspect error:', err);
  } finally {
    await pool.end();
  }
}

inspectDb();
