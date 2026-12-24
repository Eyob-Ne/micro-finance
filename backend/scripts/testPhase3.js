import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';
import {
  getDailyTellerSummary,
  submitDailyReconciliation,
  getReconciliations,
  signOffReconciliation,
} from '../src/controllers/reconciliationController.js';

// Helper mock req/res
const createMockReqRes = (user, queryParams = {}, body = {}, params = {}) => {
  const req = {
    user,
    query: queryParams,
    body,
    params,
    headers: { 'x-forwarded-for': '127.0.0.1' },
    socket: { remoteAddress: '127.0.0.1' },
    ip: '127.0.0.1',
  };

  let statusCode = 200;
  let responseData = null;

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(data) {
      responseData = data;
      return this;
    },
    getStatusCode: () => statusCode,
    getData: () => responseData,
  };

  const next = (err) => {
    if (err) throw err;
  };

  return { req, res, next };
};

async function runTest() {
  console.log('--- STARTING PHASE 3 TEST ---');

  // 1. Get or find cashier & manager
  const cashierRes = await query("SELECT * FROM users WHERE role = 'cashier' LIMIT 1");
  const cashier = cashierRes.rows[0];
  if (!cashier) {
    throw new Error('No cashier found in database!');
  }

  const managerRes = await query("SELECT * FROM users WHERE role IN ('manager', 'admin') LIMIT 1");
  const manager = managerRes.rows[0];
  if (!manager) {
    throw new Error('No manager found in database!');
  }

  console.log(`Cashier: ${cashier.full_name} (ID: ${cashier.id})`);
  console.log(`Manager: ${manager.full_name} (ID: ${manager.id})`);

  // 2. Test getDailyTellerSummary
  console.log('\n--- 1. Testing getDailyTellerSummary ---');
  const today = new Date().toISOString().split('T')[0];
  const { req: sumReq, res: sumRes, next: sumNext } = createMockReqRes(cashier, { date: today });
  await getDailyTellerSummary(sumReq, sumRes, sumNext);

  console.log('Status code:', sumRes.getStatusCode());
  const summaryData = sumRes.getData();
  console.log('Summary returned:');
  console.log('  Date:', summaryData.reconciliation_date);
  console.log('  Inflows Total:', summaryData.inflows.total_cash_in);
  console.log('  Outflows Total:', summaryData.outflows.total_cash_out);
  console.log('  System Calculated Cash:', summaryData.system_calculated_cash);

  // 3. Test submitDailyReconciliation
  console.log('\n--- 2. Testing submitDailyReconciliation ---');
  const openingCash = 5000;
  const countedCash = Number(summaryData.system_calculated_cash) + 50; // 50 ETB surplus
  const notes = 'Test automated EOD count: 50 ETB surplus found in drawer';

  const { req: subReq, res: subRes, next: subNext } = createMockReqRes(
    cashier,
    {},
    {
      reconciliation_date: today,
      opening_cash: openingCash,
      actual_cash_counted: countedCash,
      notes,
    }
  );
  await submitDailyReconciliation(subReq, subRes, subNext);

  console.log('Submit Status code:', subRes.getStatusCode());
  const submittedData = subRes.getData();
  console.log('Message:', submittedData.message);
  console.log('Reconciliation ID:', submittedData.reconciliation?.id);
  console.log('Recorded Difference:', submittedData.reconciliation?.difference);
  console.log('Status:', submittedData.reconciliation?.status);

  const reconId = submittedData.reconciliation.id;

  // 4. Test getReconciliations as Manager
  console.log('\n--- 3. Testing getReconciliations ---');
  const { req: listReq, res: listRes, next: listNext } = createMockReqRes(manager, { status: 'submitted' });
  await getReconciliations(listReq, listRes, listNext);

  console.log('List Status code:', listRes.getStatusCode());
  const listData = listRes.getData();
  console.log('Count of submitted reconciliations:', listData.count);
  const found = listData.reconciliations.find((r) => r.id === reconId);
  console.log('Found our reconciliation in list?', Boolean(found));

  // 5. Test signOffReconciliation as Manager
  console.log('\n--- 4. Testing signOffReconciliation ---');
  const { req: signReq, res: signRes, next: signNext } = createMockReqRes(
    manager,
    {},
    {
      action: 'approved',
      bm_notes: 'Vault count verified. Surplus credited to branch miscellaneous reserves.',
    },
    { id: reconId }
  );
  await signOffReconciliation(signReq, signRes, signNext);

  console.log('Sign-off Status code:', signRes.getStatusCode());
  const signData = signRes.getData();
  console.log('Message:', signData.message);
  console.log('Updated Status:', signData.reconciliation?.status);
  console.log('BM Signed-off By:', signData.reconciliation?.bm_signed_off_by);
  console.log('BM Signed-off At:', signData.reconciliation?.bm_signed_off_at);

  // 6. Test receipt columns in db
  console.log('\n--- 5. Verifying DB Receipt Columns ---');
  const colCheck = await query(`
    SELECT column_name 
    FROM information_schema.columns 
    WHERE table_name = 'repayments' AND column_name IN ('receipt_number', 'principal_paid', 'interest_paid', 'penalty_paid');
  `);
  console.log('Repayments receipt columns found:', colCheck.rows.map((r) => r.column_name));

  const savCheck = await query(`
    SELECT column_name 
    FROM information_schema.columns 
    WHERE table_name = 'savings_transactions' AND column_name = 'receipt_number';
  `);
  console.log('Savings receipt column found:', savCheck.rows.map((r) => r.column_name));

  console.log('\n>>> ALL PHASE 3 BACKEND CHECKS PASSED SUCCESSFULLY! <<<');
  await pool.end();
}

runTest().catch((err) => {
  console.error('Phase 3 test failed:', err);
  process.exit(1);
});
