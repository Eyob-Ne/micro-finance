import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  Wallet,
  PiggyBank,
  Calendar,
  Clock,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Phone,
  Building,
  CreditCard,
  Printer,
  ChevronRight,
  Loader2,
  HelpCircle,
  Receipt,
  User,
  ShieldCheck,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import api from '../../api/axios.js';
import { useAuth } from '../../context/AuthContext.jsx';
import ReceiptModal from '../../components/ReceiptModal.jsx';

export default function CustomerDashboard() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [portalData, setPortalData] = useState(null);
  const [activeTab, setActiveTab] = useState('loan'); // 'loan' | 'savings' | 'repayments' | 'branch'
  const [activeReceipt, setActiveReceipt] = useState(null);

  const fetchPortalData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/customer/portal');
      setPortalData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load client account information');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPortalData();
  }, []);

  const client = portalData?.client;
  const savings = portalData?.savings;
  const activeLoan = portalData?.active_loan;
  const nextInstallment = portalData?.next_installment;
  const schedules = portalData?.active_loan_schedules || [];
  const repayments = portalData?.repayments_history || [];

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-slate-500">
        <Loader2 className="h-10 w-10 animate-spin text-emerald-600" />
        <p className="text-sm font-semibold">Loading your microfinance accounts...</p>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center bg-white my-6">
        <User className="mx-auto h-12 w-12 text-slate-400" />
        <h3 className="mt-4 text-lg font-bold text-slate-800">No Client Account Linked</h3>
        <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
          Your user profile is not yet associated with a microfinance borrower or savings account. Please contact your local Vision Fund branch to link your national ID.
        </p>
      </div>
    );
  }

  // Calculate loan repayment progress percentage
  const totalRepayable = Number(activeLoan?.total_repayable || 0);
  const totalPaid = Number(activeLoan?.total_paid || 0);
  const progressPercent = totalRepayable > 0 ? Math.min(100, Math.round((totalPaid / totalRepayable) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Customer Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-teal-900 to-emerald-800 p-6 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/4 h-60 w-60 rounded-full bg-teal-400/20 blur-3xl" />

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-emerald-100 backdrop-blur">
                <ShieldCheck className="h-3.5 w-3.5" /> Customer Self-Service Portal
              </span>
              <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-950 uppercase tracking-wide">
                Vision Fund Member
              </span>
            </div>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Welcome, {client.name}
            </h1>
            <p className="mt-1 text-xs text-emerald-100/80">
              Account #: <strong className="font-mono text-amber-300">{client.account_number || savings?.account_number || '—'}</strong> | Client Code: <strong className="font-mono text-white">{client.client_code}</strong> | National ID: <strong className="font-mono text-white">{client.national_id || 'N/A'}</strong>
            </p>
            <p className="text-xs text-emerald-100/80 mt-0.5">
              Branch: <strong>{client.branch_name || 'Main Branch'}</strong> ({client.branch_code || 'MMB-01'})
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={fetchPortalData}
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/20 px-4 py-2.5 text-xs font-bold text-white shadow-md backdrop-blur transition hover:bg-white/25"
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          </div>
        </div>
      </section>

      {/* 3 Overview Financial Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Savings Card */}
        <div className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <PiggyBank className="h-4 w-4" />
              </span>
              Savings Balance
            </span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
              Active
            </span>
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-900">
              ETB {Number(savings?.balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5">
              Account #: {client.account_number || savings?.account_number || '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('savings')}
            className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-50 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition"
          >
            View Account Statements <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Active Loan Card */}
        <div className="rounded-3xl border border-sky-100 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <Wallet className="h-4 w-4" />
              </span>
              Outstanding Loan
            </span>
            {activeLoan ? (
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[10px] font-bold text-sky-800 uppercase">
                {activeLoan.status}
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                None
              </span>
            )}
          </div>
          {activeLoan ? (
            <div>
              <div className="text-2xl font-extrabold text-slate-900">
                ETB {Number(activeLoan.remaining_balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-500 mt-1">
                <span>{activeLoan.product_name}</span>
                <span>{progressPercent}% Paid</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-700"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-2 italic">You currently have no active loan facility.</p>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('loan')}
            className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-sky-50 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100 transition"
          >
            View Repayment Schedule <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Next Payment Due Card */}
        <div className="rounded-3xl border border-amber-100 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Calendar className="h-4 w-4" />
              </span>
              Next Due Payment
            </span>
            {nextInstallment?.days_overdue > 0 ? (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                Overdue
              </span>
            ) : nextInstallment ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                Upcoming
              </span>
            ) : (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                Settled
              </span>
            )}
          </div>
          {nextInstallment ? (
            <div>
              <div className="text-2xl font-extrabold text-amber-950">
                ETB {Number(nextInstallment.remaining_due).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                Due Date: <strong className="text-slate-900">{new Date(nextInstallment.due_date).toLocaleDateString()}</strong>
              </p>
              {nextInstallment.days_overdue > 0 && (
                <p className="text-[11px] text-rose-600 font-bold mt-0.5">
                  Past due by {nextInstallment.days_overdue} days
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-2 italic">All scheduled installments are up to date!</p>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('repayments')}
            className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-amber-50 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 transition"
          >
            Payment Receipts History <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="border-b border-slate-200">
        <div className="flex gap-4 text-xs font-bold">
          {[
            { key: 'loan', label: 'Repayment Schedule & Active Loan', icon: Wallet },
            { key: 'savings', label: 'Savings Statement', icon: PiggyBank },
            { key: 'repayments', label: 'Repayment Receipts', icon: Receipt },
            { key: 'branch', label: 'Branch Support & Contacts', icon: Building },
          ].map((tab) => {
            const Icon = tab.icon;
            const isSel = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 pb-3 pt-1 border-b-2 transition ${
                  isSel
                    ? 'border-emerald-600 text-emerald-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`h-4 w-4 ${isSel ? 'text-emerald-600' : 'text-slate-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: REPAYMENT SCHEDULE */}
      {activeTab === 'loan' && (
        <section className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Official Loan Installment Schedule</h3>
              <p className="text-xs text-slate-500">
                Track each installment due date, principal/interest split, and payment confirmation.
              </p>
            </div>
            {activeLoan && (
              <span className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                Loan #{activeLoan.id.substring(0, 8)} | {activeLoan.term_months} Months
              </span>
            )}
          </div>

          {schedules.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No repayment schedules available.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/70">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600 border-b border-slate-200/70">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3 text-right">Principal</th>
                    <th className="px-4 py-3 text-right">Interest</th>
                    <th className="px-4 py-3 text-right">Installment Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schedules.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-4 py-3 font-bold text-slate-700">{s.installment_no}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        {new Date(s.due_date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        ETB {Number(s.principal_due).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        ETB {Number(s.interest_due).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        ETB {Number(s.total_due).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">
                        ETB {Number(s.amount_paid).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            s.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : s.status === 'overdue'
                              ? 'bg-rose-100 text-rose-800'
                              : s.status === 'partial'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: SAVINGS STATEMENT */}
      {activeTab === 'savings' && (
        <section className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Savings Ledger & Statements</h3>
              <p className="text-xs text-slate-500">
                Account #{client.account_number || savings?.account_number} — Vision Fund Passbook Ledger
              </p>
            </div>
            <span className="text-lg font-extrabold text-emerald-800">
              Balance: ETB {Number(savings?.balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>

          {!savings?.transactions || savings.transactions.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No savings transactions on record.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/70">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600 border-b border-slate-200/70">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Transaction Type</th>
                    <th className="px-4 py-3">Receipt / Ref</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {savings.transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-4 py-3 text-slate-700">
                        {new Date(tx.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                            tx.type === 'deposit'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {tx.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                        {tx.receipt_number || 'N/A'}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-bold ${
                          tx.type === 'deposit' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {tx.type === 'deposit' ? '+' : '-'}ETB {Number(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        ETB {Number(tx.balance_after).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: REPAYMENT RECEIPTS */}
      {activeTab === 'repayments' && (
        <section className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Repayment Receipts</h3>
              <p className="text-xs text-slate-500">
                Official payment certificates and transaction vouchers.
              </p>
            </div>
          </div>

          {repayments.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No repayment payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/70">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600 border-b border-slate-200/70">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Receipt Number</th>
                    <th className="px-4 py-3">Payment Method</th>
                    <th className="px-4 py-3 text-right">Amount Paid</th>
                    <th className="px-4 py-3 text-right">Receipt Voucher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {repayments.map((rep) => (
                    <tr key={rep.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-4 py-3 text-slate-700">
                        {new Date(rep.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {rep.receipt_number || `REC-${rep.id.substring(0, 8)}`}
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-600 font-medium">
                        {rep.payment_method?.replace('_', ' ') || 'Cash'}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-emerald-800">
                        ETB {Number(rep.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveReceipt({
                              receipt_number: rep.receipt_number || `REC-${rep.id.substring(0, 8)}`,
                              transaction_type: 'Loan Repayment',
                              payment_date: rep.created_at,
                              client_name: client.name,
                              account_number: client.account_number || savings?.account_number,
                              national_id: client.national_id,
                              loan_code: rep.loan_code || `LN-${rep.loan_id?.substring(0, 8)}`,
                              product_name: rep.product_name,
                              amount_paid: Number(rep.amount),
                              payment_method: rep.payment_method || 'cash',
                            });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100 transition shadow-sm"
                        >
                          <Printer className="h-3.5 w-3.5 text-emerald-700" />
                          View Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: BRANCH SUPPORT & CONTACTS */}
      {activeTab === 'branch' && (
        <section className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Your Branch Assistance Team</h3>
            <p className="text-xs text-slate-500">
              Reach out directly to your assigned branch representatives for inquiries, statements, or renewal.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <span className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <Building className="h-4 w-4 text-emerald-700" />
                {client.branch_name || 'Mekdela Main Branch'}
              </span>
              <p className="text-slate-600">Branch Code: <strong>{client.branch_code || 'MMB-01'}</strong></p>
              <p className="text-slate-600">Location: {client.branch_address || 'Amhara, South Wollo, Tenta'}</p>
              <p className="text-slate-600 flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-slate-500" />
                Branch Hotline: <strong>{client.branch_phone || '+251 33 221 4455'}</strong>
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
              <span className="font-bold text-emerald-950 text-sm block">Client Care Service Guarantee</span>
              <p className="text-emerald-900/80 leading-relaxed">
                Vision Fund Microfinance is committed to empowering micro-entrepreneurs. Repaying your loan installments on or before the due date unlocks higher loan tiers and lower interest rates on subsequent cycles.
              </p>
              <div className="pt-2 text-emerald-950 font-bold">
                Working Hours: Mon – Fri: 8:00 AM – 5:00 PM | Sat: 8:00 AM – 12:30 PM
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Official Transaction Receipt Modal */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
