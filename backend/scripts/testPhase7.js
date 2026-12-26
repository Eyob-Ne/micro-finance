import express from 'express';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { query, pool } from '../src/config/db.js';
import errorHandler from '../src/middleware/errorHandler.js';
import authRoutes from '../src/routes/authRoutes.js';
import userRoutes from '../src/routes/userRoutes.js';
import clientRoutes from '../src/routes/clientRoutes.js';
import loanRoutes from '../src/routes/loanRoutes.js';
import repaymentRoutes from '../src/routes/repaymentRoutes.js';
import savingsRoutes from '../src/routes/savingsRoutes.js';
import reportRoutes from '../src/routes/reportRoutes.js';
import branchRoutes from '../src/routes/branchRoutes.js';
import roleRoutes from '../src/routes/roleRoutes.js';
import reconciliationRoutes from '../src/routes/reconciliationRoutes.js';
import arrearsRoutes from '../src/routes/arrearsRoutes.js';

dotenv.config();

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/repayments', repaymentRoutes);
app.use('/api/savings', savingsRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/reconciliation', reconciliationRoutes);
app.use('/api/arrears', arrearsRoutes);
app.use(errorHandler);

const makeToken = (user) =>
  jwt.sign(
    { id: user.id, role: user.role, branch_id: user.branch_id, email: user.email },
    process.env.JWT_SECRET || 'fallback_secret',
    { expiresIn: '1h' }
  );

let passed = 0;
let failed = 0;
const assert = (name, cond, detail = '') => {
  if (cond) {
    passed++;
    console.log(`  PASS: ${name}`);
  } else {
    failed++;
    console.error(`  FAIL: ${name} ${detail ? `(${detail})` : ''}`);
  }
};

async function run() {
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api`;

  const req = async (method, path, token, body) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, data: json };
  };

  const cleanup = {
    clientIds: [],
    loanIds: [],
    userIds: [],
    branchIds: [],
    roleIds: [],
  };

  try {
    console.log('\n=== Phase 7 Security & Branch Isolation Tests ===\n');

    // Find admin and two active branches
    const adminRes = await query("SELECT * FROM users WHERE role = 'admin' AND is_active = true LIMIT 1;");
    const branchesRes = await query("SELECT * FROM branches WHERE status = 'ACTIVE' ORDER BY branch_code ASC LIMIT 2;");
    const productRes = await query("SELECT * FROM loan_products WHERE is_active = true LIMIT 1;");

    if (adminRes.rows.length === 0 || branchesRes.rows.length < 2 || productRes.rows.length === 0) {
      throw new Error('Prerequisite data missing: need 1 admin, 2 active branches, 1 active loan product.');
    }

    const admin = adminRes.rows[0];
    const adminToken = makeToken(admin);
    const branchA = branchesRes.rows[0];
    const branchB = branchesRes.rows[1];
    const product = productRes.rows[0];
    const ts = Date.now().toString().slice(-6);
    const passHash = await bcrypt.hash('Test@1234', 10);

    // Create temp manager A, employee A (loan_officer), manager B
    const mkUser = async (name, email, role, branchId) => {
      const r = await query(
        `INSERT INTO users (full_name, email, password_hash, role, branch_id, is_active, created_at)
         VALUES ($1, $2, $3, $4, $5, true, NOW()) RETURNING *;`,
        [name, email, passHash, role, branchId]
      );
      cleanup.userIds.push(r.rows[0].id);
      return r.rows[0];
    };

    const mgrA = await mkUser('Test Mgr A', `mgra_${ts}@dmms.test`, 'manager', branchA.id);
    const empA = await mkUser('Test Emp A', `empa_${ts}@dmms.test`, 'loan_officer', branchA.id);
    const mgrB = await mkUser('Test Mgr B', `mgrb_${ts}@dmms.test`, 'manager', branchB.id);

    const mgrAToken = makeToken(mgrA);
    const empAToken = makeToken(empA);

    // Create temp clients in Branch A and Branch B (+ savings accounts)
    const mkClient = async (first, last, acc, nat, branchId) => {
      const c = await query(
        `INSERT INTO clients (first_name, last_name, national_id, account_number, branch_id, created_by, is_active, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, true, NOW()) RETURNING *;`,
        [first, last, nat, acc, branchId, admin.id]
      );
      const client = c.rows[0];
      cleanup.clientIds.push(client.id);
      const sa = await query(
        `INSERT INTO savings_accounts (client_id, account_number, balance, created_at)
         VALUES ($1, $2, 1000, NOW()) RETURNING *;`,
        [client.id, client.account_number]
      );
      return { client, savings: sa.rows[0] };
    };

    const { client: clientA, savings: savingsA } = await mkClient('Cli', 'BranchA', `91${ts}01`.slice(0, 10), `NID-A-${ts}`, branchA.id);
    const { client: clientB, savings: savingsB } = await mkClient('Cli', 'BranchB', `92${ts}02`.slice(0, 10), `NID-B-${ts}`, branchB.id);

    // Create temp loan for Branch B client
    const loanBRes = await query(
      `INSERT INTO loans (client_id, branch_id, product_id, loan_code, principal, interest_amount, total_repayable, status, applied_by, applied_at)
       VALUES ($1, $2, $3, $4, 5000, 500, 5500, 'pending', $5, NOW()) RETURNING *;`,
      [clientB.id, branchB.id, product.id, `LN-TST-${ts}`, mgrB.id]
    );
    const loanB = loanBRes.rows[0];
    cleanup.loanIds.push(loanB.id);

    // 1. Branch A Manager CAN find and read Branch B client globally (no duplicate needed)
    const r1 = await req('GET', `/clients/${clientB.id}`, mgrAToken);
    assert('1. Branch A Manager can read Branch B client globally (200)', r1.status === 200 && r1.data?.client?.branch_id === branchB.id, `got ${r1.status}`);

    // 1b. Branch A Manager client search finds Branch B client while preserving original branch_id
    const r1b = await req('GET', `/clients?search=${encodeURIComponent(clientB.account_number)}&limit=10`, mgrAToken);
    assert(
      '1b. Branch A Manager finds Branch B client via global search (home branch preserved)',
      r1b.status === 200 && r1b.data.clients.some((c) => c.id === clientB.id && c.branch_id === branchB.id),
      `status=${r1b.status}`
    );

    // 1c. Branch A Manager CANNOT modify or delete Branch B client (403)
    const r1c = await req('PUT', `/clients/${clientB.id}`, mgrAToken, { first_name: 'Hacked' });
    const r1d = await req('DELETE', `/clients/${clientB.id}`, mgrAToken);
    assert('1c. Branch A Manager blocked from editing Branch B client (403)', r1c.status === 403, `got ${r1c.status}`);
    assert('1d. Branch A Manager blocked from deleting Branch B client (403)', r1d.status === 403, `got ${r1d.status}`);

    // 2. Branch A Manager cannot access Branch B loans
    const r2 = await req('GET', `/loans/${loanB.id}`, mgrAToken);
    assert('2. Branch A Manager blocked from Branch B loan (403)', r2.status === 403, `got ${r2.status}`);

    // 3. Savings search endpoint works across all branches and returns empty on blank search
    const r3empty = await req('GET', '/savings/search-clients', mgrAToken);
    assert('3. Savings search returns empty list when query is blank', r3empty.status === 200 && r3empty.data.clients.length === 0, `got ${r3empty.status}`);
    const r3search = await req('GET', `/savings/search-clients?search=${encodeURIComponent(clientB.account_number)}`, mgrAToken);
    assert(
      '3b. Savings search finds Branch B client by account number',
      r3search.status === 200 && r3search.data.clients.some((c) => c.id === clientB.id),
      `got ${r3search.status}`
    );
    const r3acct = await req('GET', `/savings/client/${clientB.id}`, mgrAToken);
    assert('3c. Branch A Manager can view visiting Branch B client savings (200)', r3acct.status === 200, `got ${r3acct.status}`);

    // 3d. Cross-branch deposit & withdrawal succeed and update balance accurately
    const r3dep = await req('POST', '/savings/deposit', mgrAToken, { account_id: savingsB.id, amount: 250, payment_method: 'cash' });
    assert('3d. Cross-branch savings deposit succeeds (200)', r3dep.status === 200 && Number(r3dep.data?.account?.balance) === 1250, `got ${r3dep.status}`);
    const r3wth = await req('POST', '/savings/withdraw', mgrAToken, { account_id: savingsB.id, amount: 250, payment_method: 'cash' });
    assert('3e. Cross-branch savings withdrawal succeeds (200)', r3wth.status === 200 && Number(r3wth.data?.account?.balance) === 1000, `got ${r3wth.status}`);
    const r3over = await req('POST', '/savings/withdraw', mgrAToken, { account_id: savingsB.id, amount: 99999, payment_method: 'cash' });
    assert('3f. Savings withdrawal rejects insufficient balance (400)', r3over.status === 400, `got ${r3over.status}`);

    // 4. Branch A Manager cannot view Branch B employees
    const r4 = await req('GET', `/users?branch_id=${branchB.id}&limit=100`, mgrAToken);
    assert(
      '4. Branch A Manager only sees own branch employees (no Branch B, no Admin)',
      r4.status === 200 &&
        !r4.data.users.some((u) => u.id === mgrB.id) &&
        !r4.data.users.some((u) => u.role === 'admin'),
      `status=${r4.status}, users=${r4.data.users?.map((u) => u.email).join(',')}`
    );

    // 5. Branch A Manager cannot create a user
    const r5 = await req('POST', '/users', mgrAToken, {
      full_name: 'Bad User',
      email: `bad_${ts}@dmms.test`,
      password: 'Password1!',
      role: 'cashier',
      branch_id: branchA.id,
    });
    assert('5. Branch A Manager blocked from creating user (403)', r5.status === 403, `got ${r5.status}`);

    // 6. Branch A Manager cannot assign or modify roles
    const r6a = await req('POST', '/roles', mgrAToken, { name: `hack_${ts}`, display_name: 'Hack Role' });
    const r6b = await req('PUT', `/users/${empA.id}`, mgrAToken, { role: 'manager' });
    assert('6. Branch A Manager blocked from creating role definitions (403)', r6a.status === 403, `got ${r6a.status}`);
    assert('6b. Branch A Manager blocked from changing employee role (403)', r6b.status === 403, `got ${r6b.status}`);

    // 7. Branch A Manager cannot create or modify branches
    const r7a = await req('POST', '/branches', mgrAToken, { branch_code: `H${ts}`, branch_name: 'Hack Branch' });
    const r7b = await req('PUT', `/branches/${branchA.id}`, mgrAToken, { branch_name: 'Hacked' });
    assert('7. Branch A Manager blocked from creating branch (403)', r7a.status === 403, `got ${r7a.status}`);
    assert('7b. Branch A Manager blocked from modifying branch (403)', r7b.status === 403, `got ${r7b.status}`);

    // 8 & 9. Employee cannot change their own branch or role by modifying API request
    const r8 = await req('PUT', `/users/${empA.id}`, empAToken, { branch_id: branchB.id });
    const r9 = await req('PUT', `/users/${empA.id}`, empAToken, { role: 'admin' });
    assert('8. Employee blocked from changing own branch (403)', r8.status === 403, `got ${r8.status}`);
    assert('9. Employee blocked from changing own role (403)', r9.status === 403, `got ${r9.status}`);

    // 10. Admin can access and manage all branches
    const r10a = await req('GET', '/clients?limit=100', adminToken);
    const r10b = await req('GET', `/loans/${loanB.id}`, adminToken);
    const r10c = await req('GET', '/roles', adminToken);
    assert(
      '10. Admin accesses clients across both branches',
      r10a.status === 200 &&
        r10a.data.clients.some((c) => c.id === clientA.id) &&
        r10a.data.clients.some((c) => c.id === clientB.id),
      `status=${r10a.status}`
    );
    assert('10b. Admin accesses Branch B loan (200)', r10b.status === 200, `got ${r10b.status}`);
    assert('10c. Admin accesses roles list (200)', r10c.status === 200 && r10c.data.roles.length >= 6, `got ${r10c.status}`);

    // 11. Admin can create employee, assign branch & role; and create custom role
    const r11role = await req('POST', '/roles', adminToken, {
      name: `fin_test_${ts}`,
      display_name: 'Finance Officer Test',
      description: 'Temp test role',
    });
    assert('11. Admin creates custom role (201)', r11role.status === 201, `got ${r11role.status}: ${r11role.data?.error}`);
    if (r11role.data?.role?.id) cleanup.roleIds.push(r11role.data.role.id);

    const r11user = await req('POST', '/users', adminToken, {
      full_name: 'Temp Created User',
      email: `tmp_${ts}@dmms.test`,
      password: 'Password1!',
      role: 'cashier',
      branch_id: branchA.id,
    });
    assert(
      '11b. Admin creates employee assigned to Branch A (201)',
      r11user.status === 201 && r11user.data?.user?.branch_id === branchA.id,
      `got ${r11user.status}: ${r11user.data?.error}`
    );
    if (r11user.data?.user?.id) cleanup.userIds.push(r11user.data.user.id);

    // 12. User assigned to Branch A can read clients globally, but cannot modify Branch B client
    const r12a = await req('GET', `/clients/${clientA.id}`, empAToken);
    const r12b = await req('GET', `/clients/${clientB.id}`, empAToken);
    const r12c = await req('PUT', `/clients/${clientB.id}`, empAToken, { first_name: 'NoEdit' });
    assert('12. Branch A employee can access Branch A client (200)', r12a.status === 200, `got ${r12a.status}`);
    assert('12b. Branch A employee can view Branch B client globally (200)', r12b.status === 200, `got ${r12b.status}`);
    assert('12c. Branch A employee blocked from modifying Branch B client (403)', r12c.status === 403, `got ${r12c.status}`);

    // Unauthenticated check
    const rUnauth = await req('GET', '/clients');
    assert('13. Unauthenticated request returns 401', rUnauth.status === 401, `got ${rUnauth.status}`);

    // Branch creation with manager assignment check
    const rBr = await req('POST', '/branches', adminToken, {
      branch_code: `TST-${ts}`,
      branch_name: `Temp Test Branch ${ts}`,
      manager_id: mgrB.id,
    });
    assert(
      '14. Admin creates branch with real assigned manager_id (201)',
      rBr.status === 201 && rBr.data?.branch?.manager_user_id === mgrB.id,
      `got ${rBr.status}: ${rBr.data?.error}`
    );
    if (rBr.data?.branch?.id) cleanup.branchIds.push(rBr.data.branch.id);

    // Keep savingsA referenced to avoid unused warning
    void savingsA;

    console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  } finally {
    // Cleanup temporary test records safely
    for (const id of cleanup.loanIds) {
      await query('DELETE FROM loans WHERE id = $1;', [id]).catch(() => {});
    }
    for (const id of cleanup.clientIds) {
      await query('DELETE FROM savings_transactions WHERE account_id IN (SELECT id FROM savings_accounts WHERE client_id = $1);', [id]).catch(() => {});
      await query('DELETE FROM savings_accounts WHERE client_id = $1;', [id]).catch(() => {});
      await query('DELETE FROM clients WHERE id = $1;', [id]).catch(() => {});
    }
    for (const id of cleanup.branchIds) {
      await query('UPDATE users SET branch_id = NULL WHERE branch_id = $1;', [id]).catch(() => {});
      await query('DELETE FROM branches WHERE id = $1;', [id]).catch(() => {});
    }
    for (const id of cleanup.userIds) {
      await query('DELETE FROM audit_logs WHERE user_id = $1;', [id]).catch(() => {});
      await query('DELETE FROM users WHERE id = $1;', [id]).catch(() => {});
    }
    for (const id of cleanup.roleIds) {
      await query('DELETE FROM roles WHERE id = $1;', [id]).catch(() => {});
    }
    await query('DELETE FROM audit_logs WHERE action IN ($1, $2, $3) AND details::text LIKE $4;', [
      'CREATE_ROLE',
      'CREATE_USER',
      'CREATE_BRANCH',
      '%test%',
    ]).catch(() => {});
    server.close();
    await pool.end();
    if (failed > 0) process.exit(1);
  }
}

run().catch((err) => {
  console.error('Test runner error:', err);
  process.exit(1);
});
