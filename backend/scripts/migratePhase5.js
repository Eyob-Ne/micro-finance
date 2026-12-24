import dotenv from 'dotenv';
dotenv.config();

import bcrypt from 'bcryptjs';
import { query, pool } from '../src/config/db.js';

async function migratePhase5() {
  console.log('>>> RUNNING PHASE 5 MIGRATION: CUSTOMER SELF-SERVICE & BRANCH ADMINISTRATION <<<');

  // 1. Add client_id to users and user_id to clients
  console.log('1. Adding relationship columns between users and clients...');
  await query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES clients(id) ON DELETE SET NULL;
    ALTER TABLE clients ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE savings_accounts ADD COLUMN IF NOT EXISTS account_number VARCHAR(50);
    UPDATE savings_accounts SET account_number = CONCAT('SAV-MMB-', SUBSTRING(id::text, 1, 6)) WHERE account_number IS NULL;
  `);

  // 2. Seed realistic Vision Fund Branches
  console.log('2. Verifying & seeding Vision Fund branches...');
  const branchesToSeed = [
    {
      code: 'MMB-01',
      name: 'Mekdela Main Branch',
      region: 'Amhara',
      zone: 'South Wollo',
      woreda: 'Tenta',
      phone: '+251 33 221 4455',
      email: 'mekdela.branch@visionfund.et',
      manager_name: 'Dr. Tadesse Bekele',
      status: 'ACTIVE',
    },
    {
      code: 'AAC-02',
      name: 'Addis Ababa Central Branch',
      region: 'Addis Ababa',
      zone: 'Central',
      woreda: 'Kirkos',
      phone: '+251 11 551 8899',
      email: 'addis.branch@visionfund.et',
      manager_name: 'W/ro Selamawit Hailu',
      status: 'ACTIVE',
    },
    {
      code: 'HWB-03',
      name: 'Hawassa Regional Branch',
      region: 'Sidama',
      zone: 'Hawassa City',
      woreda: 'Menhariya',
      phone: '+251 46 220 1122',
      email: 'hawassa.branch@visionfund.et',
      manager_name: 'Ato Daniel Girma',
      status: 'ACTIVE',
    },
  ];

  for (const b of branchesToSeed) {
    const existing = await query('SELECT id FROM branches WHERE branch_code = $1', [b.code]);
    if (existing.rows.length === 0) {
      await query(
        `INSERT INTO branches (branch_code, branch_name, region, zone, woreda, phone, email, manager_name, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [b.code, b.name, b.region, b.zone, b.woreda, b.phone, b.email, b.manager_name, b.status]
      );
      console.log(`  -> Created Branch: ${b.name} (${b.code})`);
    }
  }

  // Get Main Branch ID
  const mbRes = await query("SELECT id FROM branches WHERE branch_code = 'MMB-01' LIMIT 1;");
  const mainBranchId = mbRes.rows[0]?.id;

  // 3. Ensure a demo client exists and link to customer@dmms.com
  console.log('3. Linking customer@dmms.com to a client profile...');
  const custUserRes = await query("SELECT * FROM users WHERE email = 'customer@dmms.com';");
  let custUser = custUserRes.rows[0];

  if (!custUser) {
    const custHash = await bcrypt.hash('Customer@123', 10);
    const insUser = await query(`
      INSERT INTO users (full_name, email, password_hash, role, branch_id, is_active)
      VALUES ('Abebech Worku (Demo Client)', 'customer@dmms.com', $1, 'customer', $2, true)
      RETURNING *;
    `, [custHash, mainBranchId]);
    custUser = insUser.rows[0];
  }

  // Find or create Abebech Worku client
  let clientRes = await query("SELECT * FROM clients WHERE email = 'customer@dmms.com' OR national_id = 'ETH-CUST-001' LIMIT 1;");
  let client = clientRes.rows[0];

  if (!client) {
    const insClient = await query(`
      INSERT INTO clients (
        first_name, last_name, phone, email, national_id, address,
        dob, gender, branch_id, user_id, is_active,
        client_code, father_name, grandfather_name, region, zone, woreda, kebele,
        occupation, monthly_income, business_type
      )
      VALUES (
        'Abebech', 'Worku', '+251 91 123 4567', 'customer@dmms.com', 'ETH-CUST-001',
        'House 402, Kebele 04, Tenta', '1992-05-14', 'female', $1, $2, true,
        'CL-MMB-001', 'Worku', 'Tessema', 'Amhara', 'South Wollo', 'Tenta', '04',
        'Retailer', 14500.00, 'Grocery & Spices Trade'
      )
      RETURNING *;
    `, [mainBranchId, custUser.id]);
    client = insClient.rows[0];
    console.log('  -> Created Demo Client: Abebech Worku (ETH-CUST-001)');
  }

  // Link both directions
  await query('UPDATE users SET client_id = $1 WHERE id = $2;', [client.id, custUser.id]);
  await query('UPDATE clients SET user_id = $1, branch_id = COALESCE(branch_id, $2) WHERE id = $3;', [custUser.id, mainBranchId, client.id]);
  console.log('  -> Linked User customer@dmms.com with Client ID:', client.id);

  // 4. Ensure customer has a savings account
  console.log('4. Verifying savings account for demo client...');
  const savRes = await query('SELECT * FROM savings_accounts WHERE client_id = $1;', [client.id]);
  let savAccount = savRes.rows[0];
  if (!savAccount) {
    const insSav = await query(`
      INSERT INTO savings_accounts (client_id, account_number, balance)
      VALUES ($1, 'SAV-MMB-883921', 4850.00)
      RETURNING *;
    `, [client.id]);
    savAccount = insSav.rows[0];

    // Add initial deposit transaction
    await query(`
      INSERT INTO savings_transactions (account_id, type, amount, balance_after, receipt_number, payment_method)
      VALUES ($1, 'deposit', 4850.00, 4850.00, 'DEP-20261101-0001', 'cash');
    `, [savAccount.id]);
    console.log('  -> Created Savings Account SAV-MMB-883921 with 4,850.00 ETB');
  }

  // 5. Ensure customer has an active disbursed loan with repayment schedules
  console.log('5. Verifying active loan for demo client...');
  const loanRes = await query("SELECT * FROM loans WHERE client_id = $1 AND status IN ('disbursed', 'active');", [client.id]);
  if (loanRes.rows.length === 0) {
    // Pick first loan product
    const prodRes = await query('SELECT * FROM loan_products WHERE is_active = true LIMIT 1;');
    const prod = prodRes.rows[0];

    if (prod) {
      const principal = 25000.00;
      const rate = Number(prod.interest_rate);
      const interest = Math.round(principal * (rate / 100) * 100) / 100;
      const totalRepayable = principal + interest;
      const term = Number(prod.term_months || 6);

      const insLoan = await query(`
        INSERT INTO loans (
          client_id, product_id, branch_id, principal, interest_amount, total_repayable,
          status, disbursed_at, dti_ratio, purpose, term_months
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'disbursed', CURRENT_TIMESTAMP - INTERVAL '30 days', 0.28, 'Grocery inventory expansion', $7)
        RETURNING *;
      `, [client.id, prod.id, mainBranchId, principal, interest, totalRepayable, term]);
      const loan = insLoan.rows[0];

      // Insert monthly schedules
      const monthlyDue = Math.round((totalRepayable / term) * 100) / 100;
      for (let i = 1; i <= term; i++) {
        const dueDate = new Date();
        dueDate.setMonth(dueDate.getMonth() + (i - 1)); // first installment is due around now
        const isPaid = i === 1; // 1st installment paid

        await query(`
          INSERT INTO loan_schedules (
            loan_id, installment_no, due_date, principal_due, interest_due, total_due,
            amount_paid, status
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
        `, [
          loan.id,
          i,
          dueDate.toISOString().split('T')[0],
          Math.round((principal / term) * 100) / 100,
          Math.round((interest / term) * 100) / 100,
          monthlyDue,
          isPaid ? monthlyDue : 0,
          isPaid ? 'paid' : 'pending',
        ]);
      }

      // Add a repayment for the first installment
      await query(`
        INSERT INTO repayments (
          loan_id, amount, payment_method, receipt_number, principal_paid, interest_paid, penalty_paid
        )
        VALUES ($1, $2, 'cash', 'REC-20261025-0001', $3, $4, 0);
      `, [
        loan.id,
        monthlyDue,
        Math.round((principal / term) * 100) / 100,
        Math.round((interest / term) * 100) / 100,
      ]);

      console.log(`  -> Created Disbursed Loan #${loan.id.substring(0, 8)} (${principal} ETB) with ${term} schedules`);
    }
  }

  console.log('>>> PHASE 5 MIGRATION COMPLETED SUCCESSFULLY! <<<');
  await pool.end();
}

migratePhase5().catch((err) => {
  console.error('Phase 5 migration failed:', err);
  process.exit(1);
});
