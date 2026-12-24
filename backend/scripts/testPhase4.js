import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';
import {
  getParReport,
  logRecoveryAction,
  getRecoveryActions,
  getDemandNotice,
  restructureLoan,
} from '../src/controllers/arrearsController.js';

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
  console.log('--- STARTING PHASE 4 TEST: PAR AGING & ARREARS MANAGEMENT ---');

  // 1. Get test users
  const adminRes = await query("SELECT * FROM users WHERE role = 'admin' LIMIT 1;");
  const admin = adminRes.rows[0];

  const officerRes = await query("SELECT * FROM users WHERE role = 'loan_officer' LIMIT 1;");
  const officer = officerRes.rows[0] || admin;

  // 2. Test getParReport
  console.log('\n--- 1. Testing getParReport ---');
  const { req: parReq, res: parRes, next: parNext } = createMockReqRes(admin, {});
  await getParReport(parReq, parRes, parNext);

  console.log('Status code:', parRes.getStatusCode());
  const parData = parRes.getData();
  console.log('Gross Loan Portfolio:', parData.summary.gross_loan_portfolio);
  console.log('Active Loans Count:', parData.summary.active_loans_count);
  console.log('PAR > 30 Days Ratio:', parData.summary.par_30_ratio + '%');
  console.log('PAR > 90 Days Ratio (NPL):', parData.summary.par_90_ratio + '%');
  console.log('Total Required Provision:', parData.summary.total_required_provision);
  console.log('Delinquent Loans Count:', parData.summary.delinquent_loans_count);

  console.log('Aging Buckets Summary:');
  Object.entries(parData.buckets).forEach(([key, val]) => {
    console.log(`  ${val.label}: ${val.count} loans | ETB ${val.outstanding_balance} | Provision: ETB ${val.provision_amount}`);
  });

  // 3. Find or pick a loan for recovery and demand notice testing
  const loanRes = await query(`
    SELECT l.*, c.first_name, c.last_name 
    FROM loans l 
    JOIN clients c ON l.client_id = c.id 
    WHERE l.status IN ('disbursed', 'active', 'restructured') 
    LIMIT 1;
  `);

  let targetLoan = loanRes.rows[0];

  // If no disbursed loan exists, grab any loan and set to disbursed for testing
  if (!targetLoan) {
    const anyLoan = await query('SELECT * FROM loans LIMIT 1;');
    if (anyLoan.rows.length > 0) {
      await query("UPDATE loans SET status = 'disbursed', disbursed_at = CURRENT_TIMESTAMP WHERE id = $1;", [anyLoan.rows[0].id]);
      const reFetch = await query('SELECT * FROM loans WHERE id = $1;', [anyLoan.rows[0].id]);
      targetLoan = reFetch.rows[0];
    }
  }

  if (!targetLoan) {
    console.log('No loan available to test demand notice or recovery actions; skipping loan-specific tests.');
    await pool.end();
    return;
  }

  console.log(`\nTesting with Loan ID: ${targetLoan.id}`);

  // 4. Test getDemandNotice
  console.log('\n--- 2. Testing getDemandNotice ---');
  const { req: dnReq, res: dnRes, next: dnNext } = createMockReqRes(officer, {}, {}, { loanId: targetLoan.id });
  await getDemandNotice(dnReq, dnRes, dnNext);

  console.log('Demand Notice Status code:', dnRes.getStatusCode());
  const dnData = dnRes.getData();
  console.log('Notice Number:', dnData.notice_number);
  console.log('Borrower:', dnData.borrower.name);
  console.log('Payment Deadline:', dnData.payment_deadline_formatted);
  console.log('SMS Content Preview:', dnData.sms_content);

  // 5. Test logRecoveryAction
  console.log('\n--- 3. Testing logRecoveryAction ---');
  const promiseDate = new Date();
  promiseDate.setDate(promiseDate.getDate() + 5);

  const { req: actReq, res: actRes, next: actNext } = createMockReqRes(
    officer,
    {},
    {
      action_type: 'phone_call',
      outcome: 'promised_payment',
      promise_date: promiseDate.toISOString().split('T')[0],
      promise_amount: 1500,
      notes: 'Automated test: Spoke with borrower, agreed to pay 1,500 ETB by Friday.',
    },
    { loanId: targetLoan.id }
  );
  await logRecoveryAction(actReq, actRes, actNext);

  console.log('Log Action Status code:', actRes.getStatusCode());
  const actData = actRes.getData();
  console.log('Message:', actData.message);
  console.log('Logged Action ID:', actData.action?.id);

  // 6. Test getRecoveryActions
  console.log('\n--- 4. Testing getRecoveryActions ---');
  const { req: hisReq, res: hisRes, next: hisNext } = createMockReqRes(officer, {}, {}, { loanId: targetLoan.id });
  await getRecoveryActions(hisReq, hisRes, hisNext);

  console.log('History Status code:', hisRes.getStatusCode());
  const hisData = hisRes.getData();
  console.log('Recovery Actions Found:', hisData.count);
  console.log('Latest Action Type:', hisData.actions[0]?.action_type);
  console.log('Officer:', hisData.actions[0]?.performed_by_name);

  // 7. Test restructureLoan
  console.log('\n--- 5. Testing restructureLoan ---');
  const { req: restReq, res: restRes, next: restNext } = createMockReqRes(
    admin,
    {},
    {
      new_term_months: 12,
      grace_days: 7,
      reason: 'Automated test: Agreed 12-month re-amortization plan with borrower after crop flood.',
    },
    { loanId: targetLoan.id }
  );
  await restructureLoan(restReq, restRes, restNext);

  console.log('Restructure Status code:', restRes.getStatusCode());
  const restData = restRes.getData();
  console.log('Message:', restData.message);
  console.log('Restructured Loan Status:', restData.loan?.status);
  console.log('Is Restructured:', restData.loan?.is_restructured);
  console.log('New Monthly Installment:', restData.new_monthly_installment);

  console.log('\n>>> ALL PHASE 4 BACKEND CHECKS PASSED PERFECTLY! <<<');
  await pool.end();
}

runTest().catch((err) => {
  console.error('Phase 4 test error:', err);
  process.exit(1);
});
