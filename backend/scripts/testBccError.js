import dotenv from 'dotenv';
dotenv.config();

import { query, pool } from '../src/config/db.js';
import { bccReviewLoan } from '../src/controllers/loanController.js';

async function testReview() {
  const loanId = '0d3e4e86-1cfd-41f1-b53c-9751a1de03ae';
  
  // Find a BCC user or admin
  const userRes = await query("SELECT * FROM users WHERE role IN ('bcc', 'admin') LIMIT 1;");
  const user = userRes.rows[0];
  console.log('Testing with user:', user.email, 'Role:', user.role);

  const req = {
    params: { id: loanId },
    body: { action: 'approve', remarks: 'Test approval from script' },
    user: { id: user.id, role: user.role, email: user.email },
    headers: {},
    socket: {},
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
  };

  const next = (err) => {
    console.error('--- NEXT CALLED WITH ERROR ---');
    console.error(err);
  };

  try {
    await bccReviewLoan(req, res, next);
    console.log('Response Status:', statusCode);
    console.log('Response Data:', responseData);
  } catch (err) {
    console.error('Caught error in testReview:', err);
  } finally {
    await pool.end();
  }
}

testReview();
