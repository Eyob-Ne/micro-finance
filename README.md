# Digital Microfinance Management System (DMMS)

A full-stack **Digital Microfinance Management System (DMMS)** developed as a final-year project at Mekdela Amba University. The system digitizes microfinance operations, including client management, loan processing, savings, repayments, cash reconciliation, and financial reporting.

## Key Features

- **Client Management:** Register, manage, and maintain client information and KYC documents.
- **Loan Management:** Loan applications, credit appraisal, collateral and guarantor verification, and multi-level loan approval.
- **Savings Management:** Manage savings accounts, deposits, withdrawals, and account balances.
- **Repayment Management:** Process loan repayments, calculate penalties, and track outstanding balances.
- **Credit Approval:** Branch Credit Committee (BCC) review and Branch Manager approval.
- **Cash Management:** Cashier transactions, printable receipts, and daily cash reconciliation.
- **Portfolio Management:** Monitor overdue loans, Portfolio at Risk (PAR), and loan recovery activities.
- **Reports & Analytics:** Generate financial reports, performance summaries, and transaction reports.
- **User Management:** Role-based access control and activity monitoring.
- **Customer Portal:** Allow customers to view loan progress, repayment schedules, and savings information.

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| Authentication | JWT, bcryptjs |
| API Communication | Axios |
| File Storage | Supabase Storage |
| Notifications | React Hot Toast |

## User Roles

| Role | Responsibilities |
|---|---|
| Admin | Manage users, branches, loan products, and system settings |
| Branch Manager | Approve high-value loans and monitor branch operations |
| Branch Credit Committee (BCC) | Review and approve loan applications |
| Loan Officer | Register clients and process loan applications |
| Cashier / Teller | Handle disbursements, repayments, and savings transactions |
| Customer | Access personal loan and savings information |

## System Architecture

The system follows a three-tier architecture:

1. **Presentation Layer:** React-based user interface.
2. **Application Layer:** Node.js and Express REST API.
3. **Database Layer:** PostgreSQL for secure data storage.

## Security

- JWT-based authentication.
- Password hashing using bcryptjs.
- Role-based access control.
- Protected API endpoints.
- Audit logging for important system activities.



## Project Information

**Project Title:** Digital Microfinance Management System (DMMS)  
**Institution:** Mekdela Amba University  
**Project Type:** Final Year Project  
**Architecture:** Full-Stack Web Application
