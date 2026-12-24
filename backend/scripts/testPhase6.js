import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';
import { createClient, getClients, updateClient } from '../src/controllers/clientController.js';
import { getUsers, deleteUser, reactivateUser } from '../src/controllers/userController.js';
import { getLoanProducts, getLoans } from '../src/controllers/loanController.js';
import { getBranches } from '../src/controllers/branchController.js';

const mockReqRes = (user, queryParams = {}, body = {}, params = {}) => {
  const req = {
    user,
    query: queryParams,
    body,
    params,
    files: {},
    headers: { 'x-forwarded-for': '127.0.0.1' },
    socket: { remoteAddress: '127.0.0.1' },
    ip: '127.0.0.1',
  };
  let statusCode = 200;
  let data = null;
  const res = {
    status(c) { statusCode = c; return this; },
    json(d) { data = d; return this; },
    getStatus: () => statusCode,
    getData: () => data,
  };
  const next = (err) => { throw err; };
  return { req, res, next };
};

async function runTests() {
  console.log('=== PHASE 6 VERIFICATION SUITE ===\n');
  let passed = 0;
  let failed = 0;

  const assert = (label, condition, detail = '') => {
    if (condition) {
      console.log(`  [PASS] ${label}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${label} ${detail ? '— ' + detail : ''}`);
      failed++;
    }
  };

  const adminRes = await query("SELECT * FROM users WHERE role = 'admin' LIMIT 1;");
  const admin = adminRes.rows[0];
  assert('Admin user found', !!admin);

  // 1. Check all existing clients have valid 8-12 digit unique account numbers
  const invalidAccRes = await query("SELECT COUNT(*) FROM clients WHERE account_number IS NULL OR account_number !~ '^[0-9]{8,12}$';");
  assert('All existing clients have valid 8-12 digit account_number', parseInt(invalidAccRes.rows[0].count, 10) === 0);

  const mismatchRes = await query(`
    SELECT COUNT(*) FROM savings_accounts sa
    JOIN clients c ON sa.client_id = c.id
    WHERE sa.account_number IS DISTINCT FROM c.account_number;
  `);
  assert('All savings_accounts match clients.account_number', parseInt(mismatchRes.rows[0].count, 10) === 0);

  // 2. Reject missing / invalid / non-digit account_number on createClient
  const missingAcc = mockReqRes(admin, {}, { first_name: 'Test', last_name: 'One', national_id: 'TEST-NID-MISS' });
  await createClient(missingAcc.req, missingAcc.res, missingAcc.next);
  assert('createClient rejects missing account_number (400)', missingAcc.res.getStatus() === 400);

  const shortAcc = mockReqRes(admin, {}, { first_name: 'Test', last_name: 'Two', national_id: 'TEST-NID-SHORT', account_number: '12345' });
  await createClient(shortAcc.req, shortAcc.res, shortAcc.next);
  assert('createClient rejects < 8 digits (400)', shortAcc.res.getStatus() === 400);

  const alphaAcc = mockReqRes(admin, {}, { first_name: 'Test', last_name: 'Three', national_id: 'TEST-NID-ALPHA', account_number: 'AB123456' });
  await createClient(alphaAcc.req, alphaAcc.res, alphaAcc.next);
  assert('createClient rejects non-digit account_number (400)', alphaAcc.res.getStatus() === 400);

  // 3. Create valid client + unified savings account
  const testAccNum = '9999887766';
  const testNid = `TEST-NID-${Date.now()}`;
  const okCreate = mockReqRes(admin, {}, {
    first_name: 'PhaseSix',
    last_name: 'Verifier',
    national_id: testNid,
    account_number: testAccNum,
    phone: '0911223344',
  });
  await createClient(okCreate.req, okCreate.res, okCreate.next);
  assert('createClient succeeds with valid 10-digit account_number (201)', okCreate.res.getStatus() === 201);
  const createdClient = okCreate.res.getData()?.client;
  const createdSav = okCreate.res.getData()?.savings_account;
  assert('Auto-created savings account uses client account_number', createdSav?.account_number === testAccNum);

  // 4. Reject duplicate account_number
  const dupCreate = mockReqRes(admin, {}, {
    first_name: 'Dup',
    last_name: 'Tester',
    national_id: `TEST-DUP-${Date.now()}`,
    account_number: testAccNum,
  });
  await createClient(dupCreate.req, dupCreate.res, dupCreate.next);
  assert('createClient rejects duplicate account_number (409)', dupCreate.res.getStatus() === 409);

  // 5. Reject mutating account_number via updateClient
  const mutateAcc = mockReqRes(admin, {}, { account_number: '8888776655', first_name: 'Renamed' }, { id: createdClient.id });
  await updateClient(mutateAcc.req, mutateAcc.res, mutateAcc.next);
  assert('updateClient blocks changing account_number (400)', mutateAcc.res.getStatus() === 400);

  // 6. Search by account_number via getClients
  const searchAcc = mockReqRes(admin, { search: testAccNum, page: 1, limit: 10 });
  await getClients(searchAcc.req, searchAcc.res, searchAcc.next);
  const found = searchAcc.res.getData()?.clients || [];
  assert('getClients searches by account_number accurately', found.length === 1 && found[0].id === createdClient.id);

  // 7. Clean up test client
  await query('DELETE FROM savings_accounts WHERE client_id = $1;', [createdClient.id]);
  await query('DELETE FROM clients WHERE id = $1;', [createdClient.id]);

  // 8. Test getUsers pagination & reactivateUser on a non-admin user
  const listUsers = mockReqRes(admin, { page: 1, limit: 5 });
  await getUsers(listUsers.req, listUsers.res, listUsers.next);
  const luData = listUsers.res.getData();
  assert('getUsers supports pagination & summary counts', luData?.total_pages >= 1 && typeof luData?.active_count === 'number');

  const otherUserRes = await query("SELECT * FROM users WHERE id != $1 LIMIT 1;", [admin.id]);
  const targetUser = otherUserRes.rows[0];
  if (targetUser) {
    const origActive = targetUser.is_active;
    const deact = mockReqRes(admin, {}, {}, { id: targetUser.id });
    await deleteUser(deact.req, deact.res, deact.next);
    assert('deleteUser deactivates target user (200)', deact.res.getStatus() === 200 && deact.res.getData()?.user?.is_active === false);

    const react = mockReqRes(admin, {}, {}, { id: targetUser.id });
    await reactivateUser(react.req, react.res, react.next);
    assert('reactivateUser reactivates target user (200)', react.res.getStatus() === 200 && react.res.getData()?.user?.is_active === true);

    if (!origActive) {
      await query('UPDATE users SET is_active = false WHERE id = $1;', [targetUser.id]);
    }
  }

  // 9. Test cached endpoints (products & branches)
  const p1 = mockReqRes(admin);
  await getLoanProducts(p1.req, p1.res, p1.next);
  const p2 = mockReqRes(admin);
  await getLoanProducts(p2.req, p2.res, p2.next);
  assert('getLoanProducts returns products cleanly (200)', p1.res.getStatus() === 200 && p2.res.getStatus() === 200);

  const b1 = mockReqRes(admin);
  await getBranches(b1.req, b1.res, b1.next);
  assert('getBranches returns branches cleanly (200)', b1.res.getStatus() === 200 && b1.res.getData()?.branches?.length > 0);

  // 10. Test getLoans applied_by filter
  const l1 = mockReqRes(admin, { applied_by: admin.id });
  await getLoans(l1.req, l1.res, l1.next);
  assert('getLoans supports applied_by filter (200)', l1.res.getStatus() === 200);

  console.log(`\n=== SUMMARY: ${passed} PASSED, ${failed} FAILED ===`);
  await pool.end();
  if (failed > 0) process.exit(1);
}

runTests().catch(async (err) => {
  console.error('Test suite error:', err);
  await pool.end();
  process.exit(1);
});
