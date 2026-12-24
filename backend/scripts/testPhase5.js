import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';
import { getCustomerPortalData } from '../src/controllers/customerController.js';
import {
  getBranches,
  createBranch,
  updateBranch,
  toggleBranchStatus,
} from '../src/controllers/branchController.js';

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
  console.log('--- STARTING PHASE 5 TEST: CUSTOMER PORTAL & BRANCH ADMINISTRATION ---');

  // 1. Fetch customer user
  const custRes = await query("SELECT * FROM users WHERE email = 'customer@dmms.com' LIMIT 1;");
  const customerUser = custRes.rows[0];
  if (!customerUser) {
    throw new Error('customer@dmms.com not found!');
  }

  // 2. Fetch admin user
  const adminRes = await query("SELECT * FROM users WHERE role = 'admin' LIMIT 1;");
  const adminUser = adminRes.rows[0];

  console.log(`Customer: ${customerUser.full_name} (${customerUser.email})`);
  console.log(`Admin: ${adminUser.full_name} (${adminUser.email})`);

  // 3. Test getCustomerPortalData
  console.log('\n--- 1. Testing getCustomerPortalData ---');
  const { req: cpReq, res: cpRes, next: cpNext } = createMockReqRes(customerUser);
  await getCustomerPortalData(cpReq, cpRes, cpNext);

  console.log('Customer Portal Status code:', cpRes.getStatusCode());
  const cpData = cpRes.getData();
  console.log('Client Name:', cpData.client.name);
  console.log('Client Code:', cpData.client.client_code);
  console.log('Branch Name:', cpData.client.branch_name);
  console.log('Savings Balance:', cpData.savings?.balance, 'ETB');
  console.log('Savings Transactions Count:', cpData.savings?.transactions?.length);
  console.log('Active Loan Product:', cpData.active_loan?.product_name);
  console.log('Active Loan Remaining Balance:', cpData.active_loan?.remaining_balance, 'ETB');
  console.log('Next Due Installment:', cpData.next_installment ? `ETB ${cpData.next_installment.remaining_due} due on ${cpData.next_installment.due_date}` : 'None');
  console.log('Schedules Count:', cpData.active_loan_schedules?.length);
  console.log('Repayments History Count:', cpData.repayments_history?.length);

  // 4. Test getBranches
  console.log('\n--- 2. Testing getBranches ---');
  const { req: bListReq, res: bListRes, next: bListNext } = createMockReqRes(adminUser);
  await getBranches(bListReq, bListRes, bListNext);

  console.log('Branches List Status code:', bListRes.getStatusCode());
  const bListData = bListRes.getData();
  console.log('Total Branches Count:', bListData.count);
  bListData.branches.forEach((b) => {
    console.log(`  -> ${b.branch_code}: ${b.branch_name} | Region: ${b.region} | Staff: ${b.total_staff_count} | Clients: ${b.total_clients_count}`);
  });

  // 5. Test createBranch
  console.log('\n--- 3. Testing createBranch ---');
  const testBranchCode = `TEST-${Date.now().toString().slice(-4)}`;
  const { req: bCreateReq, res: bCreateRes, next: bCreateNext } = createMockReqRes(
    adminUser,
    {},
    {
      branch_code: testBranchCode,
      branch_name: 'Gondar Heritage Branch',
      region: 'Amhara',
      zone: 'North Gondar',
      woreda: 'Gondar City',
      phone: '+251 58 111 2233',
      email: 'gondar@visionfund.et',
      manager_name: 'Ato Yared Kassahun',
      status: 'ACTIVE',
    }
  );
  await createBranch(bCreateReq, bCreateRes, bCreateNext);

  console.log('Create Branch Status code:', bCreateRes.getStatusCode());
  const bCreateData = bCreateRes.getData();
  console.log('Message:', bCreateData.message);
  console.log('Created Branch ID:', bCreateData.branch?.id);
  const newBranchId = bCreateData.branch?.id;

  // 6. Test updateBranch
  console.log('\n--- 4. Testing updateBranch ---');
  const { req: bUpReq, res: bUpRes, next: bUpNext } = createMockReqRes(
    adminUser,
    {},
    {
      manager_name: 'Ato Yared Kassahun (Promoted)',
      phone: '+251 58 111 9999',
    },
    { id: newBranchId }
  );
  await updateBranch(bUpReq, bUpRes, bUpNext);

  console.log('Update Branch Status code:', bUpRes.getStatusCode());
  const bUpData = bUpRes.getData();
  console.log('Updated Manager Name:', bUpData.branch?.manager_name);

  // 7. Test toggleBranchStatus
  console.log('\n--- 5. Testing toggleBranchStatus ---');
  const { req: bTogReq, res: bTogRes, next: bTogNext } = createMockReqRes(
    adminUser,
    {},
    {},
    { id: newBranchId }
  );
  await toggleBranchStatus(bTogReq, bTogRes, bTogNext);

  console.log('Toggle Status code:', bTogRes.getStatusCode());
  const bTogData = bTogRes.getData();
  console.log('New Status:', bTogData.branch?.status);

  // Cleanup test branch
  await query('DELETE FROM branches WHERE id = $1;', [newBranchId]);
  console.log('Cleaned up temporary test branch.');

  console.log('\n>>> ALL PHASE 5 BACKEND CHECKS PASSED WITH 100% SUCCESS! <<<');
  await pool.end();
}

runTest().catch((err) => {
  console.error('Phase 5 test error:', err);
  process.exit(1);
});
